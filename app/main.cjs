const { app, BrowserWindow, ipcMain, shell, safeStorage, session, clipboard, dialog } = require('electron')
const bouyomi = require('./bouyomi.cjs')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const { ConsoleBot, readableError } = require('./service.cjs')
const speech = require('./speech.cjs')
let micRequest
function trusted(event) {
  return (
    event.sender === win.webContents &&
    event.senderFrame === win.webContents.mainFrame &&
    event.senderFrame?.url === entry
  )
}
function micAllowed(webContents, permission) {
  const r = bot.voices.get(micRequest?.guild)
  return (
    permission === 'media' &&
    webContents === win?.webContents &&
    webContents?.getURL() === entry &&
    !!r &&
    r.session === micRequest.session &&
    micRequest.until > Date.now()
  )
}
const entry = pathToFileURL(path.join(__dirname, 'index.html')).href
let win,
  file,
  busy = false
const bot = new ConsoleBot((event, data) => {
  if (win && !win.isDestroyed()) win.webContents.send('update', event, data)
})
function forget() {
  fs.rmSync(file, { force: true })
}
async function dispatch(op, p) {
  switch (op) {
    case 'copyText':
      if (typeof p.text !== 'string' || p.text.length > 12000)
        throw Error('コピーする内容を確認してください。')
      clipboard.writeText(p.text)
      return
    case 'openPost': {
      if (
        ![p.guild, p.channel, p.message].every((v) => typeof v === 'string' && /^\d{15,22}$/.test(v)) ||
        !bot.client?.guilds.cache.get(p.guild)?.channels.cache.get(p.channel)?.viewable
      )
        throw Error('この投稿は開けません。')
      return shell.openExternal('https://discord.com/channels/' + p.guild + '/' + p.channel + '/' + p.message)
    }
    case 'voiceNames':
      return speech.voices()
    case 'bouyomiSite':
      return shell.openExternal('https://chi.usamimi.info/Program/Application/BouyomiChan/')
    case 'bouyomiCheck':
      return bouyomi.request()
    case 'bouyomiInstall': {
      const pick = await dialog.showOpenDialog(win, {
        title: '棒読みちゃんのフォルダーに Plugin_Orbit.dll を追加',
        buttonLabel: '連携プラグインを追加',
        properties: ['openFile'],
        filters: [{ name: 'BouyomiChan.exe', extensions: ['exe'] }],
      })
      if (pick.canceled) return false
      await bouyomi.install(pick.filePaths[0])
      return true
    }
    case 'preview':
      return speech.synth(p)
    case 'prepareMic': {
      const room = bot.voices.get(p.guild)
      if (!room || room.session !== p.session || !room.canSpeak())
        throw Error('接続と発言権限を確認してください。')
      micRequest = { guild: p.guild, session: p.session, until: Date.now() + 25000 }
      return
    }
    case 'init': {
      const saved = fs.existsSync(file)
      let intents = {}
      if (saved)
        try {
          const { members, content } = JSON.parse(safeStorage.decryptString(fs.readFileSync(file)))
          intents = { members: !!members, content: !!content }
        } catch {}
      return { saved, ...intents, version: app.getVersion(), perm: require('./service.cjs').perm }
    }
    case 'portal':
      return shell.openExternal('https://discord.com/developers/applications')
    case 'botPortal': {
      const id = bot.client?.user?.id
      if (!/^\d{15,22}$/.test(id)) throw Error('Bot に接続してください。')
      return shell.openExternal('https://discord.com/developers/applications/' + id + '/bot')
    }
    case 'invite': {
      const id = bot.client?.user?.id
      if (!id) throw Error('Bot に接続してください。')
      return shell.openExternal(
        'https://discord.com/oauth2/authorize?client_id=' + id + '&scope=bot&permissions=8',
      )
    }
    case 'forget':
      return forget()
    case 'logout':
      return bot.close()
    case 'connect': {
      let config = p
      if (p.saved) {
        try {
          config = JSON.parse(safeStorage.decryptString(fs.readFileSync(file)))
          config.members = p.members
          config.content = p.content
        } catch {
          throw Error('保存した情報を読み出せません。削除して再入力してください。')
        }
      }
      const { token, members, content } = config
      if (typeof token !== 'string' || !token.trim()) throw Error('Bot トークンを入力してください。')
      const info = await bot.connect(token.trim(), !!members, !!content)
      try {
        if (p.save || p.saved) {
          const data = safeStorage.encryptString(JSON.stringify({ token: token.trim(), members, content }))
          fs.writeFileSync(file, data)
        } else forget()
      } catch {
        info.warning = '接続情報の保存・更新に失敗しました。'
      }
      return info
    }
    default:
      return bot.run(op, p)
  }
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.setAppUserModelId('jp.orbit.discordconsole')
  app.on('second-instance', () => {
    win?.restore()
    win?.focus()
  })
  app.whenReady().then(() => {
    file = path.join(app.getPath('userData'), 'connection.bin')
    session.defaultSession.setPermissionRequestHandler((c, p, cb, d) => {
      cb(micAllowed(c, p) && d.mediaTypes?.length === 1 && d.mediaTypes[0] === 'audio')
    })
    session.defaultSession.setPermissionCheckHandler(
      (c, p, _origin, d) => micAllowed(c, p) && d.mediaType !== 'video',
    )
    ipcMain.on('microphone', (event, guild, id, pcm) => {
      if (!trusted(event)) return
      const room = bot.voices.get(guild)
      if (room && room.session === id) room.accept(pcm)
    })
    ipcMain.on('quiet', (event, guild, id, all) => {
      if (!trusted(event)) return
      const room = bot.voices.get(guild)
      if (!room || room.session !== id) return
      micRequest = null
      room.setMic(false)
      if (all === 'mic') return
      room.setListen(false)
      if (all) {
        room.setAuto(null)
        room.stop()
      }
    })
    ipcMain.handle('orbit', async (event, op, p = {}) => {
      if (!trusted(event)) return { error: '操作を許可できません。' }
      if (busy) return { error: '処理中です。少し待ってからもう一度お試しください。' }
      busy = true
      try {
        return { data: await dispatch(op, p) }
      } catch (e) {
        return { error: readableError(e) }
      } finally {
        busy = false
      }
    })
    win = new BrowserWindow({
      width: 1240,
      height: 840,
      minWidth: 1000,
      minHeight: 720,
      backgroundColor: '#10111b',
      icon: path.join(__dirname, 'orbit.ico'),
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
        devTools: !app.isPackaged,
      },
    })
    win.removeMenu()
    win.webContents.on('render-process-gone', () => bot.close())
    win.webContents.on('did-start-loading', () => {
      if (bot.client) bot.close()
    })
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    win.once('ready-to-show', () => win.show())
    win.loadURL(entry)
  })
  app.on('window-all-closed', () => {
    bot.close()
    app.quit()
  })
}
