const { Resvg } = require('@resvg/resvg-js'),
  fs = require('fs')
const sizes = [16, 24, 32, 48, 64, 128, 256]
const head = Buffer.alloc(6 + sizes.length * 16)
head.writeUInt16LE(1, 2)
head.writeUInt16LE(sizes.length, 4)
let offset = head.length
const pngs = sizes.map((width, i) => {
  const png = new Resvg(fs.readFileSync('app/mark.svg'), { fitTo: { mode: 'width', value: width } })
    .render()
    .asPng()
  const n = 6 + i * 16
  head[n] = head[n + 1] = width % 256
  head.writeUInt16LE(1, n + 4)
  head.writeUInt16LE(32, n + 6)
  head.writeUInt32LE(png.length, n + 8)
  head.writeUInt32LE(offset, n + 12)
  offset += png.length
  return png
})
fs.writeFileSync('app/orbit.ico', Buffer.concat([head, ...pngs]))
