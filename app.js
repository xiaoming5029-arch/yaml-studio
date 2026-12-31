import { basicSetup, EditorView } from 'codemirror'
import { EditorState, Compartment } from '@codemirror/state'
import { keymap, placeholder, Decoration, MatchDecorator, ViewPlugin } from '@codemirror/view'
import { HighlightStyle, syntaxHighlighting, indentUnit, foldAll, unfoldAll, foldedRanges } from '@codemirror/language'
import { undo, redo, undoDepth, redoDepth, indentWithTab, isolateHistory } from '@codemirror/commands'
import { openSearchPanel, search } from '@codemirror/search'
import { setDiagnostics } from '@codemirror/lint'
import { json } from '@codemirror/lang-json'
import { yaml } from '@codemirror/lang-yaml'
import { tags } from '@lezer/highlight'
import { inspect, formatted, breadcrumbs, fileType, indentWidth } from './model.js'
import { icon, setupMenus } from './menus.js'
import sample from './sample.yaml'

const $ = id => document.getElementById(id)
const desktop = window.chrome?.webview
const dialog = document.querySelector('dialog')
const tabs = []
const editor = new EditorView({parent:$('editor')})
const wrapping = new Compartment(), spacing = new Compartment(), language = new Compartment()
const defaultSize = 15
const glyphs = {YAML:'file-code', JSON:'braces', TXT:'file-text'}
let fontSize = defaultSize, wrap = false
let active, saving, result, pending, toastTimer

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
const leadingSpace = new MatchDecorator({
  regexp: /^[ \t]+/g,
  decoration: match => Decoration.mark({class:active.type === 'YAML' && match[0].includes('\t') ? 'indent-tab' : 'indent-guide'})
})
const guides = ViewPlugin.define(view => ({
  decorations: leadingSpace.createDeco(view),
  update(change) { this.decorations = leadingSpace.updateDeco(change, this.decorations) }
}), {decorations: plugin => plugin.decorations})

function languageMode(type) {
  if (type === 'TXT') return []
  return [type === 'JSON' ? json() : yaml(), guides, syntaxHighlighting(syntax)]
}

function indentation(width) {
  return [indentUnit.of(' '.repeat(width)), EditorState.tabSize.of(width)]
}

function load(text, name, path = '', replaceBlank = true) {
  const existing = path && tabs.find(tab => tab.path.toLowerCase() === path.toLowerCase())
  if (existing) return activate(existing)
  if (replaceBlank && active?.placeholder && tabs.length === 1) tabs.pop()
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : ''
  const tab = {name, path, type:fileType(name), bom, eol:text.includes('\r\n') ? '\r\n' : '\n', indent:indentWidth(text)}
  tab.state = EditorState.create({
    doc:text.slice(bom.length),
    extensions:[
      basicSetup, language.of(languageMode(tab.type)), chinese, search({top:true}),
      placeholder('在这里输入内容，或拖入文件'),
      EditorView.contentAttributes.of({'aria-label':'文件内容', spellcheck:'false'}),
      EditorView.domEventHandlers({mousedown:startSelection}),
      keymap.of([indentWithTab]), spacing.of(indentation(tab.indent)),
      wrapping.of(wrap ? EditorView.lineWrapping : []),
      EditorView.updateListener.of(onUpdate)
    ]
  })
  tab.original = tab.state.doc
  tabs.push(tab)
  activate(tab)
}

function newFile(ext = 'yaml') {
  let name = '未命名.' + ext
  for (let i = 2; tabs.some(t => t.name === name); i++) name = '未命名 ' + i + '.' + ext
  load('', name, '', false)
}

function activate(tab) {
  if (active === tab) return editor.focus()
  if (active) active.scroll = editor.scrollSnapshot()
  active = tab
  clearTimeout(pending)
  pending = null
  editor.setState(tab.state)
  const effects = [wrapping.reconfigure(wrap ? EditorView.lineWrapping : [])]
  if (tab.scroll) effects.push(tab.scroll)
  editor.dispatch({effects})
  renderTabs()
  showType()
  refresh()
  editor.focus()
}

function showType() {
  const {name, path, type, eol, indent} = active
  $('name').textContent = name
  $('name').title = path || name
  $('type').textContent = type
  $('typeIcon').dataset.type = type
  $('typeIcon').replaceChildren(icon(glyphs[type]))
  $('linebreak').textContent = eol === '\n' ? 'LF' : 'CRLF'
  $('indent').textContent = indent + ' 空格'
  $('editor').style.setProperty('--unit', indent + 'ch')
  $('fold').hidden = $('format').hidden = type === 'TXT'
}

function renderTabs() {
  const items = tabs.map(tab => {
    const el = document.createElement('div')
    tab.el = el
    el.className = tab.dirty ? 'tab dirty' : 'tab'
    el.dataset.type = tab.type
    el.dataset.active = tab === active
    const select = document.createElement('button')
    select.setAttribute('role','tab')
    select.setAttribute('aria-selected', tab === active)
    select.title = tab.path || tab.name
    const title = document.createElement('span')
    title.className = 'filename'
    title.textContent = tab.name
    select.append(icon(glyphs[tab.type]), title)
    select.onclick = () => activate(tab)
    const close = document.createElement('button')
    close.className = 'close'
    close.title = '关闭 ' + tab.name
    close.setAttribute('aria-label',close.title)
    close.append(icon('x'))
    close.onclick = () => closeTab(tab)
    el.onauxclick = e => { if (e.button === 1) closeTab(tab) }
    el.append(select, close)
    return el
  })
  $('tabs').replaceChildren(...items)
  $('scroll').hidden = true
  updateOverflow()
  active.el.scrollIntoView({block:'nearest',inline:'nearest'})
  updateTitle()
}

function updateOverflow() {
  const extra = $('scroll').hidden ? 0 : $('scroll').offsetWidth + 4
  $('scroll').hidden = $('tabs').scrollWidth <= $('tabs').clientWidth + extra
}

function closeTab(tab = active) {
  if (tab === saving?.tab) return toast('正在保存，请稍后关闭')
  if (tab.dirty && !confirm('“' + tab.name + '”尚未保存，确定放弃修改并关闭吗？')) return
  const index = tabs.indexOf(tab)
  if (tab.path) desktop.postMessage({action:'close',path:tab.path})
  tabs.splice(index,1)
  if (tab !== active) return renderTabs()
  if (tabs.length) activate(tabs[index] ?? tabs.at(-1))
  else {
    newFile()
    active.placeholder = true
  }
}

function updateTitle() {
  document.title = (tabs.some(t => t.dirty) ? '* ' : '') + active.name + ' · foolish'
}

function updateDirty(tab) {
  tab.dirty = !tab.original.eq(tab.state.doc)
  tab.el.classList.toggle('dirty',tab.dirty)
  updateTitle()
}

function onUpdate(update) {
  active.state = update.state
  if (update.docChanged) {
    active.placeholder = false
    clearTimeout(pending)
    pending = setTimeout(refresh, 130)
    updateDirty(active)
  }
  if (update.docChanged || update.selectionSet) cursor()
  if (update.transactions.length) {
    $('undo').disabled = !undoDepth(update.state)
    $('redo').disabled = !redoDepth(update.state)
    const folded = foldedRanges(update.state).size > 0
    const label = folded ? '全部展开' : '全部折叠'
    if ($('fold').title !== label) {
      $('fold').title = label
      $('fold').setAttribute('aria-label',label)
      $('fold').replaceChildren(icon(folded ? 'chevrons-down' : 'chevrons-up'))
    }
  }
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
  if (pending || !result) return
  const path = breadcrumbs(result, Math.max(pos, line.from + line.text.search(/\S/)))
  const trail = $('crumbs')
  trail.replaceChildren()
  for (const item of path) {
    const part = document.createElement('button')
    part.textContent = part.title = item.label
    part.onclick = () => jump(item.from)
    trail.append(icon('chevron-right'),part)
  }
  trail.scrollLeft = trail.scrollWidth
}

function refresh() {
  clearTimeout(pending)
  pending = null
  const doc = editor.state.doc
  result = inspect(doc.toString(),active.type)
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
    status.onclick = problem.onclick = () => jump(issue.from)
  } else if (active.type === 'TXT') status.replaceChildren(icon('file-text'), '纯文本')
  else status.replaceChildren(icon('circle-check'), '语法正确')
  $('format').disabled = !!issue || !(result.docs?.length || result.root)
  $('stats').textContent = doc.lines + ' 行  ·  ' + new Blob([output()]).size.toLocaleString() + ' B'
  cursor()
}

function jump(pos) {
  editor.dispatch({selection:{anchor:pos},scrollIntoView:true})
  editor.focus()
}

function format() {
  if (active.type === 'TXT') return toast('纯文本无需格式化')
  if (pending) refresh()
  if ($('format').disabled) return toast('请先检查 ' + active.type + ' 内容')
  const {doc,selection} = editor.state
  const insert = formatted(result, active.indent, doc.toString())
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

function output() {
  return active.bom + editor.state.doc.sliceString(0, undefined, active.eol)
}

function save(as = false) {
  if (desktop) {
    if (saving) return toast('正在保存')
    saving = {tab:active, doc:editor.state.doc}
    desktop.postMessage({action:as || !active.path ? 'saveAs' : 'save',
      path:active.path, name:active.name, text:output()})
    return
  }
  if (as) return ask('另存为','输入文件名（含扩展名）',active.name, input => {
    if (!input.trim() || /[\\/:*?"<>|]/.test(input)) throw Error('请输入有效的文件名')
    rename(active,input.trim())
    save()
  })
  const a = document.createElement('a')
  const url = URL.createObjectURL(new Blob([output()],{type:'text/plain;charset=utf-8'}))
  a.href = url
  a.download = active.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
  active.original = editor.state.doc
  active.placeholder = false
  updateDirty(active)
  toast('已请求下载 ' + active.name)
}

function rename(tab,name) {
  tab.name = name
  tab.placeholder = false
  const type = fileType(name)
  if (tab.type !== type) {
    tab.type = type
    const effects = language.reconfigure(languageMode(type))
    if (tab === active) editor.dispatch({effects})
    else tab.state = tab.state.update({effects}).state
  }
  renderTabs()
  if (tab === active) {
    showType()
    refresh()
  }
}

async function openFiles(files) {
  for (const file of files) {
    if (desktop) {
      desktop.postMessageWithAdditionalObjects({action:'drop'},[file])
      continue
    }
    try {
      const bytes = await file.arrayBuffer()
      load(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),file.name)
    } catch { toast('无法打开，请选择 UTF-8 编码的文本文件') }
  }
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


$('prev').onclick = () => $('tabs').scrollBy({left:-240,behavior:'smooth'})
$('next').onclick = () => $('tabs').scrollBy({left:240,behavior:'smooth'})
$('tabs').onwheel = e => {
  if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
    e.preventDefault()
    $('tabs').scrollLeft += e.deltaY
  }
}
window.addEventListener('resize',updateOverflow)
$('name').onclick = () => jump(0)
$('fold').onclick = () => foldedRanges(editor.state).size ? unfoldAll(editor) : foldAll(editor)
$('new').onclick = () => newFile()
$('open').onclick = () => desktop ? desktop.postMessage({action:'open'}) : $('upload').click()
$('save').onclick = () => save()
$('upload').onchange = e => {
  openFiles([...e.target.files])
  e.target.value = ''
}
$('theme').onclick = () => theme(!document.body.classList.contains('dark'))
$('cancel').onclick = () => dialog.close()
$('undo').onclick = () => undo(editor)
$('redo').onclick = () => redo(editor)
$('find').onclick = () => openSearchPanel(editor)
$('copy').onmousedown = event => event.preventDefault()
$('copy').onclick = () => {
  const { doc, selection } = editor.state
  const {eol} = active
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
  active.indent = active.indent === 2 ? 4 : 2
  editor.dispatch({effects:spacing.reconfigure(indentation(active.indent))})
  showType()
  toast('每层缩进 ' + active.indent + ' 个空格')
}

setupMenus({
  newFile, save, closeTab, format, toast,
  example:() => load(sample,'application.yaml'),
  fold:() => foldAll(editor), unfold:() => unfoldAll(editor),
  zoom:step => changeFontSize(step ? fontSize + step : defaultSize),
  selectAll:() => {
    editor.dispatch({selection:{anchor:0,head:editor.state.doc.length}})
    editor.focus()
  },
  goLine:() => ask('跳到行','行号（1 至 ' + editor.state.doc.lines + '）','',input => {
    const number = Number(input)
    if (!Number.isInteger(number) || number < 1 || number > editor.state.doc.lines) throw Error('请输入有效行号')
    jump(editor.state.doc.line(number).from)
  }),
  associate:desktop && (() => desktop.postMessage({action:'associate'}))
})

window.addEventListener('beforeunload',e => {
  if (!desktop && tabs.some(t => t.dirty)) {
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
  if (!dialog.open) openFiles([...e.dataTransfer.files])
},true)
window.addEventListener('wheel', e => {
  if (!e.ctrlKey || !e.deltaY) return
  e.preventDefault()
  e.stopPropagation()
  changeFontSize(fontSize - Math.sign(e.deltaY))
}, {capture:true, passive:false})
window.addEventListener('keydown', e => {
  if (dialog.open || $('menu').matches(':popover-open')) return
  const mod = e.ctrlKey || e.metaKey
  const key = e.key.toLowerCase()
  if (mod && key === '0') changeFontSize(defaultSize)
  else if (mod && key === 's') save(e.shiftKey)
  else if (mod && key === 'o') $('open').click()
  else if (e.altKey && e.shiftKey && key === 'f') format()
  else if (mod && key === 'f') openSearchPanel(editor)
  else if (mod && key === 'n') newFile()
  else if (mod && key === 'w') closeTab()
  else if (mod && key === 'tab') {
    const offset = e.shiftKey ? -1 : 1
    activate(tabs[(tabs.indexOf(active) + tabs.length + offset) % tabs.length])
  } else return
  e.preventDefault()
},true)

function setupDesktop() {
  desktop.addEventListener('message', ({data}) => {
    if (data.action === 'fontSize') return applyFontSize(data.size)
    if (data.action === 'copied') return toast('已复制到剪贴板')
    if (data.action === 'load') return load(data.text, data.name, data.path)
    if (data.action === 'saved') {
      const {tab, doc} = saving
      saving = null
      tab.original = doc
      tab.path = data.path
      updateDirty(tab)
      rename(tab,data.name)
      toast('已保存 ' + data.name)
    }
    if (data.action === 'cancel' || data.action === 'saveError') saving = null
    if (data.action === 'error' || data.action === 'saveError') alert(data.message)
  })
  desktop.postMessage({action:'ready'})
}

if (!desktop) {
  $('save').replaceChildren(icon('download'))
  $('save').title = '下载文件副本 (Ctrl+S)'
  try { fontSize = Number(localStorage.getItem('yamlStudio.fontSize')) || defaultSize }
  catch { /* Local HTML files may have storage disabled. */ }
}
applyFontSize(fontSize)
theme(false)
newFile()
active.placeholder = true
if (desktop) setupDesktop()
for (const button of document.querySelectorAll('button[title]')) button.setAttribute('aria-label',button.title)
