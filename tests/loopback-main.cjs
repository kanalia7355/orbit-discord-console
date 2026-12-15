// Only loaded by the integration test. No Discord login or physical media devices.
const { app } = require('electron')
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
app.commandLine.appendSwitch('mute-audio')
const { EventEmitter } = require('node:events')
const { PassThrough } = require('node:stream')
const { ConsoleBot, perm } = require('../app/service.cjs')
const { VoiceRoom } = require('../app/room.cjs')
const speaking = Object.assign(new EventEmitter(), { users: new Map() })
let stream
globalThis.stats = { packets: 0, input: 0, output: 0 }
const fake = {
  state: { status: 'ready' },
  joinConfig: { channelId: '5' },
  receiver: {
    speaking,
    subscribe() {
      stream = new PassThrough({ objectMode: true })
      return stream
    },
  },
  subscribe(p) {
    p.subscribe(this)
  },
  dispatchAudio() {},
  setSpeaking() {},
  rejoin() {
    return true
  },
  destroy() {},
  prepareAudioPacket(packet) {
    stats.packets++
    if (!stream || stream.destroyed) speaking.emit('start', 'u1')
    if (stream && !stream.destroyed) stream.write(packet)
  },
}
const channel = {
  id: '5',
  name: 'Test VC',
  type: 2,
  text: true,
  voice: true,
  viewable: true,
  isTextBased: () => true,
  permissionsFor: () => ({ has: () => true }),
  occupants: [{ id: 'u1', name: 'Test Speaker' }],
}
const guild = {
  id: 'test',
  available: true,
  name: 'Test Server',
  members: { cache: new Map(), me: { id: 'bot', voice: { channelId: '5', channel } } },
  channels: { cache: new Map([['5', channel]]) },
}
Object.defineProperties(channel, { guild: { value: guild }, isVoiceBased: { value: () => true } })
ConsoleBot.prototype.connect = async function () {
  let granted = false
  this.client = {
    rest: {
      get: async (path) => {
        if (path === '/applications/@me') {
          granted = true
          return { flags: 1 << 19 }
        }
        if (path !== '/channels/5/messages') throw Error('unexpected ' + path)
        return [
          {
            id: '1430000000000000000',
            channel_id: '5',
            author: { id: '123', username: '読み上げbot', bot: true },
            timestamp: '2026-12-06T12:59:00Z',
            type: 0,
            content: '',
            components: granted
              ? [
                  {
                    type: 17,
                    components: [
                      { type: 10, content: '接続しました <b>テスト</b>' },
                      { type: 1, components: [{ type: 2, label: '切断' }] },
                    ],
                  },
                ]
              : [],
          },
        ]
      },
    },
    user: { id: 'bot' },
    isReady: () => true,
    guilds: { cache: new Map([['test', guild]]) },
    destroy: async () => {},
  }
  this.intents = { content: true, history: false }
  const room = new VoiceRoom(
    fake,
    'test',
    (k, p) => {
      if (k === 'sound') stats.output++
      this.emit(k, p)
    },
    () => true,
  )
  const original = room.accept.bind(room)
  room.accept = (data) => {
    stats.input++
    original(data)
  }
  this.voices.set('test', room)
  return {
    id: 'bot',
    name: 'Test bot',
    guilds: [{ id: guild.id, name: guild.name }],
    perm,
    content: true,
    historyContent: false,
  }
}
ConsoleBot.prototype.snapshot = function () {
  const room = this.voices.get('test')
  return {
    id: 'test',
    name: 'Test Server',
    channels: [{ ...channel, permissionsFor: undefined, isTextBased: undefined }],
    count: 1,
    roles: [],
    vc: room?.channel,
    room: room?.state(),
  }
}
require('../app/main.cjs')
