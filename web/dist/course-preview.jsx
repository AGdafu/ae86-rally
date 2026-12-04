import React, { useMemo } from 'react'
import './course-preview.css'

// This is only a diagram projection: use the actual drivable curve, preserve
// x/z proportions, and never simplify or exaggerate close Shanghai corners.
export function buildCourseDiagram(track) {
  const width = 360, height = 280, padding = 25
  const sample = (curve, count) => Array.from({ length: count + 1 }, (_, index) => {
    const p = curve.getPointAt(index / count)
    return { x: p.x, y: p.z }
  })
  const main = sample(track.curve, 600)
  const pit = track.pitCurve ? sample(track.pitCurve, 100) : []
  const all = [...main, ...pit]
  const minX = Math.min(...all.map(p => p.x)), maxX = Math.max(...all.map(p => p.x))
  const minY = Math.min(...all.map(p => p.y)), maxY = Math.max(...all.map(p => p.y))
  const scale = Math.min((width - padding * 2) / Math.max(1, maxX - minX), (height - padding * 2) / Math.max(1, maxY - minY))
  const project = p => ({ x: width / 2 + (p.x - (minX + maxX) / 2) * scale, y: height / 2 + (p.y - (minY + maxY) / 2) * scale })
  const point = t => {
    const p = track.curve.getPointAt((t + 1) % 1)
    return project({ x: p.x, y: p.z })
  }
  const path = points => points.map((p, index) => `${index ? 'L' : 'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')
  const mainPoints = main.map(project), pitPoints = pit.map(project)
  const finishT = track.finishT ?? 0
  const finish = point(finishT), ahead = point(finishT + .002)
  const direction = Math.atan2(ahead.y - finish.y, ahead.x - finish.x)
  const finishNormal = { x: -Math.sin(direction), y: Math.cos(direction) }
  const arrows = [.34, .76].map(t => {
    const p = point(t), next = point(t + .002)
    return { ...p, angle: Math.atan2(next.y - p.y, next.x - p.x) * 180 / Math.PI }
  })
  return {
    width, height, scale, mainPoints, pitPoints,
    mainPath: `${path(mainPoints)} Z`, pitPath: path(pitPoints), arrows,
    finish, finishNormal,
  }
}

export function CoursePreview({ track }) {
  const diagram = useMemo(() => buildCourseDiagram(track), [track])
  const { finish, finishNormal: normal } = diagram
  return (
    <div className={`course-preview ${track.id === 'shanghai_training' ? 'course-preview--shanghai' : ''}`}>
      <svg className="course-preview__drawing" viewBox={`0 0 ${diagram.width} ${diagram.height}`} role="img" aria-label={`${track.name}线路图，白色横线为起终点，蓝色虚线为检修道；箭头表示行驶方向`}>
        <g className="course-preview__guides" aria-hidden="true">
          <path d="M25 25H47 M25 25V47 M335 25H313 M335 25V47 M25 255H47 M25 255V233 M335 255H313 M335 255V233" />
        </g>
        {diagram.pitPath && <path className="course-preview__pit" d={diagram.pitPath} />}
        <path className="course-preview__route" d={diagram.mainPath} />
        {diagram.arrows.map((arrow, index) => (
          <g key={index} transform={`translate(${arrow.x} ${arrow.y}) rotate(${arrow.angle})`}>
            <path className="course-preview__arrow" d="M-3.8 -4.2L1.8 0L-3.8 4.2" />
          </g>
        ))}
        <line className="course-preview__finish-shadow" x1={finish.x - normal.x * 8} y1={finish.y - normal.y * 8} x2={finish.x + normal.x * 8} y2={finish.y + normal.y * 8} />
        <line className="course-preview__finish" x1={finish.x - normal.x * 7} y1={finish.y - normal.y * 7} x2={finish.x + normal.x * 7} y2={finish.y + normal.y * 7} />
      </svg>
      <div className="course-preview__legend" aria-hidden="true"><span><i />起终点</span>{diagram.pitPath && <span><i className="course-preview__pit-key" />检修道</span>}</div>
    </div>
  )
}
