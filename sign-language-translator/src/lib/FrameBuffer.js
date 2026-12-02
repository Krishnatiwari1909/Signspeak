/**
 * Fixed-size rolling window of feature vectors, backed by one preallocated Float32Array.
 * Pushing never allocates. Lives in a ref, never in React state.
 */
export class FrameBuffer {
  constructor(windowSize, featureDim) {
    this.windowSize = windowSize
    this.featureDim = featureDim
    this.data = new Float32Array(windowSize * featureDim)
    this.presence = new Uint8Array(windowSize) // 1 if that frame contained a hand
    this.timestamps = new Float64Array(windowSize)
    this.head = 0 // index the next frame will be written to (= oldest frame once full)
    this.size = 0
  }

  get isFull() {
    return this.size === this.windowSize
  }

  push(frame, hasHands, timestamp = 0) {
    this.data.set(frame, this.head * this.featureDim)
    this.presence[this.head] = hasHands ? 1 : 0
    this.timestamps[this.head] = timestamp
    this.head = (this.head + 1) % this.windowSize
    if (this.size < this.windowSize) this.size++
  }

  /** Elapsed milliseconds currently captured between oldest and newest buffered frames. */
  timeSpanMs() {
    if (this.size < 2) return 0
    const oldestIdx = this.isFull ? this.head : 0
    const newestIdx = (oldestIdx + this.size - 1) % this.windowSize
    const span = this.timestamps[newestIdx] - this.timestamps[oldestIdx]
    return span > 0 ? span : 0
  }

  /**
   * Share of frames that contained at least one hand (0..1).
   * When recentWindowMs > 0 and timestamps exist, only checks frames in the most recent window.
   */
  presenceRatio(recentWindowMs = 0) {
    if (this.size === 0) return 0
    if (recentWindowMs > 0) {
      const start = this.isFull ? this.head : 0
      const newestIdx = (start + this.size - 1) % this.windowSize
      const newestTs = this.timestamps[newestIdx]
      if (newestTs > 0) {
        const cutoff = newestTs - recentWindowMs
        let active = 0
        let count = 0
        for (let k = 0; k < this.size; k++) {
          const idx = (start + k) % this.windowSize
          const ts = this.timestamps[idx]
          if (ts > 0 && ts >= cutoff) {
            count++
            if (this.presence[idx]) active++
          }
        }
        return count > 0 ? active / count : 0
      }
    }
    let sum = 0
    for (let i = 0; i < this.size; i++) sum += this.presence[i]
    return sum / this.size
  }

  /**
   * Copy the window out in chronological order (oldest first) as a NEW Float32Array of
   * length windowSize * featureDim. If not yet full, older slots are zero-padded.
   */
  snapshot() {
    const dim = this.featureDim
    const out = new Float32Array(this.windowSize * dim)
    const start = this.isFull ? this.head : 0
    const pad = this.windowSize - this.size
    for (let k = 0; k < this.size; k++) {
      const src = ((start + k) % this.windowSize) * dim
      out.set(this.data.subarray(src, src + dim), (pad + k) * dim)
    }
    return out
  }

  /**
   * Returns a windowSize-frame snapshot normalized to `targetWindowMs` (~1.1s),
   * trimming leading empty-hand frames and using NaN-safe linear interpolation.
   * Preserves sign pacing at low FPS and avoids zero-velocity plateaus from
   * frame duplication while keeping NaN missing-landmark markers intact.
   */
  snapshotResampled(targetWindowMs = 1100) {
    if (this.size === 0) return new Float32Array(this.windowSize * this.featureDim)

    const start = this.isFull ? this.head : 0
    const oldestIdx = start
    const newestIdx = (start + this.size - 1) % this.windowSize
    const newestTs = this.timestamps[newestIdx]
    const oldestTs = this.timestamps[oldestIdx]
    const span = newestTs - oldestTs
    const hasTimestamps = newestTs > 0 && oldestTs > 0 && span > 0

    if (!this.isFull && (this.size < 8 || !hasTimestamps || span < targetWindowMs * 0.72)) {
      return this.snapshot()
    }

    const timeStretched = hasTimestamps && span > targetWindowMs * 1.15

    let selected = []
    if (timeStretched) {
      const cutoff = newestTs - targetWindowMs
      for (let k = 0; k < this.size; k++) {
        const idx = (start + k) % this.windowSize
        if (this.timestamps[idx] >= cutoff) {
          selected.push(idx)
        }
      }
      if (selected.length < Math.min(5, this.size)) {
        selected = []
      }
    }

    if (selected.length === 0) {
      for (let k = 0; k < this.size; k++) {
        selected.push((start + k) % this.windowSize)
      }
    }

    // Trim leading frames where hands are absent so active gestures start cleanly at frame 0
    let firstActive = -1
    for (let i = 0; i < selected.length; i++) {
      if (this.presence[selected[i]]) {
        firstActive = i
        break
      }
    }
    const minActive = Math.min(this.windowSize, Math.max(5, Math.ceil(selected.length * 0.45)))
    if (firstActive >= 2 && selected.length - firstActive >= minActive) {
      selected = selected.slice(firstActive)
    }

    if (!timeStretched && selected.length === this.windowSize) {
      return this.snapshot()
    }

    const dim = this.featureDim
    const out = new Float32Array(this.windowSize * dim)
    const count = selected.length
    if (count === 1) {
      const src = selected[0] * dim
      const single = this.data.subarray(src, src + dim)
      for (let k = 0; k < this.windowSize; k++) {
        out.set(single, k * dim)
      }
      return out
    }

    const tStart = this.timestamps[selected[0]]
    const tEnd = this.timestamps[selected[count - 1]]
    const useTsInterp = hasTimestamps && tEnd > tStart

    let ptr = 0
    for (let k = 0; k < this.windowSize; k++) {
      const u = this.windowSize > 1 ? k / (this.windowSize - 1) : 0
      let alpha = 0

      if (useTsInterp) {
        const targetT = tStart + u * (tEnd - tStart)
        while (ptr + 1 < count - 1 && this.timestamps[selected[ptr + 1]] <= targetT) {
          ptr++
        }
        const t0 = this.timestamps[selected[ptr]]
        const t1 = this.timestamps[selected[ptr + 1]]
        alpha = t1 > t0 ? Math.max(0, Math.min(1, (targetT - t0) / (t1 - t0))) : 0
      } else {
        const exact = u * (count - 1)
        ptr = Math.min(count - 2, Math.floor(exact))
        alpha = exact - ptr
      }

      const outBase = k * dim
      if (alpha <= 1e-6) {
        const base0 = selected[ptr] * dim
        out.set(this.data.subarray(base0, base0 + dim), outBase)
      } else if (alpha >= 1 - 1e-6) {
        const base1 = selected[ptr + 1] * dim
        out.set(this.data.subarray(base1, base1 + dim), outBase)
      } else {
        const base0 = selected[ptr] * dim
        const base1 = selected[ptr + 1] * dim
        const oneMinus = 1 - alpha
        for (let j = 0; j < dim; j++) {
          const a = this.data[base0 + j]
          const b = this.data[base1 + j]
          out[outBase + j] = Number.isNaN(a) || Number.isNaN(b) ? (alpha < 0.5 ? a : b) : a * oneMinus + b * alpha
        }
      }
    }
    return out
  }

  /**
   * Per-frame state in chronological order, for UI display:
   * 0 = empty slot, 1 = frame without hands, 2 = frame with hands.
   */
  timeline(out) {
    const pad = this.windowSize - this.size
    const start = this.isFull ? this.head : 0
    for (let k = 0; k < this.windowSize; k++) {
      out[k] = k < pad ? 0 : this.presence[(start + (k - pad)) % this.windowSize] ? 2 : 1
    }
    return out
  }

  clear() {
    this.data.fill(0)
    this.presence.fill(0)
    this.timestamps.fill(0)
    this.head = 0
    this.size = 0
  }
}
