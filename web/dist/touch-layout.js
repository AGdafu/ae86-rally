export function usesTouchDriving(device, touchOnly) {
  const platform = device.userAgentData?.platform || device.platform
  if (device.userAgentData?.mobile || /Android|iPhone|iPad|iPod/i.test(platform) || /Android|iPhone|iPad|iPod/i.test(device.userAgent)) return true
  // iPadOS can request the desktop site and identify itself as a Mac.
  if (/Mac/i.test(platform)) return device.maxTouchPoints > 1
  return device.maxTouchPoints > 0 && touchOnly
}

export function touchAppearance(position = {}) {
  const clamp = (value, min, max) => Math.min(max, Math.max(min, Number.isFinite(value) ? value : 100))
  return { size: clamp(position.size, 60, 160), opacity: clamp(position.opacity, 20, 100) }
}
export function updateTouchLayout(layout, name, patch) {
  return { ...layout, [name]: { ...layout[name], ...patch } }
}
export function applyTouchAppearance(layout, name) {
  const appearance = touchAppearance(layout[name])
  return Object.fromEntries(Object.entries(layout).map(([key, value]) => [key, { ...value, ...appearance }]))
}
