import { indexTrack } from '../dist/track-distance.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { SHANGHAI_CONFIG, workshopFrame } from '../dist/shanghai-track.js'

const source = readFileSync(new URL('../dist/rally.jsx', import.meta.url), 'utf8')
const runtimeCode = source.slice(source.indexOf('const createTrackRuntime = ') + 27, source.indexOf('\nconst SURFACE_TUNING'))
const createRuntime = new Function('THREE', 'workshopFrame', 'indexTrack', `return (${runtimeCode.trim()})`)(THREE, workshopFrame, indexTrack)
const track = createRuntime(SHANGHAI_CONFIG)
const preview = readFileSync(new URL('../dist/course-preview.jsx', import.meta.url), 'utf8')
const helper = preview.slice(preview.indexOf('export function buildCourseDiagram'), preview.indexOf('export function CoursePreview'))
const buildCourseDiagram = new Function(`${helper.replace('export ', '')}; return buildCourseDiagram`)()

test('course selection uses the real smooth centerline at uniform scale with all curves and pit inside its frame', () => {
  const diagram = buildCourseDiagram(track)
  assert.equal(diagram.mainPoints.length, 601)
  assert.equal(diagram.pitPoints.length, 101)
  assert.equal(diagram.width / diagram.height, 9 / 7)
  for (const p of [...diagram.mainPoints, ...diagram.pitPoints]) {
    assert.ok(p.x >= 24.99 && p.x <= diagram.width - 24.99)
    assert.ok(p.y >= 24.99 && p.y <= diagram.height - 24.99)
  }
  for (const i of [30, 140, 400]) {
    const worldA = track.curve.getPointAt(i / 600), worldB = track.curve.getPointAt((i + 10) / 600)
    const a = diagram.mainPoints[i], b = diagram.mainPoints[i + 10]
    assert.ok(Math.abs(Math.hypot(a.x - b.x, a.y - b.y) / worldA.distanceTo(worldB) - diagram.scale) < 1e-9, 'no stretched or shifted middle section')
  }
  assert.deepEqual(diagram.mainPoints[0], diagram.mainPoints.at(-1))
  assert.ok(diagram.mainPath.endsWith(' Z'))
  assert.equal(diagram.arrows.length, 2)
})

test('diagram uses a separate pit path and narrow non-glowing strokes rather than old merged glowing polyline', () => {
  const css = readFileSync(new URL('../dist/course-preview.css', import.meta.url), 'utf8')
  assert.match(preview, /course-preview__pit/)
  assert.match(preview, /course-preview__finish/)
  assert.match(css, /course-preview__route \{[^}]*stroke-width: 2\.2/)
  assert.match(css, /filter: none/)
  assert.match(css, /vector-effect: non-scaling-stroke/)
  assert.doesNotMatch(preview, /<polyline/)
})
