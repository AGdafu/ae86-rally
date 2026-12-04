// The existing slider reads left=short, right=tall (not a literal final-drive
// tooth ratio). All three cars use the same range/shift/torque convention.
const clamp = (x, low, high) => Math.max(low, Math.min(high, x))
const smooth = (x, low, high) => {
  const t = clamp((x - low) / (high - low), 0, 1)
  return t * t * (3 - 2 * t)
}
export const getRatioTopSpeedScale = ratio => 1 + (ratio - 1) * .9
export const getRatioGearTopScale = ratio => getRatioTopSpeedScale(ratio)
export const getRatioAccelerationScale = ratio => getRatioTopSpeedScale(ratio) ** -3
export const getRatioShiftSpeedScale = (ratio, config) => getRatioGearTopScale(ratio, config)
export const getMinimumGearTime = (baseTime, ratio, config, tireScale = 1, boostScale = 1) =>
  .20 * tireScale * boostScale

// The legacy 5->6 request was 185 km/h, above fifth's 180 km/h rev ceiling.
// Only unreachable requests are corrected; existing attainable shift points
// (including all AE86 forward shifts) retain their established road speeds.
export function getUpshiftSpeedKmh(gear, automatic, gears, surface) {
  const requested = automatic.upAt[gear]
  const ceiling = gears[gear].topSpeed * 3.6
  const shift = requested >= ceiling ? ceiling * .96 : requested
  // Loose ground can consume the last few percent of thrust before the
  // limiter. Keep the next gear reachable without changing any gear ratios.
  return surface === 'grass' || surface === 'gravel' ? Math.min(shift, ceiling * .93) : shift
}
export function getDownshiftSpeedKmh(gear, automatic, gears) {
  if (gear <= 1) return 0
  // Leave room for the real speed lost during a shift. Otherwise correcting
  // 5->6 alone makes sixth immediately downshift, repeating indefinitely.
  return Math.min(automatic.downBelow[gear], getUpshiftSpeedKmh(gear - 1, automatic, gears) * .92)
}

// Distinct wheel-force calibrations retain the cars' default acceleration
// hierarchy. These are gameplay values, not manufacturer torque figures.
const DRIVE_FORCE_SCALE = { ae86: 1.6, rally1: 1.75, fe: 1.5 }

// Force-based forward acceleration. Old exponential chasing of
// each gear's ceiling gave enormous launch force followed by a near-zero tail,
// with artificial 1–2 s waits doing most of the work. Now the engine has a broad
// torque band, gearing changes wheel force and road-speed range together, and
// only the last 2 m/s taper into the actual rev/vehicle limit. No change to
// steering, coast, brake or boost multipliers. AE86 keeps its v185 curve.
export function stepGearedDrive(speed, target, gearTopSpeed, response, delta, config) {
  // A downshift/shorter setup cannot freewheel above its rev ceiling just
  // because the driver is still holding W. Keep engine drag dissipative.
  if (speed > target) return speed + (target - speed) * Math.min(1, Math.max(0, delta) * 1.4)
  const rpm = clamp(Math.abs(speed) / Math.max(.1, gearTopSpeed), 0, 1)
  const torqueBand = (.85 + .15 * smooth(rpm, 0, .3)) * (1 - .18 * smooth(rpm, .75, 1))
  const headroom = Math.max(0, target - speed)
  return speed + Math.min(headroom, Math.max(0, delta) * Math.max(0, response) * (DRIVE_FORCE_SCALE[config?.model] ?? 1.6) * torqueBand * Math.min(1, headroom / 2))
}
export const stepAe86Drive = (speed, target, gearTopSpeed, response, delta) =>
  stepGearedDrive(speed, target, gearTopSpeed, response, delta, { model: 'ae86' })

// Calibrated with the live 60 Hz drivetrain on flat asphalt, stock ratios.
const hardTireLaunch = {
  ae86:   { dry: 1.038, light: 1.034, medium: 1.024, heavy: 1.016 },
  rally1: { dry: 1.046, light: 1.048, medium: 1.042, heavy: 1.028 },
  fe:     { dry: 1.058, light: 1.058, medium: 1.046, heavy: 1.036 },
}
export function hardTireDriveScale(tire, model, weather, speedKmh) {
  if (tire !== 'hard' || speedKmh >= 100) return 1
  const launch = hardTireLaunch[model]
  return launch[weather] ?? launch.dry
}
