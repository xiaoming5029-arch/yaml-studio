import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { build } from 'esbuild'

const read = path => readFileSync(path, 'utf8')
const icons = new Set('sun moon braces code chevrons-down circle-check alert-circle alert-triangle file-code file-text x download'.split(' '))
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
  define: { APP_VERSION: JSON.stringify(JSON.parse(read('package.json')).version) },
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
const html = template.replace('AVATAR_URL', 'data:image/png;base64,' + readFileSync('avatar.png').toString('base64'))
  .replace('/* styles */', () => css)
  .replace('<!-- symbols -->', () => '<svg style="display:none">' + symbols + '</svg>')
  .replace('/* app */', () => bundle.outputFiles[0].text)
  .replace('</body>', () => '<!--\n' + licenses.replaceAll('-->', '-- >') + '\n-->\n</body>')
writeFileSync('foolish.html', html)
