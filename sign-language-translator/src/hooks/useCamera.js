import { useCallback, useEffect, useRef, useState } from 'react'

const CONSTRAINTS = {
  video: {
    width: { ideal: 640, max: 640 },
    height: { ideal: 480, max: 480 },
    frameRate: { ideal: 30, max: 30 },
    facingMode: 'user',
  },
  audio: false,
}

function describeError(err) {
  switch (err?.name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return 'Camera permission was denied. Allow camera access in your browser settings, then press Start camera.'
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'No camera was found on this device.'
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'The camera is in use by another app. Close it and press Start camera.'
    default:
      return err?.message || 'Could not start the camera.'
  }
}

/**
 * Starts the webcam and manages Start / Pause / Stop / Lighting estimation.
 */
export function useCamera({ autoStart = true } = {}) {
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const cleanupTrackRef = useRef(null)
  const startingRef = useRef(false)
  const mountedRef = useRef(true)

  const [state, setState] = useState({
    status: autoStart ? 'loading' : 'stopped', // 'loading' | 'ready' | 'stopped' | 'error'
    error: '',
    warning: '',
    paused: false,
    lighting: 'Camera off',
  })

  const releaseStream = useCallback(() => {
    cleanupTrackRef.current?.()
    cleanupTrackRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    const video = videoRef.current
    if (video) {
      video.pause()
      video.srcObject = null
    }
  }, [])

  const stopCamera = useCallback(() => {
    releaseStream()
    setState({
      status: 'stopped',
      error: '',
      warning: '',
      paused: false,
      lighting: 'Camera off',
    })
  }, [releaseStream])

  const startCamera = useCallback(async () => {
    if (startingRef.current || streamRef.current) return
    const video = videoRef.current
    if (!video) return

    startingRef.current = true
    setState((prev) => ({ ...prev, status: 'loading', error: '', warning: '', paused: false }))

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera access needs a modern browser on HTTPS or localhost.')
      }
      const stream = await navigator.mediaDevices.getUserMedia(CONSTRAINTS)
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }

      streamRef.current = stream
      const track = stream.getVideoTracks()[0]
      const onEnded = () => {
        stopCamera()
        setState((prev) => ({
          ...prev,
          status: 'error',
          error: 'Camera disconnected. Reconnect your webcam and press Start camera.',
        }))
      }
      const onMute = () =>
        setState((prev) => ({ ...prev, warning: 'Camera feed interrupted. Check that no other app is using it.' }))
      const onUnmute = () => setState((prev) => ({ ...prev, warning: '' }))

      track.addEventListener('ended', onEnded)
      track.addEventListener('mute', onMute)
      track.addEventListener('unmute', onUnmute)
      cleanupTrackRef.current = () => {
        track.removeEventListener('ended', onEnded)
        track.removeEventListener('mute', onMute)
        track.removeEventListener('unmute', onUnmute)
      }

      video.srcObject = stream
      try {
        await video.play()
      } catch (e) {
        if (e.name !== 'AbortError') throw e
      }

      if (mountedRef.current) {
        setState((prev) => ({ ...prev, status: 'ready', error: '', paused: false, lighting: 'Checking…' }))
      }
    } catch (err) {
      releaseStream()
      if (!mountedRef.current) return
      console.error('Camera error:', err)
      setState({
        status: 'error',
        error: describeError(err),
        warning: '',
        paused: false,
        lighting: 'Camera off',
      })
    } finally {
      startingRef.current = false
    }
  }, [releaseStream, stopCamera])

  const togglePause = useCallback(() => {
    const video = videoRef.current
    setState((prev) => {
      if (prev.status !== 'ready' || !video) return prev
      const nextPaused = !prev.paused
      if (nextPaused) {
        video.pause()
      } else {
        video.play().catch(() => {})
      }
      return { ...prev, paused: nextPaused, lighting: nextPaused ? 'Paused' : prev.lighting }
    })
  }, [])

  // Auto-start camera cleanly on mount
  useEffect(() => {
    mountedRef.current = true
    if (autoStart) startCamera()
    return () => {
      mountedRef.current = false
      releaseStream()
    }
  }, [autoStart, startCamera, releaseStream])

  // Periodic lightweight room-lighting estimator (runs on 32x24 sample)
  useEffect(() => {
    if (state.status !== 'ready' || state.paused) return
    const probeCanvas = document.createElement('canvas')
    probeCanvas.width = 32
    probeCanvas.height = 24
    const probeCtx = probeCanvas.getContext('2d', { willReadFrequently: true })

    const timer = window.setInterval(() => {
      const video = videoRef.current
      if (!video || video.readyState < 2 || !probeCtx) return
      try {
        probeCtx.drawImage(video, 0, 0, 32, 24)
        const pixels = probeCtx.getImageData(0, 0, 32, 24).data
        let total = 0
        for (let i = 0; i < pixels.length; i += 4) {
          total += 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]
        }
        const avg = total / (pixels.length / 4)
        const level = avg < 55 ? 'Low' : avg < 105 ? 'Moderate' : 'Good'
        setState((prev) => (prev.lighting === level ? prev : { ...prev, lighting: level }))
      } catch {
        // Ignore transient draw failures
      }
    }, 1200)

    return () => window.clearInterval(timer)
  }, [state.status, state.paused])

  return {
    videoRef,
    ...state,
    startCamera,
    stopCamera,
    togglePause,
  }
}
