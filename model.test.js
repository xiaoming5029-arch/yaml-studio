import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inspect, formatted, breadcrumbs, fileType, indentWidth } from './model.js'

test('indentation follows the file and tab indentation is flagged', () => {
  assert.equal(indentWidth('# test\nserver:\n    port: 80'), 4)
  assert.equal(indentWidth('list:\n  - item'), 2)
  assert.equal(indentWidth(''), 2)
  assert.match(inspect('a:\n\tb: 1').diagnostics[0].message, /Tab/)
})

test('YAML paths include document, array index and nested fields', () => {
  const source = 'a: 1\n---\nspec:\n  ports:\n    - port: 80\n'
  const path = breadcrumbs(inspect(source), source.indexOf('80'))
  assert.deepEqual(path.map(item => item.label), ['文档 2', 'spec', 'ports', '[0]', 'port'])
  assert.equal(path.at(-1).from, source.indexOf('port:'))
  assert.deepEqual(breadcrumbs(inspect('# hello'), 0), [])
})

test('JSON formatting preserves order, exact numbers, escapes and terminal newline', () => {
  const source = '{"9":900719925474099312345,"1":[{"x":"\\u4e00"}]}\n'
  const json = inspect(source,'JSON')
  assert.deepEqual(json.diagnostics, [])
  assert.deepEqual(breadcrumbs(json, source.indexOf('4e00')).map(item => item.label), ['1', '[0]', 'x'])
  assert.equal(formatted(json, 2, source),
    '{\n  "9": 900719925474099312345,\n  "1": [\n    {\n      "x": "\\u4e00"\n    }\n  ]\n}\n')
})

test('JSON rejects comments and trailing commas, plain text bypasses structured editing', () => {
  for (const source of ['{"test":1,}', '// comment\n{}', '[1,]', '{a:1}', '{"x":']) {
    const json = inspect(source, 'JSON')
    assert.equal(json.diagnostics[0].severity, 'error')
    assert.throws(() => formatted(json, 2, source))
    const plain = inspect(source, 'TXT')
    assert.deepEqual(plain.diagnostics, [])
    assert.equal(formatted(plain, 2, source), source)
  }
  assert.deepEqual(['a.YML','b.yaml','c.JSON','d.txt','README'].map(fileType), ['YAML','YAML','JSON','TXT','TXT'])
})

test('formatting preserves numeric literals, comments and document boundaries', () => {
  const result = inspect('a:\n    x: 1.2345678901234567890 # keep\n---\nb: 12345678901234567890\nc: 0010\n')
  const output = formatted(result, 2)
  assert.equal(output, 'a:\n  x: 1.2345678901234567890 # keep\n---\nb: 12345678901234567890\nc: 0010\n')
  assert.equal(inspect(output).docs.length, 2)
})

test('diagnostics point into the original document', () => {
  const bad = inspect('a: 1\na: 2')
  assert.equal(bad.diagnostics[0].from, 5)
  assert.match(bad.diagnostics[0].message, /重复/)
  assert.equal(inspect('map: {x: [1').diagnostics[0].severity, 'error')
  assert.equal(inspect('port: *missing').diagnostics[0].severity, 'error')
  assert.equal(inspect('path: !env HOME').diagnostics[0].severity, 'warning')
})
