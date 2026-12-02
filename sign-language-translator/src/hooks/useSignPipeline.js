import { useEffect, useRef } from 'react'
import { CONFIG, WINDOW_SIZE } from '../config.js'
import { encodeFrame } from '../lib/features.js'
import { FrameBuffer } from '../lib/FrameBuffer.js'
import { predictSequence } from '../lib/model.js'
import { prettyLabel, top2Margin } from '../lib/predictions.js'

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
]
const TIP_IDS = new Set([4, 8, 12, 16, 20])

function createStats() {
  return {
    fps: 0,
    inferenceMs: 0,
    handsVisible: 0,
    leftVisible: false,
    rightVisible: false,
    motionLabel: '—',
    timeline: new Uint8Array(WINDOW_SIZE),
    probs: null,
    labels: null,
    topLabel: 'Waiting for ASL sign',
    topConfidence: 0,
    predSource: 'Idle',
  }
}

function drawHandSkeleton(ctx, landmarks, color, width, height) {
  const scale = Math.max(1, width / 480)
  ctx.strokeStyle = color
  ctx.lineWidth = 2.2 * scale
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (const [start, end] of HAND_CONNECTIONS) {
    const a = landmarks[start]
    const b = landmarks[end]
    ctx.moveTo(a.x * width, a.y * height)
    ctx.lineTo(b.x * width, b.y * height)
  }
  ctx.stroke()

  ctx.fillStyle = '#101214'
  ctx.lineWidth = 1.8 * scale
  for (let i = 0; i < landmarks.length; i++) {
    const lm = landmarks[i]
    ctx.beginPath()
    ctx.arc(lm.x * width, lm.y * height, (TIP_IDS.has(i) ? 4 : 2.8) * scale, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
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
      const dx = rShoulder.x - lShoulder.x
      const dy = rShoulder.y - lShoulder.y
      const shoulderDist = Math.sqrt(dx * dx + dy * dy)
      // Scale signing region proportionally to camera distance so chest-level signs stay active
      const maxDrop = Math.max(0.55, shoulderDist * 1.6)
      const lY = results.leftHandLandmarks
        ? Math.min(results.leftHandLandmarks[0].y, results.leftHandLandmarks[9]?.y ?? 1.0)
        : 1.0
      const rY = results.rightHandLandmarks
        ? Math.min(results.rightHandLandmarks[0].y, results.rightHandLandmarks[9]?.y ?? 1.0)
        : 1.0

      const lActive = results.leftHandLandmarks && lY < shoulderY + maxDrop
      const rActive = results.rightHandLandmarks && rY < shoulderY + maxDrop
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
  mirrorCanvasRef = null,
  showSkeletonRef = null,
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
    const stats = statsRef.current
    if (!enabled) {
      stats.fps = 0
      stats.handsVisible = 0
      stats.leftVisible = false
      stats.rightVisible = false
      stats.motionLabel = '—'
      stats.topLabel = 'Waiting for ASL sign'
      stats.topConfidence = 0
      stats.predSource = 'Idle'
      stats.timeline.fill(0)
      return
    }

    const video = videoRef.current
    const canvas = canvasRef.current
    if (!video || !canvas) return
    const ctx = canvas.getContext('2d')

    // Offscreen downscaling canvas keeps MediaPipe fast (256-320px), while dispCanvas keeps the preview crisp HD
    const procCanvas = document.createElement('canvas')
    const procCtx = procCanvas.getContext('2d', { willReadFrequently: false })
    const dispCanvas = document.createElement('canvas')
    const dispCtx = dispCanvas.getContext('2d', { willReadFrequently: false })
    let hasDispFrame = false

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
    let lastInferenceAt = 0
    let framesSinceInference = 0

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
        const motionThreshold = activeConfig.motionThreshold ?? 0.001
        const isMoving = smoothedMotion > motionThreshold

        if (!inSigningSpace) {
          emaProbs = null
          stats.probs = probs
          stats.labels = labelsRef.current
          stats.topLabel = 'Hands lowered'
          stats.topConfidence = 0
          stats.predSource = 'Idle'
          onPredictionRef.current?.(null, performance.now())
          return
        }

        const alpha = activeConfig.emaAlpha ?? 0.70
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
        const minMargin = activeConfig.minMargin ?? CONFIG.minMargin ?? 0.07
        const rawLabel = labelsRef.current[best]
        const idleLabel = activeConfig.idleLabel

        if (idleLabel && rawLabel === idleLabel) {
          stats.topLabel = 'Idle / no sign'
          stats.topConfidence = Math.round(bestProb * 100)
          stats.predSource = 'Idle'
        } else {
          stats.topLabel = prettyLabel(rawLabel)
          stats.topConfidence = Math.round(bestProb * 100)
          stats.predSource = isMoving && margin >= minMargin ? activeConfig.shortName || 'ONNX CPU' : 'Analyzing'
        }

        if (isMoving && margin >= minMargin) {
          onPredictionRef.current?.(
            { label: rawLabel, confidence: bestProb, margin, probs: emaProbs },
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

    holistic.onResults((results) => {
      if (disposed) return

      ctx.save()
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      if (hasDispFrame) {
        ctx.drawImage(dispCanvas, 0, 0, canvas.width, canvas.height)
      } else if (results.image) {
        ctx.drawImage(results.image, 0, 0, canvas.width, canvas.height)
      }

      // Draw landmarks onto the exact video frame MediaPipe processed so video FPS matches tracking FPS (no floating marks)
      const showSkeleton = showSkeletonRef ? showSkeletonRef.current : true
      if (showSkeleton) {
        if (results.leftHandLandmarks) {
          drawHandSkeleton(ctx, results.leftHandLandmarks, '#7fd1ff', canvas.width, canvas.height)
        }
        if (results.rightHandLandmarks) {
          drawHandSkeleton(ctx, results.rightHandLandmarks, '#c9ed78', canvas.width, canvas.height)
        }
      }
      ctx.restore()

      // Mirror snapshot canvas for Learning secondary tab when visible
      const mirror = mirrorCanvasRef?.current
      if (mirror && mirror.offsetParent !== null) {
        if (mirror.width !== canvas.width || mirror.height !== canvas.height) {
          mirror.width = canvas.width
          mirror.height = canvas.height
        }
        const mctx = mirror.getContext('2d')
        if (mctx) {
          mctx.drawImage(canvas, 0, 0)
        }
      }

      const inSigningSpaceNow = isHandsInSigningSpace(results)
      if (inSigningSpaceNow) {
        signingSpaceGrace = 8
      } else if (signingSpaceGrace > 0) {
        signingSpaceGrace--
      }

      const rightRes = measureHandMotion(results.rightHandLandmarks, prevRightPoints)
      prevRightPoints = rightRes.points
      const leftRes = measureHandMotion(results.leftHandLandmarks, prevLeftPoints)
      prevLeftPoints = leftRes.points
      const currentMotion = Math.max(rightRes.motion, leftRes.motion)

      smoothedMotion = Math.max(smoothedMotion * 0.94, currentMotion)

      const hands = encodeFrame(results, frame, activeConfig.id)
      const activeHands = hands > 0 && (inSigningSpaceNow || signingSpaceGrace >= 5)
      buffer.push(frame, activeHands, performance.now())

      stats.handsVisible = hands
      stats.leftVisible = Boolean(results.leftHandLandmarks)
      stats.rightVisible = Boolean(results.rightHandLandmarks)
      stats.motionLabel = hands === 0
        ? '—'
        : currentMotion > 0.015
          ? 'Signing'
          : smoothedMotion > (activeConfig.motionThreshold ?? 0.001)
            ? 'Steady'
            : 'Resting'
      buffer.timeline(stats.timeline)

      framesSinceInference++
      const baseStride = activeConfig.inferenceStride || CONFIG.inferenceStride
      const lowFps = stats.fps > 0 && stats.fps < 14
      const stride = lowFps ? 2 : baseStride
      const minPresence = activeConfig.minHandPresence ?? CONFIG.minHandPresence
      const configuredIntervalMs = activeConfig.minInferenceIntervalMs ?? 180
      const minIntervalMs = lowFps ? Math.max(configuredIntervalMs, 160) : configuredIntervalMs
      const nowMs = performance.now()
      const readyForInference = buffer.isFull || (buffer.size >= 8 && buffer.timeSpanMs() >= 800)

      if (readyForInference && framesSinceInference >= stride) {
        if (buffer.presenceRatio(1100) < minPresence) {
          framesSinceInference = 0
          emaProbs = null
          stats.topLabel = hands > 0 ? 'Raise hands higher' : 'Waiting for ASL sign'
          stats.topConfidence = 0
          stats.predSource = 'Idle'
          onPredictionRef.current?.(null, nowMs)
        } else if (!inferring && modelRef.current && nowMs - lastInferenceAt >= minIntervalMs) {
          framesSinceInference = 0
          lastInferenceAt = nowMs
          runInference()
        }
      }
    })

    const loop = () => {
      if (disposed) return
      rafId = requestAnimationFrame(loop)

      if (!processing && video.readyState >= 2) {
        const now = performance.now()
        if (video.currentTime !== lastVideoTime && now - lastSample >= 20) {
          lastVideoTime = video.currentTime
          if (lastSample) {
            const instantFps = 1000 / (now - lastSample)
            stats.fps = stats.fps ? stats.fps * 0.9 + instantFps * 0.1 : instantFps
          }
          lastSample = now

          const dispW = Math.min(video.videoWidth || 640, 640)
          const dispH = video.videoWidth
            ? Math.round((video.videoHeight * dispW) / video.videoWidth)
            : 480

          if (canvas.width !== dispW || canvas.height !== dispH) {
            canvas.width = dispW
            canvas.height = dispH
          }
          if (dispCanvas.width !== dispW || dispCanvas.height !== dispH) {
            dispCanvas.width = dispW
            dispCanvas.height = dispH
          }
          dispCtx.drawImage(video, 0, 0, dispW, dispH)
          hasDispFrame = true

          // Adaptive tracking resolution: 224px when throttled on battery, 320px otherwise
          const capW = stats.fps > 0 && stats.fps < 14 ? 224 : 320
          const mpW = Math.min(video.videoWidth || capW, capW)
          const mpH = video.videoWidth
            ? Math.round((video.videoHeight * mpW) / video.videoWidth)
            : Math.round((capW * 3) / 4)

          let inputImage = video
          if (video.videoWidth > mpW) {
            if (procCanvas.width !== mpW || procCanvas.height !== mpH) {
              procCanvas.width = mpW
              procCanvas.height = mpH
            }
            procCtx.drawImage(video, 0, 0, mpW, mpH)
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
  }, [enabled, videoRef, canvasRef, mirrorCanvasRef, showSkeletonRef, holisticRef, modelRef, labelsRef, activeConfig])

  return { statsRef }
}
