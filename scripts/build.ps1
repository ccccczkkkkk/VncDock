param([switch]$Dev)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
if (Test-Path -LiteralPath (Join-Path $projectRoot 'work\cargo\bin\cargo.exe')) {
    $env:RUSTUP_HOME = Join-Path $projectRoot 'work\rustup'
    $env:CARGO_HOME = Join-Path $projectRoot 'work\cargo'
    $env:Path = "$env:CARGO_HOME\bin;$env:Path"
}
$adapterProcess = $null
try {
    if (Test-Path -LiteralPath (Join-Path $projectRoot 'work\cargo\config.toml')) {
        try { Invoke-WebRequest -Uri 'http://127.0.0.1:18472/index/config.json' -TimeoutSec 2 | Out-Null }
        catch {
            $adapterScript = Join-Path $projectRoot 'work\registry-proxy.cjs'
            $adapterProcess = Start-Process -FilePath 'node.exe' -ArgumentList @(('"' + $adapterScript + '"')) -WindowStyle Hidden -PassThru
            Start-Sleep -Milliseconds 1000
        }
    }
    if ($Dev) {
        npm.cmd run tauri dev
        if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
    } else {
        npm.cmd run tauri build -- --no-bundle
        if ($LASTEXITCODE -ne 0) { throw 'Build failed' }

        $tauriConf = Get-Content -LiteralPath (Join-Path $projectRoot 'src-tauri\tauri.conf.json') -Raw | ConvertFrom-Json
        $version = $tauriConf.version
        $outDir = Join-Path $projectRoot "outputs\v$version"
        New-Item -ItemType Directory -Force -Path $outDir | Out-Null

        $builtExe = Join-Path $projectRoot 'src-tauri\target\release\desklink.exe'
        $destExe = Join-Path $outDir 'DeskLink.exe'
        Copy-Item -LiteralPath $builtExe -Destination $destExe -Force

        $hash = (Get-FileHash -LiteralPath $destExe -Algorithm SHA256).Hash
        Set-Content -LiteralPath (Join-Path $outDir 'SHA256SUMS.txt') -Value "$hash  DeskLink.exe" -Encoding ASCII
        Write-Host "Release artifact archived to: $outDir"
    }
} finally {
    if ($adapterProcess -and -not $adapterProcess.HasExited) { Stop-Process -Id $adapterProcess.Id }
}
