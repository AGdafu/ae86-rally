import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
test('appearance survives movement and apply-all preserves individual positions', async () => {
  assert.ok(existsSync(new URL('../dist/touch-layout.js', import.meta.url)))
  const { updateTouchLayout, applyTouchAppearance, touchAppearance } = await import('../dist/touch-layout.js')
  const original = { left: { x: 10, y: 84, size: 140, opacity: 35 }, right: { x: 25, y: 84 } }
  const moved = updateTouchLayout(original, 'left', { x: 12, y: 70 })
  assert.deepEqual(moved.left, { x: 12, y: 70, size: 140, opacity: 35 })
  const all = applyTouchAppearance(moved, 'left')
  assert.deepEqual(all.right, { x: 25, y: 84, size: 140, opacity: 35 })
  assert.deepEqual(touchAppearance({}), { size: 100, opacity: 100 })
  assert.deepEqual(touchAppearance({ size: 999, opacity: -1 }), { size: 160, opacity: 20 })
  assert.deepEqual(touchAppearance(JSON.parse(JSON.stringify(all)).left), { size: 140, opacity: 35 })
  assert.equal(original.left.x, 10)
})
