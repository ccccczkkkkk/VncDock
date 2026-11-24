param([switch]$Dev)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot

if (Test-Path -LiteralPath (Join-Path $projectRoot 'work\cargo\bin\cargo.exe')) {
    $env:RUSTUP_HOME = Join-Path $projectRoot 'work\rustup'
    $env:CARGO_HOME = Join-Path $projectRoot 'work\cargo'
    $env:Path = "$env:CARGO_HOME\bin;$env:Path"
}

function Find-ViewerBinary {
    $vendorViewer = Join-Path $projectRoot 'src-tauri\vendor\tigervnc\vncviewer.exe'
    if (Test-Path -LiteralPath $vendorViewer -PathType Leaf) { return $vendorViewer }

    $roots = @($env:ProgramFiles, ${env:ProgramFiles(x86)}) | Where-Object { -not [string]::IsNullOrWhiteSpace($_) } | Select-Object -Unique
    foreach ($root in $roots) {
        $candidate = Join-Path $root 'TigerVNC\vncviewer.exe'
        if (Test-Path -LiteralPath $candidate -PathType Leaf) { return $candidate }
    }

    if (-not [string]::IsNullOrWhiteSpace($env:USERPROFILE)) {
        foreach ($sub in @('Downloads', 'Desktop')) {
            $dir = Join-Path $env:USERPROFILE $sub
            if (Test-Path -LiteralPath $dir -PathType Container) {
                $match = Get-ChildItem -LiteralPath $dir -File -Filter 'vncviewer*.exe' | Select-Object -First 1
                if ($match) { return $match.FullName }
            }
        }
    }
    return $null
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
        # Embed standalone TigerVNC vncviewer.exe directly inside DeskLink.exe via build.rs
        $embedViewer = Find-ViewerBinary
        if ($embedViewer) {
            $env:DESKLINK_EMBED_VIEWER = $embedViewer
            Write-Host "Embedding TigerVNC Viewer into single-file DeskLink.exe: $embedViewer"
        } else {
            Remove-Item Env:DESKLINK_EMBED_VIEWER -ErrorAction SilentlyContinue
            Write-Host "Note: vncviewer.exe not found locally; DeskLink.exe will be built without an embedded viewer."
        }

        npm.cmd run tauri build -- --no-bundle
        if ($LASTEXITCODE -ne 0) { throw 'Build failed' }

        $tauriConf = Get-Content -LiteralPath (Join-Path $projectRoot 'src-tauri\tauri.conf.json') -Raw | ConvertFrom-Json
        $version = $tauriConf.version
        $outDir = Join-Path $projectRoot "outputs\v$version"
        New-Item -ItemType Directory -Force -Path $outDir | Out-Null

        $builtExe = Join-Path $projectRoot 'src-tauri\target\release\desklink.exe'
        $destExe = Join-Path $outDir 'DeskLink.exe'
        Copy-Item -LiteralPath $builtExe -Destination $destExe -Force

        $exeHash = (Get-FileHash -LiteralPath $destExe -Algorithm SHA256).Hash
        Set-Content -LiteralPath (Join-Path $outDir 'SHA256SUMS.txt') -Value "$exeHash  DeskLink.exe" -Encoding ASCII

        Write-Host "Release artifact archived to: $destExe"
    }
} finally {
    Remove-Item Env:DESKLINK_EMBED_VIEWER -ErrorAction SilentlyContinue
    if ($adapterProcess -and -not $adapterProcess.HasExited) { Stop-Process -Id $adapterProcess.Id }
}
