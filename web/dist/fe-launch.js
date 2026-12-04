// Recover the FE's automatic launch gear after a complete brake stop. Explicit
// gear lock and a fresh manual shift are respected; AE86/Rally are untouched.
export function shouldRestoreFeLaunchGear({ model, mode, locked, forward, back,
  drift, speedKmh, manualShift = false, fuelAvailable = true }) {
  return model === 'fe' && !locked && !manualShift && fuelAvailable
    && forward && !back && !drift && typeof mode === 'number' && mode > 1
    && speedKmh < 3
}
