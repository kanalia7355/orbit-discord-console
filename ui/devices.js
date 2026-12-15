let input, output, preview
export function closeMic() {
  if (!input) return
  const old = input
  input = null
  old.stream.getTracks().forEach((t) => t.stop())
  old.node?.disconnect()
  old.context?.close()
}
export async function openMic(guild, session, handleEnd) {
  closeMic()
  let stream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false,
    })
  } catch {
    throw Error('マイクを開始できません。Windows の既定の入力機器とマイクのアクセス許可を確認してください。')
  }
  try {
    input = { stream }
    const ctx = (input.context = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' }))
    await ctx.audioWorklet.addModule('./capture.js')
    await ctx.resume()
    if (input?.stream !== stream) throw Error()
    const node = (input.node = new AudioWorkletNode(ctx, 'orbit-capture', {
      channelCountMode: 'explicit',
      channelCount: 1,
    }))
    let last = 0
    node.port.onmessage = ({ data }) => {
      if (input?.node !== node) return
      window.orbit.microphone(guild, session, data.bytes)
      if (performance.now() - last > 55) {
        const gauge = document.querySelector('#micLevel')
        if (gauge) gauge.value = Math.min(1, Math.sqrt(data.peak))
        last = performance.now()
      }
    }
    const end = () => {
      if (input?.node === node) {
        closeMic()
        handleEnd()
      }
    }
    node.onprocessorerror = end
    stream.getAudioTracks()[0].onended = end
    input.source = ctx.createMediaStreamSource(stream)
    input.source.connect(node).connect(ctx.destination)
  } catch {
    closeMic()
    throw Error('マイクの音声処理を開始できません。再接続してください。')
  }
}
export function closeOutput() {
  if (!output) return
  output.context.close()
  output = null
}
export function setVolume(v) {
  if (output) output.gain.gain.value = v
}
export async function openOutput(volume) {
  closeOutput()
  const context = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' })
  const gain = context.createGain()
  gain.connect(context.destination)
  output = { context, gain, times: new Map() }
  setVolume(volume)
  await context.resume()
}
export function receive({ pcm, id }) {
  if (!output || !pcm?.byteLength) return
  const { context, gain, times } = output
  const floats = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 2)
  const audio = context.createBuffer(1, floats.length, 48000)
  const track = audio.getChannelData(0)
  for (let i = 0; i < floats.length; i++) track[i] = floats[i] / 32768
  const now = context.currentTime
  const scheduled = times.get(id) || 0
  if (scheduled > now + 0.32) return
  const start = scheduled < now ? now + 0.065 : scheduled
  const src = context.createBufferSource()
  src.buffer = audio
  src.connect(gain)
  src.start(start)
  times.set(id, start + audio.duration)
  for (const [key, time] of times) if (time < now - 3) times.delete(key)
  const gauge = document.querySelector('#outLevel')
  if (gauge) gauge.value = Math.max(0.1, Math.sqrt(Math.abs(floats[0] / 32768)))
  const chip = document.getElementById('speaker-' + id)
  if (chip) {
    chip.classList.add('talking')
    clearTimeout(chip.tid)
    chip.tid = setTimeout(() => chip.classList.remove('talking'), 350)
  }
  clearTimeout(output.timeout)
  output.timeout = setTimeout(() => {
    if (gauge) gauge.value = 0
  }, 240)
}
export function stopPreview() {
  if (preview) preview.close()
  preview = null
}
export async function playPreview(bytes) {
  stopPreview()
  const ctx = (preview = new AudioContext())
  const data = await ctx.decodeAudioData(new Uint8Array(bytes).buffer)
  if (preview !== ctx) return
  const source = ctx.createBufferSource()
  source.buffer = data
  source.connect(ctx.destination)
  await ctx.resume()
  source.onended = () => {
    if (ctx === preview) stopPreview()
  }
  source.start()
}
