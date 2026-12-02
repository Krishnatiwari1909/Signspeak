// Central ML and application configuration. Times are in milliseconds.
const BASE_URL = import.meta.env?.BASE_URL ?? '/'

// --- Conversational Model Tensor Constants (used in unit tests and standard baseline) ---
export const NUM_LANDMARKS = 135
export const COORDINATES_PER_LANDMARK = 3 // (x, y, z)
export const FEATURE_DIM = NUM_LANDMARKS * COORDINATES_PER_LANDMARK // 405 floats per frame
export const WINDOW_SIZE = 30 // Frames in temporal window (~1 s at 30 fps)

export const AVAILABLE_MODELS = {
  gislr: {
    id: 'gislr',
    name: 'Google 250 Words (GISLR 1st Place)',
    shortName: 'Google 250 Signs',
    wordCount: 250,
    description: '250 ASL signs from Google Kaggle competition with 1D-CNN + Transformer architecture.',
    type: 'onnx',
    numLandmarks: 543,
    featureDim: 543 * 3, // 1629 floats per frame
    windowSize: 30, // 30 frames (~1 sec)
    modelUrl: `${BASE_URL}models/gislr/model.onnx`,
    labelsUrl: `${BASE_URL}models/gislr/labels.json`,
    idleLabel: null,
    outputIsLogits: true,
    minConfidence: 0.28, // Decisive threshold for 250 classes (uniform chance is 0.4%)
    minMargin: 0.07,     // Required margin between top-1 and top-2 candidate
    minHandPresence: 0.33, // ~10 active frames so signs commit quickly without long holds
    motionThreshold: 0.001,
    emaAlpha: 0.75,
    votesRequired: 2,
    cooldownMs: 400,
    inferenceStride: 2,
    minInferenceIntervalMs: 130,
  },
  conversational: {
    id: 'conversational',
    name: 'Top 100 Conversational (Custom Bi-GRU)',
    shortName: 'Conversational 100',
    wordCount: 100,
    description: '100 high-utility daily conversational signs + _idle class, ultra-lightweight 848 KB ONNX CPU.',
    type: 'onnx',
    numLandmarks: 135,
    featureDim: 135 * 3, // 405 floats per frame
    windowSize: 30,
    modelUrl: `${BASE_URL}models/asl/model.onnx?v=100`,
    labelsUrl: `${BASE_URL}models/asl/labels.json?v=100`,
    idleLabel: '_idle',
    outputIsLogits: false,
    minConfidence: 0.35,
    minMargin: 0.08,
    minHandPresence: 0.33,
    motionThreshold: 0.0008,
    emaAlpha: 0.75,
    votesRequired: 2,
    cooldownMs: 400,
    inferenceStride: 2,
    minInferenceIntervalMs: 80,
  },
}

export const DEFAULT_MODEL_ID = 'gislr'

export const CONFIG = {
  sampleIntervalMs: 33, // Target ~30Hz sampling
  autoTranslateDelayMs: 4000, // 4.0 seconds pause before auto-translating full sentence
  ...AVAILABLE_MODELS[DEFAULT_MODEL_ID],
}
