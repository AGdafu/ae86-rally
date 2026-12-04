// R3F resets its own elapsed time when switching to/from frameloop="never".
// Gameplay deadlines must instead use a monotonic, pause-aware clock.
export const advanceDrivingClock = (elapsed, delta, active) => elapsed + (active && Number.isFinite(delta) ? Math.max(0, Math.min(delta,.1)) : 0)
