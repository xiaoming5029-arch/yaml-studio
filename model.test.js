import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inspect, formatted, scalarEdit, indentWidth } from './model.js'

test('indentation follows the file and tab indentation is flagged', () => {
  assert.equal(indentWidth('# test\nserver:\n    port: 80'), 4)
  assert.equal(indentWidth('list:\n  - item'), 2)
  assert.equal(indentWidth(''), 2)
  assert.match(inspect('a:\n\tb: 1').diagnostics[0].message, /Tab/)
})

test('nested field edits target only the scalar, leaving anchors and comments in place', () => {
  const source = '# 测试\nservice:\n  port: &port 8080  # 端口\nalias: *port\n'
  const { roots, diagnostics } = inspect(source)
  assert.deepEqual(diagnostics, [])
  const port = roots[0].children[0]
  assert.equal(port.path, '$.service.port')
  assert.equal(roots[1].type, 'alias')
  const {from, to, insert} = scalarEdit(source, port, '9090')
  assert.equal(source.slice(0, from) + insert + source.slice(to),
    '# 测试\nservice:\n  port: &port 9090  # 端口\nalias: *port\n')
})

test('Kubernetes titles preserve paths and track edits to the resource name', () => {
  const source = 'apiVersion: v1\nkind: Service\nmetadata:\n  name: demo-api\n'
  const [service] = inspect(source).roots
  assert.equal(service.label, 'Service')
  assert.equal(service.resourceName, 'demo-api')
  const name = service.children[2].children[0]
  assert.equal(name.path, '$.metadata.name')
  const {from, to, insert} = scalarEdit(source, name, 'web')
  assert.equal(inspect(source.slice(0, from) + insert + source.slice(to)).roots[0].resourceName, 'web')

  const [first, second] = inspect(source + '---\nkind: ordinary\n').roots
  assert.equal(first.resourceName, 'demo-api')
  assert.equal(first.children[0].path, '$0.apiVersion')
  assert.equal(second.label, '文档 2')
  assert.equal(second.children[0].path, '$1.kind')
})

test('an edit inside a flow collection cannot add extra items', () => {
  const source = 'hosts: [one, two]'
  const item = inspect(source).roots[0].children[1]
  assert.throws(() => scalarEdit(source, item, 'two, three'), /单个/)
  assert.equal(scalarEdit(source, item, '"a,b"').insert, '"a,b"')
})

test('formatting preserves numeric literals, comments and document boundaries', () => {
  const { docs } = inspect('a:\n    x: 1.2345678901234567890 # keep\n---\nb: 12345678901234567890\nc: 0010\n')
  const output = formatted(docs, 2)
  assert.equal(output, 'a:\n  x: 1.2345678901234567890 # keep\n---\nb: 12345678901234567890\nc: 0010\n')
  assert.equal(inspect(output).roots.length, 2)
})

test('diagnostics point into the original document', () => {
  const bad = inspect('a: 1\na: 2')
  assert.equal(bad.diagnostics[0].from, 5)
  assert.match(bad.diagnostics[0].message, /重复/)
  assert.equal(inspect('map: {x: [1').diagnostics[0].severity, 'error')
  assert.equal(inspect('port: *missing').diagnostics[0].severity, 'error')
  assert.equal(inspect('path: !env HOME').diagnostics[0].severity, 'warning')
})

test('empty, scalar, omitted values and block strings can be viewed', () => {
  assert.deepEqual(inspect('# comment').roots, [])
  assert.equal(inspect('false').roots[0].type, 'boolean')
  assert.equal(inspect('{key}').roots[0].type, 'null')
  assert.equal(inspect('text: |\n  ok\n').roots[0].value, 'ok\n')
})
