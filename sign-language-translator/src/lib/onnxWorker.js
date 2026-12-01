import * as ort from 'onnxruntime-web/wasm'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'

ort.env.wasm.wasmPaths = { wasm: wasmUrl }
ort.env.wasm.numThreads = 1
ort.env.wasm.proxy = false

let activeSession = null

function softmax(logits) {
  let max = -Infinity
  for (let i = 0; i < logits.length; i++) {
    if (logits[i] > max) max = logits[i]
  }
  let sum = 0
  const probs = new Float32Array(logits.length)
  for (let i = 0; i < logits.length; i++) {
    const exp = Math.exp(logits[i] - max)
    probs[i] = exp
    sum += exp
  }
  for (let i = 0; i < probs.length; i++) {
    probs[i] /= sum
  }
  return probs
}

self.onmessage = async (event) => {
  const { id, type, payload } = event.data
  try {
    if (type === 'load') {
      if (activeSession) {
        await activeSession.release?.().catch(() => {})
        activeSession = null
      }
      const res = await fetch(payload.modelUrl)
      if (!res.ok) {
        throw new Error(`Failed to fetch model binary from ${payload.modelUrl} (HTTP ${res.status})`)
      }
      const modelBuffer = await res.arrayBuffer()
      activeSession = await ort.InferenceSession.create(modelBuffer, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      })
      self.postMessage({ id, ok: true })
    } else if (type === 'run') {
      if (!activeSession) {
        throw new Error('No ONNX session loaded in worker.')
      }
      const inputTensor = new ort.Tensor('float32', payload.sequence, payload.shape)
      const feeds = { [activeSession.inputNames[0]]: inputTensor }
      const results = await activeSession.run(feeds)
      const raw = results[activeSession.outputNames[0]].data
      const probs = payload.outputIsLogits === false ? new Float32Array(raw) : softmax(raw)
      self.postMessage({ id, ok: true, probs }, [probs.buffer])
    } else if (type === 'dispose') {
      if (activeSession) {
        await activeSession.release?.().catch(() => {})
        activeSession = null
      }
      self.postMessage({ id, ok: true })
    }
  } catch (err) {
    self.postMessage({ id, ok: false, error: err?.message || String(err) })
  }
}
