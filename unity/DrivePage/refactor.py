from pathlib import Path
p=Path(__file__).resolve().parents[1]/'Assets'
f=p/'MountainPhysicsComparison.cs'; s=f.read_text()
a=s.index('            int count=r.ReadInt32();'); b=s.index('            var frames=',a)
c=s.index('            var vehicle=',b); d=s.index('            Physics.SyncTransforms();',c)
i=s.index('    public static Result Run()')
s=s[:i]+'    public static int LoadCourse(GameObject root,BinaryReader r) {\n'+s[a:b]+'        return count;\n    }\n    public static Rigidbody CreateVehicle(GameObject root) {\n'+s[c:d]+'        return body;\n    }\n'+s[i:a]+'            int count=LoadCourse(root,r);\n'+s[b:c]+'            var body=CreateVehicle(root);\n'+s[d:]
f.write_text(s)
f=p/'MountainReplay.cs';s=f.read_text();a=s.index('        var mat=');b=s.index('        chase=',a);i=s.index('    void Start()');f.write_text(s[:i]+'    public static Transform LoadArt(){\n        Transform car=null;\n'+s[a:b]+'        return car;\n    }\n'+s[i:a]+'        car=LoadArt();\n'+s[b:])
f=p/'Editor/BuildMountainWeb.cs';s=f.read_text().replace('BuildMountainWeb','BuildMountainDrive').replace('Rally1Replay','Rally1Drive').replace('MountainReplay','MountainDrive').replace('FirPass.unity','FirPassDrive.unity').replace('WebReplay','WebDrive');(f.parent/'BuildMountainDrive.cs').write_text(s)