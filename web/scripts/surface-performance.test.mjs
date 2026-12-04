import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import * as cards from '../dist/resource-card.js'

test('surface comparison renders final values for all surfaces and handles unreachable 100 km/h', () => {
  assert.equal(typeof cards.SurfacePerformance, 'function')
  const rows = [
    { id: 'asphalt', name: '柏油', acceleration: 6.45, topSpeed: 182.6, grip: 100 },
    { id: 'grass', name: '草地', acceleration: 9.25, topSpeed: 121.3, grip: 86 },
    { id: 'gravel', name: '砂石', acceleration: null, topSpeed: 83.1, grip: 74 },
  ]
  const html = renderToStaticMarkup(cards.SurfacePerformance({ rows }))
  for (const value of ['柏油', '草地', '砂石', '6.5', '9.3', '183', '121', '83', '86%', '74%', '无法达到']) assert.ok(html.includes(value), value)
  const changed = renderToStaticMarkup(cards.SurfacePerformance({ rows: [{ ...rows[0], acceleration: 7.8, topSpeed: 170, grip: 90 }] }))
  for (const value of ['7.8', '170', '90%']) assert.ok(changed.includes(value), value)
  assert.ok(!changed.includes('6.5'))
})
