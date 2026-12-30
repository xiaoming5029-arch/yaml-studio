import { basicSetup, EditorView } from 'codemirror'
import { EditorState, Compartment } from '@codemirror/state'
import { keymap, placeholder, Decoration, MatchDecorator, ViewPlugin } from '@codemirror/view'
import { HighlightStyle, syntaxHighlighting, indentUnit } from '@codemirror/language'
import { undo, redo, undoDepth, redoDepth, indentWithTab, isolateHistory } from '@codemirror/commands'
import { openSearchPanel, search } from '@codemirror/search'
import { setDiagnostics } from '@codemirror/lint'
import { yaml } from '@codemirror/lang-yaml'
import { tags } from '@lezer/highlight'
import { inspect, formatted, scalarEdit, indentWidth } from './model.js'
import { createTree, icon } from './tree.js'
import sample from './sample.yaml'

const $ = id => document.getElementById(id)
const desktop = window.chrome?.webview
let path = '', saving
const dialog = document.querySelector('dialog')
const narrow = matchMedia('(max-width: 760px)')
const wrapping = new Compartment(), spacing = new Compartment()
let filename, original, eol, bom, result, pending, toastTimer
let indent = 2, wrap = false, preferredMode = 'source'
const defaultSize = 15
let fontSize = defaultSize

const syntax = HighlightStyle.define([
  {tag:tags.propertyName, color:'var(--key)'},
  {tag:[tags.string, tags.content], color:'var(--string)'},
  {tag:tags.number, color:'var(--number)'},
  {tag:[tags.bool,tags.null,tags.labelName,tags.typeName], color:'var(--bool)'},
  {tag:tags.comment, color:'var(--comment)', fontStyle:'italic'},
  {tag:[tags.punctuation,tags.meta], color:'var(--muted)'}
])
const chinese = EditorState.phrases.of({
  Find:'查找', Replace:'替换', next:'下一个', previous:'上一个', all:'全选',
  'match case':'区分大小写', regexp:'正则', 'by word':'全词', replace:'替换',
  'replace all':'全部替换', close:'关闭', 'Go to line':'跳到行', go:'前往',
  'Fold line':'折叠行', 'Unfold line':'展开行'
})
const tree = createTree($('tree'), $('query'), {jump, edit, copy})
const editor = new EditorView({parent:$('editor')})

const leadingSpace = new MatchDecorator({
  regexp: /^[ \t]+/g,
  decoration: match => Decoration.mark({class:match[0].includes('\t') ? 'indent-tab' : 'indent-guide'})
})
const guides = ViewPlugin.define(view => ({
  decorations: leadingSpace.createDeco(view),
  update(change) { this.decorations = leadingSpace.updateDeco(change, this.decorations) }
}), {decorations: plugin => plugin.decorations})

function indentation(width) {
  indent = width
  $('indent').textContent = width + ' 空格'
  $('indent').title = '当前每层 ' + width + ' 个空格，点击切换。Tab 增加缩进，Shift+Tab 减少缩进'
  $('editor').style.setProperty('--unit', width + 'ch')
  return [indentUnit.of(' '.repeat(width)), EditorState.tabSize.of(width)]
}

function load(text, name, location = '') {
  path = location
  filename = name
  bom = text.startsWith('\uFEFF') ? '\uFEFF' : ''
  eol = text.includes('\r\n') ? '\r\n' : '\n'
  $('linebreak').textContent = eol === '\n' ? 'LF' : 'CRLF'
  editor.setState(EditorState.create({
    doc:text.slice(bom.length),
    extensions:[
      basicSetup, yaml(), syntaxHighlighting(syntax), chinese, search({top:true}),
      placeholder('粘贴 YAML，或把文件拖到这里'),
      EditorView.contentAttributes.of({'aria-label':'YAML 源码', spellcheck:'false'}),
      EditorView.domEventHandlers({mousedown: startSelection}),
      keymap.of([indentWithTab]),
      guides, spacing.of(indentation(indentWidth(text))),
      wrapping.of(wrap ? EditorView.lineWrapping : []),
      EditorView.updateListener.of(update => {
        if (update.docChanged) {
          clearTimeout(pending)
          pending = setTimeout(refresh, 130)
          $('tree').inert = true
          updateName()
        }
        if (update.docChanged || update.selectionSet) cursor()
      })
    ]
  }))
  original = editor.state.doc
  refresh(true)
  updateName()
}

function startSelection(event, view) {
  if (event.button !== 0 || event.detail !== 1 || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return
  const {main} = view.state.selection
  if (main.empty) return
  // Collapse before CodeMirror interprets dragging inside the selection as a text move.
  const pos = view.posAtCoords({x:event.clientX, y:event.clientY})
  if (pos !== null && pos >= main.from && pos <= main.to) view.dispatch({selection:{anchor:pos}})
}

function cursor() {
  const { doc, selection } = editor.state
  const pos = selection.main.head, line = doc.lineAt(pos)
  const length = selection.ranges.reduce((n,r) => n + r.to - r.from, 0)
  const title = length ? '复制选中内容' : '复制全部源码'
  if ($('copy').title !== title) {
    $('copy').title = title
    $('copy').setAttribute('aria-label', title)
  }
  $('position').textContent = length ? '已选 ' + length + ' 个字符' : '行 ' + line.number + '，列 ' + (pos - line.from + 1)
  if (!pending && !length && document.body.dataset.mode !== 'source') {
    const keyStart = line.from + line.text.search(/\S/)
    tree.highlight(Math.max(pos, keyStart), editor.hasFocus)
  }
}

function refresh(reset = false) {
  clearTimeout(pending)
  pending = null
  const doc = editor.state.doc
  const text = doc.toString()
  result = inspect(text)
  editor.dispatch(setDiagnostics(editor.state, result.diagnostics))
  const issue = result.diagnostics[0]
  const status = $('status'), problem = $('problem')
  status.className = problem.className = issue?.severity ?? 'valid'
  status.disabled = !issue
  problem.hidden = !issue
  if (issue) {
    issue.line = doc.lineAt(issue.from).number
    const where = '第 ' + issue.line + ' 行'
    const message = where + ' · ' + issue.message
    status.replaceChildren(icon(issue.severity === 'error' ? 'alert-circle':'alert-triangle'),
      result.diagnostics.length + ' 处' + (issue.severity === 'error' ? '问题':'警告'))
    problem.textContent = problem.title = message
    status.onclick = problem.onclick = () => jump(issue.from, true)
  } else status.replaceChildren(icon('circle-check'), '语法正确')
  $('format').disabled = !!issue || !result.docs.length
  $('undo').disabled = !undoDepth(editor.state)
  $('redo').disabled = !redoDepth(editor.state)
  $('stats').textContent = doc.lines + ' 行  ·  ' + new Blob([output()]).size.toLocaleString() + ' B'
  tree.update(result.roots, issue?.severity === 'error' ? issue : null, reset)
  $('tree').inert = false
  cursor()
}

function jump(pos, force = false) {
  if (document.body.dataset.mode === 'tree' && (force || narrow.matches)) mode('source')
  editor.dispatch({ selection:{anchor:pos}, scrollIntoView:true })
  if (document.body.dataset.mode !== 'tree') editor.focus()
}

function edit(item) {
  const source = editor.state.doc.toString()
  const value = source.slice(item.from, item.to)
  if (value.includes('\n')) return jump(item.from, true)
  ask('编辑值', item.path + '  ·  使用 YAML 语法', value, input => {
    const changes = scalarEdit(source, item, input)
    editor.dispatch({changes, selection:{anchor:item.from}, annotations:isolateHistory.of('full')})
    refresh()
  })
}

function format() {
  if (pending) refresh()
  if ($('format').disabled) return toast('请先检查 YAML 内容')
  const insert = formatted(result.docs, indent)
  const {doc,selection} = editor.state
  if (doc.toString() === insert) return toast('格式已规范')
  editor.dispatch({changes:{from:0,to:doc.length,insert},
    selection:{anchor:Math.min(selection.main.head,insert.length)},annotations:isolateHistory.of('full')})
  toast('已格式化，可按 Ctrl+Z 撤销')
}

function ask(title, hint, initial, apply) {
  dialog.querySelector('h3').textContent = title
  const field = apply ? $('entry') : $('manual')
  $('entry').hidden = !apply
  $('manual').hidden = !!apply
  $('hint').htmlFor = field.id
  $('hint').textContent = hint
  field.value = initial
  $('feedback').textContent = ''
  dialog.querySelector('form').onsubmit = event => {
    event.preventDefault()
    try {
      apply?.(field.value)
      dialog.close()
    } catch (e) { $('feedback').textContent = e.message }
  }
  dialog.showModal()
  field.select()
}

function toast(text) {
  clearTimeout(toastTimer)
  $('toast').textContent = text
  $('toast').hidden = false
  toastTimer = setTimeout(() => $('toast').hidden = true, 2300)
}

async function copy(text) {
  if (desktop && text) return desktop.postMessage({action:'copy', text})
  try {
    await navigator.clipboard.writeText(text)
    toast('已复制到剪贴板')
  } catch {
    ask('手动复制', '请按 Ctrl+C 复制选中的文本', text)
  }
}

function updateName() {
  $('name').textContent = filename
  $('name').title = path || filename
  $('dirty').hidden = editor.state.doc.eq(original)
  document.title = ($('dirty').hidden ? '' : '* ') + filename + ' · YAML Studio'
}

function output() {
  return bom + editor.state.doc.sliceString(0, undefined, eol)
}

function save(as = false) {
  if (desktop) {
    if (saving) return
    saving = editor.state.doc
    desktop.postMessage({action: as || !path ? 'saveAs' : 'save', name:filename, text:output()})
    return
  }
  const a = document.createElement('a')
  const url = URL.createObjectURL(new Blob([output()],{type:'application/yaml;charset=utf-8'}))
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
  original = editor.state.doc
  updateName()
  toast('已请求下载 ' + filename)
}

function canReplace() {
  return !saving && ($('dirty').hidden || confirm('当前修改尚未保存，确定放弃修改吗？'))
}

function yamlName(name) {
  return /\.ya?ml$/i.test(name) ? name : name.replace(/\.(txt|json)$/i,'') + '.yaml'
}

async function open(file) {
  if (!file) return
  if (desktop) {
    if (canReplace()) desktop.postMessageWithAdditionalObjects({action:'drop'},[file])
    return
  }
  try {
    const bytes = await file.arrayBuffer()
    const text = new TextDecoder('utf-8',{fatal:true, ignoreBOM:true}).decode(bytes)
    if (canReplace()) load(text, yamlName(file.name))
  } catch { toast('无法打开，请选择 UTF-8 编码的文本文件') }
}

function mode(value) {
  preferredMode = value
  const current = narrow.matches && value === 'split' ? 'source' : value
  document.body.dataset.mode = current
  for (const tab of document.querySelectorAll('nav button')) {
    tab.setAttribute('aria-pressed',tab.dataset.mode === current)
  }
  editor.requestMeasure()
  cursor()
}

function theme(dark) {
  document.body.classList.toggle('dark',dark)
  $('theme').replaceChildren(icon(dark ? 'sun':'moon'))
  $('theme').title = dark ? '切换浅色主题':'切换深色主题'
  $('theme').setAttribute('aria-label',$('theme').title)
}

function applyFontSize(size) {
  fontSize = Math.min(36, Math.max(10, size))
  document.body.style.setProperty('--code-size', fontSize + 'px')
  editor.requestMeasure()
}

function changeFontSize(size) {
  applyFontSize(size)
  toast('字号 ' + fontSize + ' px · Ctrl+0 恢复默认')
  if (desktop) desktop.postMessage({action:'fontSize', size:fontSize})
  else {
    try { localStorage.setItem('yamlStudio.fontSize', fontSize) }
    catch { toast('当前浏览器无法保存字号，本次调整仍然有效') }
  }
}

function resize(percent) {
  const limit = Math.min(49, 35000 / document.querySelector('main').clientWidth)
  const width = Math.max(limit, Math.min(100-limit, percent))
  $('handle').setAttribute('aria-valuenow',Math.round(width))
  document.body.style.setProperty('--split', width + '%')
}

$('handle').onpointerdown = e => {
  const bar = $('handle')
  const bounds = bar.parentElement.getBoundingClientRect()
  bar.setPointerCapture(e.pointerId)
  bar.onpointermove = event => resize((event.clientX - bounds.left) * 100 / bounds.width)
  bar.onlostpointercapture = () => bar.onpointermove = null
}
$('handle').ondblclick = () => resize(52)
$('handle').onkeydown = e => {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    resize(Number($('handle').getAttribute('aria-valuenow')) + (e.key === 'ArrowLeft' ? -3 : 3))
  }
}
for (const tab of document.querySelectorAll('nav button')) tab.onclick = () => mode(tab.dataset.mode)
narrow.onchange = () => mode(preferredMode)
$('theme').onclick = () => theme(!document.body.classList.contains('dark'))
$('cancel').onclick = () => dialog.close()
$('undo').onclick = () => undo(editor)
$('redo').onclick = () => redo(editor)
$('find').onclick = () => openSearchPanel(editor)
$('copy').onmousedown = event => event.preventDefault()
$('copy').onclick = () => {
  const { doc, selection } = editor.state
  const ranges = selection.ranges.filter(range => !range.empty)
  copy(ranges.length ? ranges.map(r => doc.sliceString(r.from, r.to, eol)).join(eol) : doc.sliceString(0, doc.length, eol))
}
$('format').onclick = format
$('wrap').onclick = () => {
  wrap = !wrap
  $('wrap').setAttribute('aria-pressed',wrap)
  editor.dispatch({effects:wrapping.reconfigure(wrap ? EditorView.lineWrapping : [])})
}
$('indent').onclick = () => {
  editor.dispatch({effects:spacing.reconfigure(indentation(indent === 2 ? 4 : 2))})
  toast('每层缩进 ' + indent + ' 个空格，按 Shift+Alt+F 格式化全文')
}
$('expand').onclick = () => tree.setExpanded(true)
$('collapse').onclick = () => tree.setExpanded(false)
$('open').onclick = () => {
  if (!desktop) $('upload').click()
  else if (canReplace()) desktop.postMessage({action:'open'})
}
$('upload').onchange = e => {
  open(e.target.files[0])
  e.target.value = ''
}
$('save').onclick = () => save()
$('files').onclick = () => $('files').hidePopover()
$('new').onclick = () => {
  if (!canReplace()) return
  load('', 'untitled.yaml')
  if (document.body.dataset.mode === 'tree') mode('source')
  editor.focus()
}
$('example').onclick = () => { if (canReplace()) load(sample,'application.yaml') }
$('rename').onclick = () => ask('重命名','下载时使用此文件名',filename, input => {
  if (!input.trim() || /[\\/:*?"<>|]/.test(input)) throw Error('请输入有效的文件名')
  filename = yamlName(input.trim())
  updateName()
})
window.addEventListener('beforeunload',e => {
  if (!desktop && !$('dirty').hidden) {
    e.preventDefault()
    e.returnValue = true
  }
})
window.addEventListener('dragover',e => {
  if (e.dataTransfer.types.includes('Files')) {
    e.preventDefault()
    $('drop').hidden = false
  }
},true)
window.addEventListener('dragleave',e => { if (!e.relatedTarget) $('drop').hidden = true })
window.addEventListener('drop',e => {
  if (!e.dataTransfer.files.length) return
  e.preventDefault()
  e.stopPropagation()
  $('drop').hidden = true
  if (!dialog.open) open(e.dataTransfer.files[0])
},true)
window.addEventListener('wheel', e => {
  if (!e.ctrlKey || !e.deltaY) return
  e.preventDefault()
  e.stopPropagation()
  changeFontSize(fontSize - Math.sign(e.deltaY))
}, {capture:true, passive:false})
window.addEventListener('keydown', e => {
  if (dialog.open) return
  const mod = e.ctrlKey || e.metaKey
  const key = e.key.toLowerCase()
  if (mod && key === '0') changeFontSize(defaultSize)
  else if (mod && key === 's') save(e.shiftKey)
  else if (mod && key === 'o') $('open').click()
  else if (e.altKey && e.shiftKey && key === 'f') format()
  else if (mod && key === 'f' && document.body.dataset.mode !== 'tree' && e.target !== $('query')) openSearchPanel(editor)
  else if ((mod && key === 'f') || (key === '/' && !editor.hasFocus && e.target.tagName !== 'INPUT' && document.body.dataset.mode !== 'source')) $('query').focus()
  else return
  e.preventDefault()
},true)

function setupDesktop() {
  $('save').replaceChildren(icon('device-floppy'),Object.assign(document.createElement('span'), {textContent:'保存'}))
  $('save').title = '保存文件 (Ctrl+S)'
  $('rename').hidden = true
  $('saveAs').hidden = $('associate').hidden = false
  $('saveAs').title = '另存为 (Ctrl+Shift+S)'
  $('saveAs').onclick = () => save(true)
  $('associate').onclick = () => desktop.postMessage({action:'associate'})
  desktop.addEventListener('message', ({data}) => {
    if (data.action === 'fontSize') return applyFontSize(data.size)
    if (data.action === 'copied') return toast('已复制到剪贴板')
    if (data.action === 'load') {
      load(data.text, data.name, data.path)
      editor.focus()
    } else if (data.action === 'saved') {
      original = saving
      filename = data.name
      path = data.path
      updateName()
      toast('已保存 ' + filename)
    } else if (data.action === 'error') {
      alert(data.message)
    }
    saving = null
  })
  desktop.postMessage({action:'ready'})
}

if (!desktop) {
  try { fontSize = Number(localStorage.getItem('yamlStudio.fontSize')) || defaultSize }
  catch { /* Local HTML files may have storage disabled. */ }
}
applyFontSize(fontSize)
theme(false)
mode(preferredMode)
resize(52)
load(sample, 'application.yaml')
if (desktop) setupDesktop()
for (const button of document.querySelectorAll('button[title]')) button.setAttribute('aria-label',button.title)
