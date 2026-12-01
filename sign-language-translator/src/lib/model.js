import * as ort from 'onnxruntime-web/wasm'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'

// Configure ONNX Runtime Web: local WASM CPU SIMD + background Web Worker (proxy)
// so neural inference never blocks the browser camera/UI thread.
if (typeof window !== 'undefined') {
  ort.env.wasm.wasmPaths = { wasm: wasmUrl }
  ort.env.wasm.numThreads = 1
  ort.env.wasm.proxy = true
}

export async function initBackend(modelConfig) {
  if (modelConfig.type === 'tfjs') {
    const tf = await import('@tensorflow/tfjs')
    await tf.ready()
    return tf.getBackend() || 'tfjs'
  }
  return 'wasm-onnx'
}

export async function loadLabels(modelConfig) {
  const res = await fetch(modelConfig.labelsUrl)
  if (!res.ok) throw new Error(`Could not load ${modelConfig.labelsUrl} (HTTP ${res.status}).`)
  const labels = await res.json().catch(() => {
    throw new Error(`${modelConfig.labelsUrl} is not valid JSON.`)
  })
  if (!Array.isArray(labels) || labels.length < 2 || !labels.every((l) => typeof l === 'string')) {
    throw new Error('labels.json must be an array of at least two strings.')
  }
  return labels
}

export async function loadSignModel(modelConfig) {
  if (modelConfig.type === 'onnx') {
    try {
      const res = await fetch(modelConfig.modelUrl)
      if (!res.ok) {
        throw new Error(`Failed to fetch model binary from ${modelConfig.modelUrl} (HTTP ${res.status})`)
      }
      const modelBuffer = await res.arrayBuffer()

      const session = await ort.InferenceSession.create(modelBuffer, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      })
      return {
        type: 'onnx',
        session,
        source: modelConfig.shortName || 'ONNX Model',
        dispose: () => {
          session.release?.().catch(() => { })
        },
      }
    } catch (err) {
      throw new Error(`Failed to load ONNX model ${modelConfig.modelUrl}: ${err?.message}`)
    }
  } else {
    try {
      const tf = await import('@tensorflow/tfjs')
      const model = await tf.loadLayersModel(modelConfig.modelUrl)
      return {
        type: 'tfjs',
        tf,
        model,
        source: modelConfig.shortName || 'TFJS Model',
        dispose: () => model.dispose(),
      }
    } catch (err) {
      throw new Error(`Failed to load TFJS model ${modelConfig.modelUrl}: ${err?.message}`)
    }
  }
}

export async function warmUp(modelMeta, modelConfig) {
  if (modelMeta.type === 'onnx') {
    const dummy = new Float32Array(modelConfig.windowSize * modelConfig.featureDim)
    dummy.fill(0.5)
    await predictSequence(modelMeta, dummy, modelConfig)
  } else {
    const { tf } = modelMeta
    const inputTensor = tf.zeros([1, modelConfig.windowSize, modelConfig.numLandmarks, 3], 'float32')
    const out = modelMeta.model.predict(inputTensor)
    out.dataSync()
    inputTensor.dispose()
    out.dispose()
  }
}

/**
 * Computes softmax probabilities over raw logits.
 */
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

/**
 * Predicts the ASL sign for a temporal window of frames.
 *
 * @param {Object} modelMeta Loaded model metadata (ONNX session or TFJS model).
 * @param {Float32Array} sequence Chronological flat array of feature frames.
 * @param {Object} modelConfig Model configuration object.
 * @returns {Promise<Float32Array>} Softmax probabilities across all classes.
 */
export async function predictSequence(modelMeta, sequence, modelConfig) {
  if (modelMeta.type === 'onnx') {
    const session = modelMeta.session
    const shape =
      modelConfig.id === 'gislr'
        ? [modelConfig.windowSize, modelConfig.numLandmarks, 3]
        : [1, modelConfig.windowSize, modelConfig.numLandmarks, 3]
    const inputTensor = new ort.Tensor('float32', sequence, shape)
    const feeds = { [session.inputNames[0]]: inputTensor }
    const results = await session.run(feeds)
    const raw = results[session.outputNames[0]].data
    return modelConfig.outputIsLogits === false ? raw : softmax(raw)
  } else {
    const { tf } = modelMeta
    const inputTensor = tf.tensor(sequence, [1, modelConfig.windowSize, modelConfig.numLandmarks, 3], 'float32')
    const outputTensor = modelMeta.model.predict(inputTensor)
    try {
      return await outputTensor.data()
    } finally {
      inputTensor.dispose()
      outputTensor.dispose()
    }
  }
}
