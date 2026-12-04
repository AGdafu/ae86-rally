import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { configs, createRunner } from './brake-runtime-harness.mjs'

const hash = value => createHash('sha256').update(value).digest('hex')
// Sealed before v186: the user explicitly asked to leave steering/brakes alone.
test('legacy surfaces and all original vehicle, brake, input and steering settings match v185', () => {
  const legacy = structuredClone(Object.fromEntries(['ae86', 'delta_loose', 'fe_redline'].map(id => [id, configs[id]])))
  for (const { tuning } of Object.values(legacy)) {
    // Ice is a new surface. Preserve the original checksum for every pre-existing entry.
    for (const key of ['surfaceSpeedScale','surfaceAccelerationScale','surfaceGripScale']) delete tuning[key].ice
  }
  assert.equal(hash(JSON.stringify(legacy)), '0e9194ff2908c33148dbf66e94f4195858bfb687c099b6717660d7d6c658deca')
  const files = {
    'road-braking': '0c2718e320d0162d70b1fd2c02d43c40a4f0f42eefff36947ce6f4183a7a3172',
    'wheel-braking': 'c30d0fafdf64a17a0686db211b47d78480f5019e0bf371ed56f1355824db6eb8',
    'brake-cornering': '0e8fc72d74ecc42b804310c59ca0c9422843bb27c09485b9eb02bbaf67ab72d1',
    'fe-brake-guidance': 'd77eecd235f38f710990ee1c861ecdfc0db464c2e40e6b7f210ab425500d64b7',
    'fe-steering': '08fa2450ec0dd5562ec084d97672eec45948fdd2c9d9396de855a2a09973bc21',
    'fe-launch': '4065c21ff13cb6e5fe0d42bf3be1110aeddd2c6a7395a6ac2142fe61d605fad2',
    'drive-input': 'f3453a9631f42fb8f20c807d19115bab1a8e2094ad056b5f6f76b2e5f71cb1ce',
  }
  for (const [file, digest] of Object.entries(files)) assert.equal(hash(readFileSync(new URL(`../dist/${file}.js`, import.meta.url))), digest, file)
})

test('Rally and FE retain the exact v185 coast-turn and foot-brake traces at low/medium/high speeds', () => {
  // speed, yaw, lateral velocity, front/rear hydraulic pressure after .4 s.
  const reference = [
    [38.5484578452479,.6368225560252638,.9560369642351042,1,1],
    [14.089242520914013,.4786106546099933,.32739601174739025,.6802460591257692,.6148698312285147],
    [114.19062070765928,.42058615959923207,1.9048970477986313,1,1],
    [92.24374162348082,.4334015445294438,1.6696044270467507,1,.5085491891372407],
    [177.4966832347593,.30417474933689825,2.3250751303367267,1,1],
    [169.76700572483801,.2815283515871657,2.1760221712300343,1,.4656249999999996],
    [38.37212794711362,.4829652518719712,.000043519893606773425,1,1],
    [16.346891619484992,.34640361831248706,-.0025529369734279264,1,1],
    [112.30168680115473,.625153555637724,.00616564252823312,1,1],
    [85.0361665312706,.7755697062383572,.023667222311723697,1,.751894295182278],
    [184.22012347643806,.4653398081825327,.002478790040250238,1,1],
    [159.79154026614472,.8927914879768548,.03172627380402213,1,1],
  ]
  let index = 0
  for (const model of ['delta_loose', 'fe_redline']) for (const speedKmh of [40,120,200]) for (const brake of [false,true]) {
    const car = createRunner({model,speedKmh,force:1.4,abs:.75,bias:.6})
    let result
    for (let i=0;i<24;i++) result = car.step({brake,gas:false,steering:.4})
    assert.deepEqual([result.speedKmh,result.yaw,result.lateralSpeed,result.brakes.front.pressure,result.brakes.rear.pressure], reference[index++], `${model}/${speedKmh}/brake:${brake}`)
  }
})
