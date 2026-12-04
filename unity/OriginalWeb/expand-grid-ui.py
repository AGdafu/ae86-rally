from pathlib import Path
p=Path(__file__).parent/'dist'
f=p/'rally.jsx';s=f.read_text(encoding='utf8').replace('const AVAILABLE_TRACKS = [MOUNTAIN]','const AVAILABLE_TRACKS = [TRACK_CONFIGS.monza_stylized, MOUNTAIN, countryside, alpine]').replace('[DRIVE_CONFIGS.delta_loose].map','Object.values(DRIVE_CONFIGS).map').replace('useState(MOUNTAIN.id)','useState(() => AVAILABLE_TRACKS.find(t=>t.id===new URLSearchParams(location.search).get(\'track\'))?.id || MOUNTAIN.id)').replace("return 'delta_loose'","return Object.hasOwn(DRIVE_CONFIGS,requested)?requested:'delta_loose'").replace('    preloadMountain(trackRuntimes.get(selectedTrackId))',"""    if(selectedTrackId===MOUNTAIN.id||selectedTrackId==='monza_stylized')preloadMountain(trackRuntimes.get(selectedTrackId))
    else preloadEnvironmentStage(selectedTrackId)""").replace('<Physics gravity=', '<Physics key={track.id} courseId={track.id} model={driveConfig.model} gravity=').replace('bindUnityVehicle(visualBody.current)','bindUnityVehicle(visualBody.current,driveConfig.model)')
f.write_text(s,encoding='utf8')
f=p/'unity-vehicle.js';s=f.read_text().replace("bindUnityVehicle(root)","bindUnityVehicle(root,model)").replace("root.getObjectByName('RallyNo5')","root.getObjectByName({rally1:'RallyNo5',ae86:'A186',fe:'FormulaOriginal'}[model])").replace('window.firPassVehicle,meshes=[]','window.rallyMeshSets[model],meshes=[]').replace('window.firPassBoundVehicle={parts:', 'window.firPassBoundVehicle={model,parts:').replace("meshes.length!==source.length","meshes.length!==source.length").replace("throw Error('Rally1 mesh count differs from the Unity prefab')","throw Error(model+' mesh count differs from the Unity prefab')");f.write_text(s)
f=p/'unity-physics.jsx';s=f.read_text().replace('Physics({children,paused,timeStep,updatePriority})','Physics({children,paused,timeStep,updatePriority,courseId,model})').replace('  useFrame((_,delta)=>{','''  useLayoutEffect(()=>{
    window.firPassUnity.SendMessage('FirPassPhysics','Select',courseId+'/'+model)
  },[courseId,model])
  useFrame((_,delta)=>{''');f.write_text(s)
f=p/'unity-entry.js';s=f.read_text().replace('正在载入杉岭山路','正在载入赛车');f.write_text(s)
f=p/'index.html';s=f.read_text().replace('杉岭山路 · Rally1 · Unity 试玩','AE86 Rally · Unity 试玩').replace('正在载入杉岭山路','正在载入赛车');f.write_text(s)
