// 20 ms, 48 kHz mono. Output channels are left silent to avoid local feedback.
class OrbitCapture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buf = new Int16Array(960)
    this.n = 0
    this.peak = 0
  }
  process(inputs) {
    const audio = inputs[0]?.[0]
    if (!audio) return true
    for (const v of audio) {
      this.peak = Math.max(this.peak, Math.abs(v))
      this.buf[this.n++] = Math.round(Math.max(-1, Math.min(1, v)) * 32767)
      if (this.n === 960) {
        this.port.postMessage({ bytes: new Uint8Array(this.buf.buffer), peak: this.peak }, [this.buf.buffer])
        this.buf = new Int16Array(960)
        this.n = 0
        this.peak = 0
      }
    }
    return true
  }
}
registerProcessor('orbit-capture', OrbitCapture)
