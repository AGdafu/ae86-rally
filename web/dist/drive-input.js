// Logical controls are the OR of physical sources, not one shared boolean.
// An unrelated touch release can never cancel a held keyboard accelerator.
const PULSES = new Set(['back', 'downshift', 'upshift', 'gearLock', 'headlights'])
const MOUSE_MASK = { Mouse0: 1, Mouse1: 4, Mouse2: 2, Mouse3: 8, Mouse4: 16 }

export function createDriveInputStore(values) {
  const held = new Map()
  const refresh = action => {
    values[action] = [...held.values()].some(value => value === action)
  }
  return {
    set(action, source, pressed) {
      if (!action || !source) return false
      const before = Boolean(values[action])
      const oldAction = held.get(source)
      if (pressed) held.set(source, action)
      else if (oldAction === action) held.delete(source)
      if (oldAction && oldAction !== action) refresh(oldAction)
      refresh(action)
      const rising = !before && values[action]
      if (rising && PULSES.has(action)) values[`${action}Pulse`] = (values[`${action}Pulse`] || 0) + 1
      return rising
    },
    releasePrefix(prefix) {
      const affected = new Set()
      for (const [source, action] of held) if (source.startsWith(prefix)) {
        held.delete(source); affected.add(action)
      }
      for (const action of affected) refresh(action)
    },
    // MouseEvent.buttons is an authoritative physical snapshot. Reconcile
    // releases only: hovering over UI must never manufacture a new press.
    reconcileMouseButtons(buttons) {
      if (!Number.isInteger(buttons) || buttons < 0) return
      const affected = new Set()
      for (const [source, action] of held) if (source.startsWith('mouse:')) {
        const mask = MOUSE_MASK[source.slice(6)]
        if (mask && !(buttons & mask)) { held.delete(source); affected.add(action) }
      }
      for (const action of affected) refresh(action)
    },
    clear() {
      held.clear()
      for (const key of Object.keys(values)) if (typeof values[key] === 'boolean') values[key] = false
    },
  }
}
