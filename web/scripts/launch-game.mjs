import { existsSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { preview } from 'vite'

// Windows assigns a new adapter LUID at boot. Query the NVIDIA driver each launch.
const queryAdapter = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System.Runtime.InteropServices;
public static class NvidiaAdapter {
    [DllImport("nvcuda.dll")] public static extern int cuInit(uint flags);
    [DllImport("nvcuda.dll")] public static extern int cuDeviceGet(out int device, int ordinal);
    [DllImport("nvcuda.dll")] public static extern int cuDeviceGetLuid(out long luid, out uint mask, int device);
}
'@
[int]$device = 0
[long]$luid = 0
[uint32]$mask = 0
if ([NvidiaAdapter]::cuInit(0) -eq 0 -and [NvidiaAdapter]::cuDeviceGet([ref]$device, 0) -eq 0 -and [NvidiaAdapter]::cuDeviceGetLuid([ref]$luid, [ref]$mask, $device) -eq 0) {
  $bytes = [BitConverter]::GetBytes($luid)
  '{0},{1}' -f [BitConverter]::ToInt32($bytes, 4), [BitConverter]::ToUInt32($bytes, 0)
}`

export function openRaceWindow(url, profile = join(process.env.LOCALAPPDATA, 'AE86-Rally', 'RaceBrowser'), extraFlags = []) {
  const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean)
  const browser = ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe']
    .flatMap(path => roots.map(root => join(root, path))).find(existsSync)
  if (!browser) return false
  const query = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', queryAdapter], {
    encoding: 'utf8', windowsHide: true, timeout: 12000,
  })
  const luid = query.stdout?.trim() || ''
  const flags = ['--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--use-angle=d3d11', '--force-high-performance-gpu']
  if (/^-?\d+,\d+$/.test(luid)) {
    flags.push('--use-adapter-luid=' + luid, '--start-fullscreen')
    const raceURL = new URL(url)
    raceURL.searchParams.set('graphicsPreset', 'fixed1080')
    url = raceURL.href
    console.log('已请求 NVIDIA 独显，实际显卡见游戏右上角。')
  } else console.log('未读到 NVIDIA 适配器，已请求浏览器使用高性能显卡。')
  const child = spawn(browser, [...flags, ...extraFlags, '--app=' + url], { detached: true, stdio: 'ignore' })
  child.unref()
  return true
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await preview({ preview: { host: '127.0.0.1', port: 4197, open: false } })
  const url = 'http://127.0.0.1:' + server.httpServer.address().port + '/?track=countryside&car=ae86'
  console.log('游戏地址 ' + url)
  if (!openRaceWindow(url)) {
    console.log('未找到 Chrome 或 Edge，使用默认浏览器。')
    spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { stdio: 'ignore', windowsHide: true }).unref()
  }
}
