import { useEffect, useRef } from 'react'
import { CONFIG, WINDOW_SIZE } from '../config.js'
import { encodeFrame } from '../lib/features.js'
import { FrameBuffer } from '../lib/FrameBuffer.js'
import { predictSequence } from '../lib/model.js'
import { top2Margin } from '../lib/predictions.js'

function createStats() {
  return {
    fps: 0,
    inferenceMs: 0,
    handsVisible: 0,
    timeline: new Uint8Array(WINDOW_SIZE),
    probs: null,
    labels: null,
  }
}

/**
 * Checks whether at least one active hand is raised within the natural signing space
 * (chest / neck / face area), rather than resting low down on a desk or in the lap.
 */
function isHandsInSigningSpace(results) {
  if (!results) return false
  const hasHands = Boolean(results.leftHandLandmarks || results.rightHandLandmarks)
  if (!hasHands) return false

  if (results.poseLandmarks && results.poseLandmarks.length >= 17) {
    const lShoulder = results.poseLandmarks[11]
    const rShoulder = results.poseLandmarks[12]
    if (lShoulder && rShoulder) {
      const shoulderY = (lShoulder.y + rShoulder.y) / 2.0
      // Check hand wrist coordinates (landmark 0 of hands)
      const lWristY = results.leftHandLandmarks ? results.leftHandLandmarks[0].y : 1.0
      const rWristY = results.rightHandLandmarks ? results.rightHandLandmarks[0].y : 1.0

      // In normalized coords, y increases downward. Hands below shoulder + 0.45 are resting in lap/desk.
      const lActive = results.leftHandLandmarks && lWristY < shoulderY + 0.45
      const rActive = results.rightHandLandmarks && rWristY < shoulderY + 0.45
      return Boolean(lActive || rActive)
    }
  }
  return true
}

/**
 * Computes max displacement across wrist (0) and fingertips (4, 8, 12, 20)
 * so both whole-arm gestures and finger-articulated signs are detected.
 */
function measureHandMotion(landmarks, prevPoints) {
  if (!landmarks || landmarks.length < 21) return { motion: 0, points: null }
  const indices = [0, 4, 8, 12, 20]
  const nextPoints = indices.map((i) => ({ x: landmarks[i].x, y: landmarks[i].y }))
  if (!prevPoints) return { motion: 0, points: nextPoints }

  let maxD = 0
  for (let i = 0; i < indices.length; i++) {
    const dx = nextPoints[i].x - prevPoints[i].x
    const dy = nextPoints[i].y - prevPoints[i].y
    const d = Math.sqrt(dx * dx + dy * dy)
    if (d > maxD) maxD = d
  }
  return { motion: maxD, points: nextPoints }
}

export function useSignPipeline({
  videoRef,
  canvasRef,
  holisticRef,
  modelRef,
  labelsRef,
  activeConfig = CONFIG,
  enabled,
  onPrediction,
}) {
  const statsRef = useRef(createStats())
  const bufferRef = useRef(null)

  const onPredictionRef = useRef(onPrediction)
  useEffect(() => {
    onPredictionRef.current = onPrediction
  }, [onPrediction])

  useEffect(() => {
    if (!enabled) return

    const video = videoRef.current
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const stats = statsRef.current

    // Offscreen downscaling canvas: caps MediaPipe input at 480x360 so 720p/1080p webcams don't choke CPU
    const procCanvas = document.createElement('canvas')
    const procCtx = procCanvas.getContext('2d', { willReadFrequently: false })

    const windowSize = activeConfig.windowSize || WINDOW_SIZE
    const featureDim = activeConfig.featureDim
    const buffer = new FrameBuffer(windowSize, featureDim)
    bufferRef.current = buffer
    const frame = new Float32Array(featureDim)

    let rafId = 0
    let disposed = false
    let processing = false
    let inferring = false
    let lastVideoTime = -1
    let lastSample = 0
    let framesSinceInference = 0

    // Hand motion & signing-space grace tracking to reject resting hands without cutting off sign endings
    let prevRightPoints = null
    let prevLeftPoints = null
    let smoothedMotion = 0
    let signingSpaceGrace = 0
    let emaProbs = null

    async function runInference() {
      inferring = true
      const startedAt = performance.now()
      try {
        const modelMeta = modelRef.current
        if (!modelMeta) return
        const sequence = buffer.snapshotResampled(1100)
        const probs = await predictSequence(modelMeta, sequence, activeConfig)
        if (disposed) return

        const ms = performance.now() - startedAt
        stats.inferenceMs = stats.inferenceMs ? stats.inferenceMs * 0.8 + ms * 0.2 : ms

        const inSigningSpace = signingSpaceGrace > 0
        const motionThreshold = activeConfig.motionThreshold ?? 0.0025
        const isMoving = smoothedMotion > motionThreshold

        if (!inSigningSpace) {
          emaProbs = null
          stats.probs = probs
          stats.labels = labelsRef.current
          onPredictionRef.current?.(null, performance.now())
          return
        }

        // Smooth probability distributions across consecutive windows to suppress single-window jitter
        const alpha = activeConfig.emaAlpha ?? 0.55
        if (!emaProbs || emaProbs.length !== probs.length) {
          emaProbs = new Float32Array(probs)
        } else {
          const oneMinus = 1 - alpha
          for (let i = 0; i < probs.length; i++) {
            emaProbs[i] = alpha * probs[i] + oneMinus * emaProbs[i]
          }
        }

        stats.probs = emaProbs
        stats.labels = labelsRef.current

        const { best, bestProb, margin } = top2Margin(emaProbs)
        const minMargin = activeConfig.minMargin ?? CONFIG.minMargin ?? 0.08

        if (isMoving && margin >= minMargin) {
          onPredictionRef.current?.(
            { label: labelsRef.current[best], confidence: bestProb, margin, probs: emaProbs },
            performance.now()
          )
        } else {
          onPredictionRef.current?.(null, performance.now())
        }
      } catch (err) {
        console.error('Inference failed:', err)
      } finally {
        inferring = false
      }
    }

    const holistic = holisticRef.current
    if (!holistic) return

    // Holistic is asynchronous. Register the callback.
    holistic.onResults((results) => {
      if (disposed) return

      ctx.save()
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(results.image, 0, 0, canvas.width, canvas.height)

      // Lightweight hand landmark dots for real-time visual tracking feedback
      if (results.leftHandLandmarks) {
        ctx.fillStyle = '#38bdf8'
        for (const lm of results.leftHandLandmarks) {
          ctx.beginPath()
          ctx.arc(lm.x * canvas.width, lm.y * canvas.height, 3.5, 0, 2 * Math.PI)
          ctx.fill()
        }
      }
      if (results.rightHandLandmarks) {
        ctx.fillStyle = '#34d399'
        for (const lm of results.rightHandLandmarks) {
          ctx.beginPath()
          ctx.arc(lm.x * canvas.width, lm.y * canvas.height, 3.5, 0, 2 * Math.PI)
          ctx.fill()
        }
      }

      const inSigningSpaceNow = isHandsInSigningSpace(results)
      if (inSigningSpaceNow) {
        signingSpaceGrace = 8
      } else if (signingSpaceGrace > 0) {
        signingSpaceGrace--
      }

      // Track wrist & fingertip movement across frames to estimate gesture motion
      const rightRes = measureHandMotion(results.rightHandLandmarks, prevRightPoints)
      prevRightPoints = rightRes.points
      const leftRes = measureHandMotion(results.leftHandLandmarks, prevLeftPoints)
      prevLeftPoints = leftRes.points
      const currentMotion = Math.max(rightRes.motion, leftRes.motion)

      // Smooth peak motion with gentle decay: retains gesture momentum while finishing a held pose
      smoothedMotion = Math.max(smoothedMotion * 0.94, currentMotion)

      const hands = encodeFrame(results, frame, activeConfig.id)
      const activeHands = hands > 0 && (inSigningSpaceNow || signingSpaceGrace >= 5)
      buffer.push(frame, activeHands, performance.now())
      stats.handsVisible = hands
      buffer.timeline(stats.timeline)

      framesSinceInference++
      const baseStride = activeConfig.inferenceStride || CONFIG.inferenceStride
      // Run on every frame when FPS is low on battery so signs commit immediately
      const stride = stats.fps > 0 && stats.fps < 14 ? 1 : baseStride
      const minPresence = activeConfig.minHandPresence ?? CONFIG.minHandPresence

      if (buffer.isFull && framesSinceInference >= stride) {
        if (buffer.presenceRatio() < minPresence) {
          framesSinceInference = 0
          emaProbs = null
          onPredictionRef.current?.(null, performance.now())
        } else if (!inferring && modelRef.current) {
          framesSinceInference = 0
          runInference()
        }
      }
      ctx.restore()
    })

    const loop = () => {
      if (disposed) return
      rafId = requestAnimationFrame(loop)

      if (!processing && video.readyState >= 2) {
        const now = performance.now()
        // Cap 60Hz cameras around ~30Hz (24ms floor avoids 28ms vs 33ms VSync frame drops)
        if (video.currentTime !== lastVideoTime && now - lastSample >= 24) {
          lastVideoTime = video.currentTime
          if (lastSample) {
            const instantFps = 1000 / (now - lastSample)
            stats.fps = stats.fps ? stats.fps * 0.9 + instantFps * 0.1 : instantFps
          }
          lastSample = now

          const targetW = Math.min(video.videoWidth || 480, 480)
          const targetH = video.videoWidth
            ? Math.round((video.videoHeight * targetW) / video.videoWidth)
            : 360

          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW
            canvas.height = targetH
          }

          let inputImage = video
          if (video.videoWidth > targetW) {
            if (procCanvas.width !== targetW || procCanvas.height !== targetH) {
              procCanvas.width = targetW
              procCanvas.height = targetH
            }
            procCtx.drawImage(video, 0, 0, targetW, targetH)
            inputImage = procCanvas
          }

          processing = true
          holistic
            .send({ image: inputImage })
            .catch((err) => {
              if (!disposed) console.error('Holistic send error:', err)
            })
            .finally(() => {
              processing = false
            })
        }
      }
    }

    rafId = requestAnimationFrame(loop)

    return () => {
      disposed = true
      cancelAnimationFrame(rafId)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    }
  }, [enabled, videoRef, canvasRef, holisticRef, modelRef, labelsRef, activeConfig])

  return { statsRef }
}
