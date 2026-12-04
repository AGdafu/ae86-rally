import * as THREE from 'three'
import { createRunner, source, configs } from './brake-runtime-harness.mjs'
import * as gearing from '../dist/gearing.js'
import { shouldRestoreFeLaunchGear } from '../dist/fe-launch.js'

// Executes both the actual automatic gearbox and the actual motor/brake loop.
// Flat-road numeric test; not a rendered lap, fuel and tyres held constant.
const begin = source.indexOf('      const gear = gearState.current', source.indexOf('function RallyCar('))
const end = source.indexOf('      const throttleSteerRate = ', begin)
if (begin < 0 || end <= begin) throw new Error('Cannot find production gearbox')
const shift = new Function('scope', `with(scope) { ${source.slice(begin, end)} }`)
export function createGearedRunner({ ratio = 1, model = 'ae86', fps = 60, initialGear = 1, tire, surface = 'asphalt', weather = 'clear', ...options } = {}) {
  const car = createRunner({ model, fps, speedKmh: 0, ...options })
  const s = car.scope, config = configs[model]
  Object.assign(s, gearing, {
    shouldRestoreFeLaunchGear, gearRatio: ratio,
    ratioTopSpeedScale: gearing.getRatioTopSpeedScale(ratio),
    ratioGearTopScale: gearing.getRatioGearTopScale(ratio, config),
    ratioAccelerationScale: gearing.getRatioAccelerationScale(ratio, config),
    ratioShiftScale: gearing.getRatioShiftSpeedScale(ratio, config),
    tireShiftScale: 1.0275 * config.maxGear / 5 + 1 - config.maxGear / 5,
    gearState: { current: { mode: initialGear, locked: false, enteredAt: 0, shiftUntil: 0, manualUntil: 0,
      backPulse: 0, downshiftPulse: 0, upshiftPulse: 0, gearLockPulse: 0, headlightsPulse: 0, lastBackTap: -10 } },
    input: { forward: true, back: false, boost: false, drift: false, backPulse: 0, downshiftPulse: 0, upshiftPulse: 0, gearLockPulse: 0, headlightsPulse: 0 },
    lastSpeed: { current: 0 }, brakeLightsRef: { current: false }, fuel: { current: 1 },
    setBrakeLightsOn() {}, setHeadlightsOn() {},
  })
  if (tire) {
    const compound = garage.TIRE_COMPOUNDS[tire], family = garage.surfaceFamily(surface)
    const ground = env.SURFACE_TUNING[family], tuning = config.tuning
    const conditions = garage.WEATHER_MODES[weather]
    const wet = key => garage.getWeatherTireScale(conditions, compound, surface, key)
    Object.assign(s, {
      surface: ground, surfaceId: family, tireCompound: compound, weather: conditions,
      surfaceTraction: family === 'gravel' ? tuning.gravelTraction || 1 : family === 'grass' ? tuning.grassTraction || 1 : 1,
      effectiveSurfaceGrip: tuning.surfaceGripScale[surface] * compound.grip[family] * wet('grip'),
      surfaceSpeed: tuning.surfaceSpeedScale[surface] * compound.speed[family] * wet('speed'),
      surfaceAcceleration: tuning.surfaceAccelerationScale[surface] * compound.acceleration[family] * wet('acceleration'),
      tireShiftScale: garage.getTireShiftScale(compound, config.maxGear),
    })
  }
  s.gear = s.gearState.current
  return { scope: s, step(input = {}) {
    Object.assign(s.input, { forward: input.gas ?? true, back: input.brake ?? false, boost: Boolean(input.boost) })
    s.boosting = s.input.boost && s.input.forward && !s.input.back
    shift(s)
    return { ...car.step({ gas: true, brake: false, ...input }), gear: s.gear.mode }
  } }
}

const object = (start, finish) => new Function(`return (${source.slice(source.indexOf(start) + start.length, source.indexOf(finish)).trim()})`)()
const env = {
  THREE, ...gearing,
  BASE_GEAR_TUNING: object('const BASE_GEAR_TUNING = ', '\n\nconst BASE_AUTO_SHIFT'),
  BASE_AUTO_SHIFT: object('const BASE_AUTO_SHIFT = ', '\n\nconst LOW_RPM_POWER_FLOOR'),
  LOW_RPM_POWER_FLOOR: object('const LOW_RPM_POWER_FLOOR = ', '\n\nconst TIRE_COMPOUNDS'),
  SURFACE_TUNING: new Function(`return (${source.match(/const SURFACE_TUNING = (\{[\s\S]*?\n\})/)[1]})`)(),
}
const shared = source.slice(source.indexOf('const TIRE_COMPOUNDS = '), source.indexOf('const HEADLIGHT_PROFILES = '))
const helpers = source.slice(source.indexOf('const GEAR_RATIO_LIMITS = '), source.indexOf('const AE86_BEGINNER_TUNING = '))
export const garage = new Function(...Object.keys(env), shared + helpers + '; return { estimateStraightLine, getConfiguredTopSpeedKmh, TIRE_COMPOUNDS, WEATHER_MODES, getWeatherTireScale, surfaceFamily, getTireShiftScale }')(...Object.values(env))
export const estimate = (ratio, model = 'ae86') => garage.estimateStraightLine(configs[model], { gearRatio: ratio, tireCompound: 'mediumSoft' }).acceleration
export const speedLimit = (ratio, model = 'ae86') => garage.getConfiguredTopSpeedKmh(configs[model], { gearRatio: ratio, tireCompound: 'mediumSoft' })
