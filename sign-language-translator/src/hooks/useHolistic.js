import { useEffect, useRef, useState } from 'react'
import * as mpHolistic from '@mediapipe/holistic'

// Support CommonJS/ESM bundled by Vite, or window fallback
const HolisticClass = mpHolistic.Holistic || mpHolistic.default?.Holistic || window.Holistic

export function useHolistic({ useCpu = false } = {}) {
  const holisticRef = useRef(null)
  const [state, setState] = useState({ status: 'loading', error: '' })

  useEffect(() => {
    let cancelled = false
    setState({ status: 'loading', error: '' })

    async function createHolistic(cpuMode) {
      const H = HolisticClass || window.Holistic
      if (!H) {
        throw new Error('Holistic class is not available.')
      }

      const holistic = new H({
        locateFile: (file) => `/mediapipe/holistic/${file}`,
      })

      holistic.setOptions({
        useCpuInference: cpuMode,
        modelComplexity: 0,
        smoothLandmarks: true,
        enableSegmentation: false,
        smoothSegmentation: false,
        refineFaceLandmarks: false,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.3,
      })

      await holistic.initialize()
      return holistic
    }

    async function init() {
      try {
        let holistic
        try {
          holistic = await createHolistic(useCpu)
        } catch (gpuErr) {
          if (useCpu) throw gpuErr
          console.warn('WebGL Holistic init failed, falling back to CPU:', gpuErr)
          holistic = await createHolistic(true)
        }

        if (cancelled) {
          holistic.close()
          return
        }

        holisticRef.current = holistic
        setState({ status: 'ready', error: '' })
      } catch (err) {
        if (cancelled) return
        console.error('Holistic init failed:', err)
        setState({
          status: 'error',
          error: `Holistic tracking could not load. ${err?.message ?? ''}`.trim(),
        })
      }
    }

    init()

    return () => {
      cancelled = true
      holisticRef.current?.close()
      holisticRef.current = null
    }
  }, [useCpu])

  return { holisticRef, ...state }
}
