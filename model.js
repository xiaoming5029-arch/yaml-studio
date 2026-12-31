import { parseAllDocuments, isMap, isSeq, isAlias, visit } from 'yaml'

import { parseTree, findNodeAtOffset, format, applyEdits, printParseErrorCode } from 'jsonc-parser'

export function fileType(name) {
  if (/\.ya?ml$/i.test(name)) return 'YAML'
  return /\.json$/i.test(name) ? 'JSON' : 'TXT'
}

const messages = {
  DUPLICATE_KEY: '同一层级的键不能重复',
  BAD_INDENT: '缩进不一致，请检查前面的空格',
  TAB_AS_INDENT: '请用空格代替 Tab 缩进',
  MISSING_CHAR: '缺少分隔符或结束符',
  MULTILINE_IMPLICIT_KEY: '键名跨行，请检查冒号和缩进',
  BAD_ALIAS: '找不到对应的锚点',
  UNRESOLVED_TAG: '无法识别此 YAML 标签'
}

export function inspect(source, type = 'YAML') {
  if (type === 'TXT') return { diagnostics: [] }
  if (type === 'JSON') return inspectJSON(source)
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
  return { docs, diagnostics }
}

const jsonHints = {
  InvalidSymbol:'无效的 JSON 符号', InvalidNumberFormat:'数字格式错误',
  PropertyNameExpected:'属性名须用双引号包裹，末尾不能有多余逗号',
  ValueExpected:'缺少 JSON 值', ColonExpected:'属性名后需要冒号',
  CommaExpected:'缺少逗号', CloseBraceExpected:'缺少右大括号 }',
  CloseBracketExpected:'缺少右方括号 ]', EndOfFileExpected:'根节点后有多余内容',
  InvalidCommentToken:'标准 JSON 不支持注释', UnexpectedEndOfString:'字符串缺少结束引号',
  InvalidEscapeCharacter:'无效的转义字符', InvalidUnicode:'无效的 Unicode 转义'
}

function inspectJSON(source) {
  const errors = []
  const root = parseTree(source, errors, { disallowComments:true, allowTrailingComma:false })
  const diagnostics = errors.map(({offset, length, error}) => ({
    from:offset, to:offset + length, severity:'error',
    message:jsonHints[printParseErrorCode(error)] ?? 'JSON 格式错误'
  }))
  return { root, diagnostics }
}

export function breadcrumbs(result, pos) {
  if (result.diagnostics[0]?.severity === 'error') return []
  if (result.root) return jsonPath(result.root, pos)
  const doc = result.docs?.findLast(d => d.range[0] <= pos && pos <= d.range[2])
  if (!doc) return []
  const path = []
  if (result.docs.length > 1) path.push({ label:'文档 ' + (result.docs.indexOf(doc) + 1), from:doc.range[0] })
  let node = doc.contents
  while (isMap(node) || isSeq(node)) {
    const map = isMap(node)
    const index = node.items.findIndex(child => {
      const start = map ? child.key : child
      const end = map ? child.value ?? child.key : child
      return start?.range?.[0] <= pos && (pos < end?.range?.[2] || pos === end?.range?.[1])
    })
    if (index < 0) break
    const item = node.items[index]
    path.push(map ? {label:String(item.key.value ?? item.key), from:item.key.range[0]}
      : {label:'[' + index + ']', from:item.range[0]})
    node = map ? item.value : item
  }
  return path
}

function jsonPath(root, pos) {
  const path = []
  let node = findNodeAtOffset(root, pos, true)
  while (node?.parent) {
    const parent = node.parent
    if (parent.type === 'array') path.push({label:'[' + parent.children.indexOf(node) + ']', from:node.offset})
    if (node.type === 'property') path.push({label:node.children[0].value, from:node.offset})
    node = parent
  }
  return path.reverse()
}

export function formatted(result, indent, source) {
  if (result.diagnostics.length) throw Error(result.diagnostics[0].message)
  if (result.docs) return result.docs.map(doc => doc.toString({ indent, lineWidth: 0 })).join('')
  if (!result.root) return source
  // Edit whitespace only. Re-serializing JS numbers would lose precision and reorder numeric keys.
  const options = {tabSize:indent, insertSpaces:true, eol:'\n', insertFinalNewline:source.endsWith('\n')}
  return applyEdits(source, format(source, undefined, options))
}

export function indentWidth(text) {
  const first = /^( +)[^\s#]/m.exec(text)
  return first?.[1].length === 4 ? 4 : 2
}
