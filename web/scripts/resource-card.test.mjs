import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'

test('performance beside each slider displays current absolute estimates after updates', async () => {
  const { ResourceCard } = await import('../dist/resource-card.js')
  const props = { title: '燃油', percent: 40, enabled: true, acceleration: 6.38, topSpeed: 183.6 }
  const first = renderToStaticMarkup(ResourceCard(props))
  assert.match(first, /6\.4/)
  assert.match(first, /184/)
  const next = renderToStaticMarkup(ResourceCard({ ...props, acceleration: 7.12, topSpeed: 171.2 }))
  assert.match(next, /7\.1/)
  assert.match(next, /171/)
  assert.doesNotMatch(next, /6\.4|184/)
})

test('resource card shows remaining quantity and disables refill only when full', async () => {
  assert.ok(existsSync(new URL('../dist/resource-card.js', import.meta.url)), 'resource card must exist')
  const { ResourceCard } = await import('../dist/resource-card.js')
  const props = { title: '燃油', code: 'FUEL', percent: 31, enabled: false, action: '加满燃油', onToggle() {}, onFill() {}, onAdjust() {} }
  const html = renderToStaticMarkup(ResourceCard(props))
  assert.match(html, /31/)
  assert.match(html, /role="switch" aria-checked="false"/)
  assert.doesNotMatch(html, /disabled=""/)
  const full = renderToStaticMarkup(ResourceCard({ ...props, percent: 100, enabled: true }))
  assert.match(full, /disabled=""/)
  assert.match(full, /aria-checked="true"/)
})

test('manual slider passes percentage as number and switch toggles without changing quantity', async () => {
  assert.ok(existsSync(new URL('../dist/resource-card.js', import.meta.url)), 'resource card must exist')
  const { ResourceCard } = await import('../dist/resource-card.js')
  let quantity = 31, enabled = true
  const tree = ResourceCard({ title: '燃油', code: 'FUEL', percent: quantity, enabled, action: '加满燃油', onToggle: value => enabled = value, onFill() {}, onAdjust: value => quantity = value })
  const nodes = []
  function visit(node) { if (!node || typeof node !== 'object') return; nodes.push(node); [node.props?.children].flat(Infinity).forEach(visit) }
  visit(tree)
  nodes.find(n => n.props?.role === 'switch').props.onClick()
  assert.equal(enabled, false)
  assert.equal(quantity, 31)
  nodes.find(n => n.type === 'input').props.onChange({ target: { value: '68' } })
  assert.equal(quantity, 68)
})
