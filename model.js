import { parseAllDocuments, isMap, isSeq, isAlias, isScalar, isCollection, visit } from 'yaml'

const messages = {
  DUPLICATE_KEY: '同一层级的键不能重复',
  BAD_INDENT: '缩进不一致，请检查前面的空格',
  TAB_AS_INDENT: '请用空格代替 Tab 缩进',
  MISSING_CHAR: '缺少分隔符或结束符',
  MULTILINE_IMPLICIT_KEY: '键名跨行，请检查冒号和缩进',
  BAD_ALIAS: '找不到对应的锚点',
  UNRESOLVED_TAG: '无法识别此 YAML 标签'
}

export function inspect(source) {
  const docs = parseAllDocuments(source, {
    prettyErrors: false, intAsBigInt: true,
    // Re-serializing a parsed number can round decimals or drop leading zeros.
    customTags: tags => tags.map(tag => /:(int|float)$/.test(tag.tag)
      ? { ...tag, stringify: node => node.source } : tag)
  })
  const issues = []
  for (const doc of docs) {
    const anchors = new Set()
    visit(doc, (_, node) => {
      if (node?.anchor) anchors.add(node.anchor)
      if (isAlias(node) && !anchors.has(node.source)) {
        issues.push({ code: 'BAD_ALIAS', pos: node.range, message: '*' + node.source })
      }
    })
    issues.push(...doc.errors, ...doc.warnings)
  }
  const diagnostics = issues.map(issue => {
    const from = Math.max(0, Math.min(source.length, issue.pos[0]))
    const hint = issue.message.includes('end with a ') ? '请检查括号是否配对'
      : issue.message.includes('same column') ? '同级键或列表项需要对齐，请检查缩进' : messages[issue.code]
    return {
      severity: issue.name === 'YAMLWarning' ? 'warning' : 'error',
      from, to: Math.max(from, Math.min(source.length, issue.pos[1])),
      message: hint ? hint + ' · ' + issue.message : issue.message
    }
  }).sort((a,b) => a.severity === b.severity ? a.from - b.from : a.severity === 'error' ? -1 : 1)
  const roots = diagnostics[0]?.severity === 'error' ? [] : docs.flatMap(documentRows)
  return { docs, roots, diagnostics }
}

function documentRows(doc, index, docs) {
  const multi = docs.length > 1
  const node = doc.contents
  if (!multi && !node) return []
  const root = branch(node, multi ? '文档 ' + (index + 1) : '根节点',
    multi ? '$' + index : '$', multi ? doc.range[0] : node.range[0])
  if (isMap(node) && typeof node.get('apiVersion') === 'string') {
    const kind = node.get('kind')
    const name = doc.getIn(['metadata', 'name'])
    if (typeof kind === 'string' && kind) {
      root.label = kind
      root.resourceName = typeof name === 'string' ? name : ''
      return [root]
    }
  }
  return multi || !root.children?.length ? [root] : root.children
}

function branch(node, label, path, start) {
  const [from, to] = node?.range ?? [start, start]
  const item = { label, path, start, from, to, end: node?.range?.[2] ?? to }
  if (isCollection(node)) {
    item.type = isSeq(node) ? 'list' : 'map'
    item.children = node.items.map((child, i) => {
      if (isMap(node)) {
        const key = String(child.key?.value ?? child.key ?? '')
        const part = /^[\w-]+$/.test(key) ? '.' + key : '[' + JSON.stringify(key) + ']'
        return branch(child.value, key || '""', path + part, child.key?.range?.[0] ?? from)
      }
      return branch(child, '[' + i + ']', path + '[' + i + ']', child?.range?.[0] ?? from)
    })
  } else if (isAlias(node)) {
    item.type = 'alias'
    item.value = '*' + node.source
  } else {
    const value = node?.value
    const numeric = typeof value === 'bigint' || typeof value === 'number'
    item.type = value == null ? 'null' : numeric ? 'number' : typeof value === 'boolean' ? 'boolean' : 'string'
    item.value = numeric ? node.source : value === '' ? '""' : String(value ?? 'null')
    item.editable = isScalar(node) && to > from && !node.type?.startsWith('BLOCK') && !node.tag
  }
  return item
}

export function scalarEdit(source, item, input) {
  const text = input.trim()
  const result = inspect(source.slice(0, item.from) + text + source.slice(item.to))
  if (result.diagnostics[0]?.severity === 'error') throw Error(result.diagnostics[0].message)
  // In a flow sequence, an unquoted comma would split one value into two.
  const sameScalar = entry => entry.children ? entry.children.some(sameScalar)
    : entry.path === item.path && entry.editable && entry.from === item.from && entry.to === item.from + text.length
  if (!result.roots.some(sameScalar)) throw Error('请输入单个 YAML 值，含特殊字符的文本请加引号')
  return { from: item.from, to: item.to, insert: text }
}

export function formatted(docs, indent) {
  return docs.map(doc => doc.toString({ indent, lineWidth: 0 })).join('')
}

export function indentWidth(text) {
  const first = /^( +)[^\s#]/m.exec(text)
  return first?.[1].length === 4 ? 4 : 2
}
