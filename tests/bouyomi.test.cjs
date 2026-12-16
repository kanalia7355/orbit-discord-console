const test = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { spawn, execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { setTimeout: pause } = require('node:timers/promises')
const bouyomi = require('../app/bouyomi.cjs')
const { synth, convert } = require('../app/speech.cjs')
const compiler = path.join(process.env.WINDIR || '', 'Microsoft.NET', 'Framework', 'v3.5', 'csc.exe')
test(
  'Local plugin builds and sends Japanese text, speed and 8 kHz WAV through a private test pipe',
  { skip: !fs.existsSync(compiler), timeout: 18000 },
  async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'Orbit-test-'))
    const exe = path.join(dir, 'BouyomiChan.exe')
    const channel = 'Orbit.Test.' + process.pid
    const bSource = fs
      .readFileSync(require.resolve('../app/bouyomi.cjs'), 'utf8')
      .replaceAll('Orbit.Bouyomi.v1', channel)
    const plugin = fs
      .readFileSync(path.resolve(__dirname, '../app/Plugin_Orbit.cs'), 'utf8')
      .replaceAll('Orbit.Bouyomi.v1', channel)
    fs.writeFileSync(path.join(dir, 'Plugin_Orbit.cs'), plugin)
    fs.writeFileSync(path.join(dir, 'bouyomi.cjs'), bSource)
    const bridge = require(path.join(dir, 'bouyomi.cjs'))
    execFileSync(
      compiler,
      ['/nologo', '/platform:x86', '/codepage:65001', '/out:' + exe, path.join(__dirname, 'BouyomiHost.cs')],
      { windowsHide: true },
    )
    await bridge.install(exe)
    await assert.rejects(bridge.install(exe), /導入済み/)
    const host = spawn(exe, [], { windowsHide: true, cwd: dir, env: { ...process.env, TEMP: dir, TMP: dir } })
    t.after(async () => {
      if (host.exitCode === null) {
        const exit = once(host, 'exit')
        host.stdin.end('\n')
        await exit
      }
      for (const file of ['BouyomiChan.exe', 'Plugin_Orbit.dll', 'Plugin_Orbit.cs', 'bouyomi.cjs'])
        fs.unlinkSync(path.join(dir, file))
      fs.rmdirSync(dir)
    })
    await once(host.stdout, 'data')
    assert.equal(await bridge.request(), true)
    t.mock.method(bouyomi, 'request', bridge.request)
    await pause(80)
    const wav = await synth({ name: 'bouyomi', rate: 1.15, text: 'こんにちは' })
    assert.equal(convert(wav).length, 192000)
    await pause(80)
    await assert.rejects(synth({ name: 'bouyomi', text: 'エラー' }), /WAV/)
    assert.equal(
      fs.readdirSync(dir).some((f) => f.endsWith('.wav')),
      false,
    )
    await assert.rejects(bridge.request('a', 1, AbortSignal.abort()), /中止/)
  },
)
