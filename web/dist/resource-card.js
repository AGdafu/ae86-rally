import { createElement as h } from 'react'

export function SurfacePerformance({ rows }) {
  return h('div', { className: 'surface-comparison' },
    h('table', { 'aria-label': '当前配置各路面预估性能' },
      h('thead', null, h('tr', null, ...['路面', '0–100 km/h', '极速', '抓地力'].map(label => h('th', { key: label, scope: 'col' }, label)))),
      h('tbody', null, ...rows.map(row => h('tr', { key: row.id },
        h('th', { scope: 'row' }, row.name),
        h('td', null, row.acceleration == null ? '无法达到' : `${row.acceleration.toFixed(1)} s`),
        h('td', null, `${Math.round(row.topSpeed)} km/h`),
        h('td', null, `${row.grip}%`))))),
    h('small', null, '当前配置预估 · 抓地力以标准柏油基准为 100%'))
}

// Shared maintenance presentation; depletion remains owned by the driving simulation.
export function ResourceCard({ title, code, percent, enabled, action, onToggle, onFill, onAdjust, acceleration, topSpeed }) {
  return h('article', { className: 'maintenance-card' },
    h('div', { className: 'maintenance-card-top' },
      h('div', null, h('small', null, code), h('h4', null, title)),
      h('button', { type: 'button', className: 'maintenance-switch', role: 'switch', 'aria-checked': enabled, 'aria-label': `${title}消耗`, onClick: () => onToggle(!enabled) },
        h('span', null, enabled ? '消耗开启' : '消耗关闭'), h('i', { 'aria-hidden': true }))),
    h('div', { className: 'maintenance-value' }, h('strong', null, percent, h('small', null, '%')), h('span', null, title === '燃油' ? '当前油量' : '剩余寿命')),
    h('div', { className: 'maintenance-meter', 'aria-hidden': true }, h('i', { style: { width: `${percent}%` } })),
    h('button', { type: 'button', className: 'maintenance-fill', disabled: percent >= 100, onClick: onFill }, percent >= 100 ? (title === '燃油' ? '燃油已满' : '轮胎完好') : action),
    h('label', { className: 'maintenance-adjust' },
      h('span', null, '手动调整', h('b', null, `${percent}%`)),
      h('input', { type: 'range', min: 0, max: 100, step: 1, value: percent, 'aria-label': `${title}剩余百分比`, onChange: event => onAdjust(Number(event.target.value)) }),
      h('small', null, '0%', h('span', null, '100%'))),
    acceleration != null && topSpeed != null && h('div', { className: 'maintenance-performance', 'aria-label': '当前车辆预估性能' },
      h('div', null, h('small', null, '0–100 km/h · 预估'), h('strong', null, acceleration.toFixed(1), h('em', null, 's'))),
      h('div', null, h('small', null, '柏油极速 · 预估'), h('strong', null, Math.round(topSpeed), h('em', null, 'km/h')))))
}
