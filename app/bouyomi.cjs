const fs = require('node:fs/promises')
const { constants } = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const net = require('node:net')
const pipe = '\\\\.\\pipe\\Orbit.Bouyomi.v1'
const plugin = 'Plugin_Orbit.dll'
const offline =
  '棒読みちゃんに接続できません。棒読みちゃんを起動し、「その他」で Orbit を有効にしてください。'

async function install(exe) {
  if (!/^[a-z]:\\/i.test(exe) || path.basename(exe).toLowerCase() !== 'bouyomichan.exe')
    throw Error('ローカルの BouyomiChan.exe を選択してください。')
  const compiler = path.join(process.env.WINDIR, 'Microsoft.NET', 'Framework', 'v3.5', 'csc.exe')
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'Orbit-plugin-'))
  const source = path.join(dir, 'Plugin_Orbit.cs')
  const output = path.join(dir, plugin)
  try {
    await fs.writeFile(source, await fs.readFile(path.join(__dirname, 'Plugin_Orbit.cs')))
    await promisify(execFile)(
      compiler,
      [
        '/nologo',
        '/codepage:65001',
        '/target:library',
        '/platform:x86',
        '/optimize+',
        '/r:System.Windows.Forms.dll',
        '/r:System.Drawing.dll',
        '/r:' + exe,
        '/out:' + output,
        source,
      ],
      { cwd: dir, timeout: 20000, windowsHide: true },
    )
    await fs.copyFile(output, path.join(path.dirname(exe), plugin), constants.COPYFILE_EXCL)
  } catch (e) {
    if (e.code === 'EEXIST')
      throw Error('Plugin_Orbit.dll は導入済みです。棒読みちゃんを再起動して有効にしてください。')
    if (['EPERM', 'EACCES'].includes(e.code))
      throw Error('書き込めません。棒読みちゃんを書き込み可能なフォルダーに展開してください。')
    throw Error(
      '連携プラグインを作成できません。棒読みちゃん β20・β21 と .NET Framework 3.5 を確認してください。',
    )
  } finally {
    await Promise.all([source, output].map((f) => fs.unlink(f).catch(() => {})))
    await fs.rmdir(dir).catch(() => {})
  }
}

// Only send text after the local plug-in identifies the protocol. A zero length is a health check.
function request(text = '', rate = 1, signal) {
  if (signal?.aborted) return Promise.reject(Error('読み上げを中止しました。'))
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(pipe)
    let received = Buffer.alloc(0),
      greeted = false,
      size = null,
      wave,
      offset = 0,
      done = false
    const timeout = setTimeout(
      () => finish('棒読みちゃんの応答がありません。再生の一時停止や設定を確認してください。'),
      text ? 28000 : 3000,
    )
    const cancel = () => finish('読み上げを中止しました。')
    function finish(error, result) {
      if (done) return
      done = true
      clearTimeout(timeout)
      signal?.removeEventListener('abort', cancel)
      socket.destroy()
      if (error) reject(Error(error))
      else resolve(result)
    }
    signal?.addEventListener('abort', cancel, { once: true })
    socket.on('error', () => finish(offline))
    socket.on('close', () => finish(offline))
    socket.on('data', (chunk) => {
      if (size === null) received = Buffer.concat([received, chunk])
      if (!greeted) {
        if (received.length < 6) return
        if (received.toString('ascii', 0, 6) !== 'ORBIT1' || received.length !== 6) return finish(offline)
        received = Buffer.alloc(0)
        greeted = true
        const data = Buffer.from(text, 'utf8')
        const header = Buffer.alloc(8)
        header.writeInt32LE(data.length)
        header.writeInt32LE(Math.round(rate * 100), 4)
        socket.write(text ? Buffer.concat([header, data]) : header.subarray(0, 4))
        return
      }
      if (size === null) {
        if (received.length < 4) return
        size = received.readInt32LE()
        received = received.subarray(4)
        if (!text && size === 0) return finish(null, true)
        if (!text || size < 44 || size > 8000000)
          return finish('棒読みちゃんの WAV 出力に失敗しました。声質や音量を確認してください。')
        wave = Buffer.alloc(size)
        chunk = received
        received = null
      }
      if (chunk.length > size - offset) return finish('棒読みちゃんからの音声データが無効です。')
      offset += chunk.copy(wave, offset)
      if (offset === size) {
        if (wave.toString('ascii', 0, 4) !== 'RIFF' || wave.toString('ascii', 8, 12) !== 'WAVE')
          return finish('棒読みちゃんからの音声データが無効です。')
        finish(null, wave)
      }
    })
  })
}
module.exports = { install, request }
