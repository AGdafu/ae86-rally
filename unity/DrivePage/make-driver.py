from pathlib import Path
import sys,re
p=Path(__file__).parent
repo=Path(sys.argv[1]).resolve()
s=(repo/'dist/rally.jsx').read_text(encoding='utf-8')
def block(a,b):
    x=s.index(a);return s[x:s.index(b,x)]
modules=['three','./mountain-stage.js','./gearing.js','./road-braking.js','./wheel-braking.js','./brake-cornering.js','./drive-axle.js','./fe-steering.js','./fe-launch.js','./fe-brake-guidance.js','./track-distance.js']
imports='\n'.join(l for l in s.splitlines() if l.startswith('import ') and any(l.endswith("'"+m+"'") for m in modules))
defs=block('const RESOURCE_SYSTEM_ENABLED','// Keep the original circuit')+block('const createTrackRuntime','const distanceToSegmentSquared')+block('const BASE_GEAR_TUNING','const STAGE_ATMOSPHERE')+block('const HEADLIGHT_PROFILES','const getConfiguredTopSpeedKmh')+block('const AE86_BEGINNER_TUNING','const RENDER_HEIGHT_OPTIONS')
refs=block('  const gearState = useRef','  const lapState = useRef')
refs='\n'.join(l.replace('useRef(', 'ref(') for l in refs.splitlines() if '= useRef(' in l and not any(word in l for word in ['Lights','anomaly']))
pre=block('    const tuning = driveConfig.tuning\n    const gearRatio','    quaternion.set(rot.x')
pre=pre.replace('isInsidePitServiceZone(pos.x, pos.z, track)','false').replace('getSurfaceAt(pos.x, pos.z, track)','track.stageSurfaceAt(x,z)')
drive=block('      const gear = gearState.current\n      const currentForward','      rigid.setLinvel(')
drive=drive[:drive.index('      const isBraking')] + drive[drive.index('      const fuelAvailable'):]
drive=drive.replace('      if (headlightsPressed) setHeadlightsOn((value) => !value)','')
skeleton=(p/'driver-template.txt').read_text(encoding='utf-8')
out=skeleton.replace('/*IMPORTS*/',imports).replace('/*DEFINITIONS*/',defs).replace('/*STATE*/',refs).replace('/*ENV*/',pre).replace('/*DRIVE*/',drive)
(repo/'dist/unity-rally1-handling.tmp.js').write_text(out,encoding='utf-8')
