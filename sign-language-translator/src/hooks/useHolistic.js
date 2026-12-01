import { useEffect, useRef, useState } from 'react'
import * as mpHolistic from '@mediapipe/holistic'

// Support CommonJS/ESM bundled by Vite, or window fallback
const HolisticClass = mpHolistic.Holistic || mpHolistic.default?.Holistic || window.Holistic

export function useHolistic() {
  const holisticRef = useRef(null)
  const [state, setState] = useState({ status: 'loading', error: '' })

  useEffect(() => {
    let cancelled = false

    async function init() {
      try {
        const H = HolisticClass || window.Holistic
        if (!H) {
          throw new Error('Holistic class is not available.')
        }

        const holistic = new H({
          locateFile: (file) => {
            return `/mediapipe/holistic/${file}`
          },
        })

        holistic.setOptions({
          useCpuInference: true,
          modelComplexity: 0,
          smoothLandmarks: true,
          enableSegmentation: false,
          smoothSegmentation: false,
          refineFaceLandmarks: false,
          minDetectionConfidence: 0.5,
          minTrackingConfidence: 0.5,
        })

        await holistic.initialize()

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
  }, [])

  return { holisticRef, ...state }
}
