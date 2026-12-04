$ErrorActionPreference = 'Stop'
$project = $PSScriptRoot
$edition = ((Get-Content "$project/ProjectSettings/ProjectVersion.txt" -TotalCount 1) -split ' ')[1]
$editor = "D:/Unity/Editors/$edition/Editor/Unity.exe"
$env:TEMP = 'D:/Unity/InstallerTemp'
$env:TMP = $env:TEMP
$env:UPM_CACHE_ROOT = 'D:/Unity/PackageCache'
$log = Join-Path $project 'Measurements/firpass-preview-build.log'
$job = Start-Process $editor -ArgumentList @('-batchmode','-nographics','-quit','-buildTarget','WebGL','-projectPath',('"' + $project + '"'),'-executeMethod','BuildFirPassHost.Build','-logFile',('"' + $log + '"')) -WindowStyle Hidden -Wait -PassThru
if ($job.ExitCode) { throw "Unity build failed. See $log" }
Push-Location "$project/OriginalWeb"
try {
    & node node_modules/vite/bin/vite.js build
    if ($LASTEXITCODE) { throw 'Web UI build failed' }
} finally { Pop-Location }
$destination = "$project/WebGridTest/Physics/Build"
[IO.Directory]::CreateDirectory($destination) | Out-Null
Copy-Item "$project/WebFirPassPhysics/Build/*" -Destination $destination -Force
