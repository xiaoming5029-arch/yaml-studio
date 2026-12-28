import { readFileSync, writeFileSync } from 'node:fs'
import { Resvg } from '@resvg/resvg-js'

const stack = readFileSync('node_modules/@tabler/icons/icons/outline/stack-2.svg','utf8')
  .replace('currentColor', 'white').replace('<svg','<svg x="5" y="5"')
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 34" width="34" height="34">' +
  '<rect width="34" height="34" fill="#087d66" rx="10"/>' + stack + '</svg>'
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
