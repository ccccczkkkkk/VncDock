param([switch]$Dev)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot

if (Test-Path -LiteralPath (Join-Path $projectRoot 'work\cargo\bin\cargo.exe')) {
    $env:RUSTUP_HOME = Join-Path $projectRoot 'work\rustup'
    $env:CARGO_HOME = Join-Path $projectRoot 'work\cargo'
    $env:Path = "$env:CARGO_HOME\bin;$env:Path"
}

function Copy-FirstExisting {
    param(
        [string[]]$CandidatePaths,
        [string]$DestinationDir
    )
    foreach ($candidate in $CandidatePaths) {
        if ([string]::IsNullOrWhiteSpace($candidate)) { continue }
        if (Test-Path -LiteralPath $candidate -PathType Leaf) {
            New-Item -ItemType Directory -Force -Path $DestinationDir | Out-Null
            $destFile = Join-Path $DestinationDir (Split-Path -Leaf $candidate)
            Copy-Item -LiteralPath $candidate -Destination $destFile -Force
            return $destFile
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
        npm.cmd run tauri build -- --no-bundle
        if ($LASTEXITCODE -ne 0) { throw 'Build failed' }

        $tauriConf = Get-Content -LiteralPath (Join-Path $projectRoot 'src-tauri\tauri.conf.json') -Raw | ConvertFrom-Json
        $version = $tauriConf.version
        $outDir = Join-Path $projectRoot "outputs\v$version"
        New-Item -ItemType Directory -Force -Path $outDir | Out-Null

        $builtExe = Join-Path $projectRoot 'src-tauri\target\release\desklink.exe'
        $destExe = Join-Path $outDir 'DeskLink.exe'
        Copy-Item -LiteralPath $builtExe -Destination $destExe -Force

        # Portable TigerVNC bundling:
        # 1. Prefer binaries (and any required DLLs) placed in src-tauri\vendor\tigervnc\
        # 2. Fall back to common local TigerVNC / TightVNC install paths for viewer/server
        $vendorSrc = Join-Path $projectRoot 'src-tauri\vendor\tigervnc'
        $vendorDest = Join-Path $outDir 'vendor\tigervnc'

        if (Test-Path -LiteralPath $vendorSrc -PathType Container) {
            $vendorFiles = Get-ChildItem -LiteralPath $vendorSrc -File | Where-Object { $_.Name -ne '.gitkeep' }
            if ($vendorFiles.Count -gt 0) {
                New-Item -ItemType Directory -Force -Path $vendorDest | Out-Null
                foreach ($file in $vendorFiles) {
                    Copy-Item -LiteralPath $file.FullName -Destination (Join-Path $vendorDest $file.Name) -Force
                }
            }
        }

        $programFilesRoots = @($env:ProgramFiles, ${env:ProgramFiles(x86)}) | Where-Object { -not [string]::IsNullOrWhiteSpace($_) } | Select-Object -Unique

        if (-not (Test-Path -LiteralPath (Join-Path $vendorDest 'vncviewer.exe') -PathType Leaf)) {
            $viewerCandidates = $programFilesRoots | ForEach-Object { Join-Path $_ 'TigerVNC\vncviewer.exe' }
            Copy-FirstExisting -CandidatePaths $viewerCandidates -DestinationDir $vendorDest | Out-Null
        }

        if (-not (Test-Path -LiteralPath (Join-Path $vendorDest 'winvnc4.exe') -PathType Leaf)) {
            $tigerServerCandidates = $programFilesRoots | ForEach-Object { Join-Path $_ 'TigerVNC\winvnc4.exe' }
            Copy-FirstExisting -CandidatePaths $tigerServerCandidates -DestinationDir $vendorDest | Out-Null
        }

        if (-not (Test-Path -LiteralPath (Join-Path $vendorDest 'tvnserver.exe') -PathType Leaf)) {
            $tightServerCandidates = $programFilesRoots | ForEach-Object { Join-Path $_ 'TightVNC\tvnserver.exe' }
            Copy-FirstExisting -CandidatePaths $tightServerCandidates -DestinationDir $vendorDest | Out-Null
        }

        # Generate SHA256SUMS.txt for DeskLink.exe and any bundled TigerVNC binaries
        $checksumLines = [System.Collections.Generic.List[string]]::new()
        $exeHash = (Get-FileHash -LiteralPath $destExe -Algorithm SHA256).Hash
        $checksumLines.Add("$exeHash  DeskLink.exe")

        $bundledFiles = @()
        if (Test-Path -LiteralPath $vendorDest -PathType Container) {
            $bundledFiles = Get-ChildItem -LiteralPath $vendorDest -File -Recurse | Sort-Object FullName
            foreach ($file in $bundledFiles) {
                $relPath = $file.FullName.Substring($outDir.Length).TrimStart('\', '/').Replace('\', '/')
                $fileHash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash
                $checksumLines.Add("$fileHash  $relPath")
            }
        }

        Set-Content -LiteralPath (Join-Path $outDir 'SHA256SUMS.txt') -Value $checksumLines -Encoding ASCII

        Write-Host "Release artifact archived to: $outDir"
        if ($bundledFiles.Count -gt 0) {
            $names = ($bundledFiles | ForEach-Object { $_.Name }) -join ', '
            Write-Host "Bundled portable TigerVNC files ($($bundledFiles.Count)): $names"
        } else {
            Write-Host "Note: No local TigerVNC binaries found to bundle (place binaries in src-tauri\vendor\tigervnc\ for portable packaging)."
        }
    }
} finally {
    if ($adapterProcess -and -not $adapterProcess.HasExited) { Stop-Process -Id $adapterProcess.Id }
}
