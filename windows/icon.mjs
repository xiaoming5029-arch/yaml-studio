import { readFileSync, writeFileSync } from 'node:fs'
import { Resvg } from '@resvg/resvg-js'

const avatar = readFileSync('avatar.png').toString('base64')
const svg = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="384" height="384">' +
  '<image width="384" height="384" xlink:href="data:image/png;base64,' + avatar + '"/></svg>'
const sizes = [16,24,32,48,64,128,256]
const header = Buffer.alloc(6 + sizes.length * 16)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(sizes.length, 4)
let offset = header.length
const icons = sizes.map((size,index) => {
  const png = new Resvg(svg, {fitTo:{mode:'width',value:size}}).render().asPng()
  const i = 6 + index * 16
  header[i] = header[i+1] = size % 256
  header.writeUInt16LE(1, i+4)
  header.writeUInt16LE(32, i+6)
  header.writeUInt32LE(png.length, i+8)
  header.writeUInt32LE(offset, i+12)
  offset += png.length
  return png
})
writeFileSync('.build/studio.ico',Buffer.concat([header,...icons]))
