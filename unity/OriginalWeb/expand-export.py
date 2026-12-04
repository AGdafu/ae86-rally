from pathlib import Path
p=Path(__file__).parent
f=p/'dist/model-export.jsx';s=f.read_text(encoding='utf8').replace('function ExportCar(){',"""import {ImportedAE86} from './imported-ae86.jsx'
import {FERaceModel} from './fe-model.jsx'
const models={ae86:ImportedAE86,fe:FERaceModel,rally1:ClosedWheelModel}
const Model=models[new URLSearchParams(location.search).get('model')]||ClosedWheelModel
function ExportCar(){""").replace('<ClosedWheelModel/>','<Model/>').replace("const attr=name=>Array.from(g.getAttribute(name)?.array||[])","""const attr=name=>{
      const a=g.getAttribute(name);if(!a)return []
      const result=[]
      for(let i=0;i<a.count;i++){result.push(a.getX(i),a.getY(i));if(a.itemSize>=3)result.push(a.getZ(i))}
      return result
    }""");f.write_text(s,encoding='utf8')
f=p/'dist/fe-model.jsx';s=f.read_text(encoding='utf8').replace('return <group scale={[1.02,.98,1.04]}>','return <group name="FormulaOriginal" scale={[1.02,.98,1.04]}>');f.write_text(s,encoding='utf8')
f=p.parent/'Assets/Editor/ImportRally1Original.cs';s=f.read_text().replace('const string Folder=', 'static string Folder=').replace('public static void Build(){','''public static void Build(){Import("Rally1");}
    public static void ImportNewModels(){Import("AE86");Import("FE");}
    static void Import(string vehicle){
        Folder="Assets/"+vehicle+"Original/";''').replace('"NativeSource/Rally1.json"','"NativeSource/"+vehicle+".json"').replace('Folder+"Rally1.prefab"','Folder+vehicle+".prefab"');f.write_text(s)
