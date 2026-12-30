const glyphs = { map:'braces', list:'brackets', string:'letter-t', number:'hash', boolean:'toggle-right', null:'minus', alias:'link' }

export function icon(id) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const use = document.createElementNS(svg.namespaceURI, 'use')
  use.setAttribute('href', '#icon-' + id)
  svg.setAttribute('aria-hidden', 'true')
  svg.append(use)
  return svg
}

function element(tag, className, text) {
  const el = document.createElement(tag)
  el.className = className
  if (text != null) el.textContent = text
  return el
}

function action(glyph, title, run) {
  const button = element('button', 'tool')
  button.title = title
  button.setAttribute('aria-label', title)
  button.append(icon(glyph))
  button.onclick = run
  return button
}

export function createTree(host, query, handlers) {
  let roots = [], error, active, position, filter = ''
  const rows = new Map()
  const collapsed = new Set()
  const matches = new Set()

  function render() {
    rows.clear()
    matches.clear()
    filter = query.value.trim().toLowerCase()
    if (filter) roots.forEach(match)
    const content = document.createDocumentFragment()
    for (const item of roots) appendRow(content, item)
    if (!content.childElementCount) {
      const empty = element('div','empty')
      if (error) {
        empty.append(icon('alert-circle'), '请先修正 YAML 语法')
        const jump = element('button','outline','前往第 ' + error.line + ' 行')
        jump.onclick = () => handlers.jump(error.from, true)
        empty.append(jump)
      } else {
        empty.append(icon(roots.length ? 'search' : 'file-code'), roots.length ? '没有匹配的键或值' : '输入 YAML 后，这里会显示文档结构')
      }
      content.append(empty)
    }
    host.replaceChildren(content)
    active = null
    if (position != null) highlight(position, false)
  }

  function match(item) {
    let found = (item.label + ' ' + (item.resourceName ?? item.value ?? '')).toLowerCase().includes(filter)
    for (const child of item.children ?? []) if (match(child)) found = true
    if (found) matches.add(item)
    return found
  }

  function appendRow(parent, item) {
    if (filter && !matches.has(item)) return
    const expandable = !!item.children?.length
    const open = expandable && (filter || !collapsed.has(item.path))
    const branch = element('div', expandable ? 'branch' : 'branch leaf')
    const resource = item.resourceName != null
    const row = element('div', 'row ' + (resource ? 'resource' : item.type))
    rows.set(item, row)
    if (expandable) {
      const toggle = action(open ? 'chevron-down' : 'chevron-right', open ? '折叠' : '展开', () => {
        if (filter) query.value = ''
        if (open) collapsed.add(item.path)
        else collapsed.delete(item.path)
        render()
        rows.get(item)?.querySelector('button').focus({preventScroll:true})
      })
      toggle.setAttribute('aria-expanded', !!open)
      row.append(toggle)
    } else row.append(element('span','spacer'))
    const label = element('button','label')
    label.title = item.path + (item.value != null ? ' = ' + item.value : '')
    const type = element('span','kind')
    type.append(icon(resource ? 'stack-2' : glyphs[item.type]))
    label.append(type, element('span','key',item.label))
    if (item.resourceName) label.append(element('span','resource-name',item.resourceName))
    if (!item.children) label.append(element('span','colon',':'), element('span','value',item.value))
    else if (!open) label.append(element('span','count',item.children.length))
    label.onclick = () => handlers.jump(item.children ? item.start : item.from)
    row.append(label)
    if (item.editable) {
      row.append(action('pencil','编辑值', () => handlers.edit(item)))
      label.ondblclick = () => handlers.edit(item)
    }
    row.append(action('copy','复制路径', () => handlers.copy(item.path)))
    parent.append(branch)
    branch.append(row)
    if (open) {
      const group = element('div','group')
      item.children.forEach(child => appendRow(group, child))
      branch.append(group)
    }
  }

  function highlight(pos, scroll) {
    position = pos
    active?.classList.remove('selected')
    active = null
    for (const [item, row] of rows) {
      if (item.start > pos) break
      if (pos < item.end || pos === item.to) active = row
    }
    active?.classList.add('selected')
    if (scroll && active && !filter) active.scrollIntoView({block:'nearest'})
  }

  function setExpanded(expanded) {
    query.value = ''
    collapsed.clear()
    function close(items) {
      for (const item of items) {
        if (item.children?.length) {
          collapsed.add(item.path)
          close(item.children)
        }
      }
    }
    if (!expanded) close(roots)
    render()
  }

  query.oninput = render
  return {
    highlight, setExpanded,
    update(items, problem, reset) {
      roots = items
      error = problem
      position = null
      if (reset) {
        collapsed.clear()
        query.value = ''
        host.scrollTop = 0
      }
      render()
    }
  }
}
