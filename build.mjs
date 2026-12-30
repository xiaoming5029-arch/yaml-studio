import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { build } from 'esbuild'

const read = path => readFileSync(path, 'utf8')
const icons = new Set('sun moon braces brackets letter-t hash toggle-right minus link chevron-right chevron-down pencil copy circle-check alert-circle alert-triangle search file-code'.split(' '))
const template = read('index.html').replace(/@([\w-]+)/g, (_, id) => {
  icons.add(id)
  return '<svg aria-hidden="true"><use href="#icon-' + id + '"/></svg>'
})
const symbols = [...icons].map(id => {
  const svg = read('node_modules/@tabler/icons/icons/outline/' + id + '.svg')
  return '<symbol id="icon-' + id + '" viewBox="0 0 24 24">' + svg.slice(svg.indexOf('>')+1, svg.indexOf('</svg>')) + '</symbol>'
}).join('')
const css = read('style.css')
  .replace('FONT_URL', 'data:font/woff2;base64,' +
    readFileSync('node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2').toString('base64'))
  .replace('FOLD_URL', 'data:image/svg+xml;base64,' +
    readFileSync('node_modules/@tabler/icons/icons/outline/chevron-down.svg').toString('base64'))
const bundle = await build({
  entryPoints: ['app.js'], bundle: true, write: false, minify: true, loader: {'.yaml':'text'},
  target: 'es2022', metafile: true, legalComments: 'inline'
})
const packages = new Set(['@tabler/icons','@fontsource/jetbrains-mono'])
for (const input of Object.keys(bundle.metafile.inputs)) {
  const match = input.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)/)
  if (match) packages.add(match[1])
}
const licenses = [...packages].map(name => {
  const base = 'node_modules/' + name + '/'
  const file = ['LICENSE','LICENSE.md','LICENSE.txt','LICENSE-MIT'].find(f => existsSync(base + f))
  return name + '\n' + read(base + file)
}).join('\n\n')
const html = template.replace('/* styles */', () => css)
  .replace('<!-- symbols -->', () => '<svg style="display:none">' + symbols + '</svg>')
  .replace('/* app */', () => bundle.outputFiles[0].text)
  .replace('</body>', () => '<!--\n' + licenses.replaceAll('-->', '-- >') + '\n-->\n</body>')
writeFileSync('YAML Studio.html', html)
