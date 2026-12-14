# LidaGid TTS — offline Windows service installer
# Run install.bat (or this script as Administrator) from the flash drive.
param([switch]$Elevated)
$ErrorActionPreference = 'Stop'

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    if ($Elevated) { throw 'Administrator rights are required.' }
    $argLine = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Elevated"
    Start-Process -FilePath 'powershell.exe' -ArgumentList $argLine -Verb RunAs
    exit 0
}

$src = $PSScriptRoot
$dst = 'C:\LidaGidTTS'
$logs = Join-Path $dst 'logs'
New-Item -ItemType Directory -Force -Path $dst, $logs, (Join-Path $dst 'app'), (Join-Path $dst 'models') | Out-Null
$installLog = Join-Path $logs 'install.log'
"LidaGid TTS installation started $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')" | Set-Content -Path $installLog -Encoding UTF8

function Log([string]$message) {
    $line = "[$(Get-Date -Format 'HH:mm:ss')] $message"
    Write-Host $line
    Add-Content -Path $installLog -Value $line -Encoding UTF8
}

function Run-Pip {
    param([string[]]$PipArgs)
    $old = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $out = & $script:vpy -m pip @PipArgs 2>&1
        $code = $LASTEXITCODE
        $out | ForEach-Object { Add-Content -Path $script:installLog -Value $_ -Encoding UTF8 }
        return $code
    } finally {
        $ErrorActionPreference = $old
    }
}

try {
    $nssm = Join-Path $dst 'nssm.exe'
    $script:nssm = $nssm
    Copy-Item -Path (Join-Path $src 'runtime\nssm.exe') -Destination $nssm -Force

    if (Get-Service -Name 'LidaGidTTS' -ErrorAction SilentlyContinue) {
        Log 'Removing existing LidaGidTTS service...'
        & $nssm stop LidaGidTTS 2>$null | Out-Null
        Start-Sleep -Seconds 2
        & $nssm remove LidaGidTTS confirm 2>$null | Out-Null
        Start-Sleep -Seconds 2
    }

    # Visual C++ runtime (needed by PyTorch/Python on clean Windows)
    $vc = Join-Path $src 'runtime\vc_redist.x64.exe'
    if (Test-Path $vc) {
        Log 'Installing Microsoft Visual C++ 2015-2022 runtime...'
        $p = Start-Process -FilePath $vc -ArgumentList '/install', '/quiet', '/norestart' -Wait -PassThru
        Log "vc_redist exit code: $($p.ExitCode)"
    }

    # Private Python 3.13 installation
    $pyDir = Join-Path $dst 'python'
    $pyExe = Join-Path $pyDir 'python.exe'
    if (-not (Test-Path $pyExe)) {
        Log 'Installing bundled Python 3.13...'
        $pyInst = Join-Path $src 'runtime\python-3.13.7-amd64.exe'
        if (-not (Test-Path $pyInst)) { throw "Missing Python installer: $pyInst" }
        $pyArgs = @(
            '/quiet', 'InstallAllUsers=1', "TargetDir=$pyDir",
            'Include_pip=1', 'Include_test=0', 'Include_launcher=0',
            'Shortcuts=0', 'AssociateFiles=0', 'PrependPath=0', 'CompileAll=0'
        )
        $p = Start-Process -FilePath $pyInst -ArgumentList $pyArgs -Wait -PassThru
        Log "Python installer exit code: $($p.ExitCode)"
        Start-Sleep -Seconds 2
    }
    if (-not (Test-Path $pyExe)) { throw "Python was not installed at $pyExe" }

    # Virtual environment
    $venv = Join-Path $dst 'venv'
    $vpy = Join-Path $venv 'Scripts\python.exe'
    $script:vpy = $vpy
    $script:installLog = $installLog
    if (-not (Test-Path $vpy)) {
        Log 'Creating Python virtual environment...'
        & $pyExe -m venv $venv
        if ($LASTEXITCODE -ne 0) { throw 'Could not create virtual environment' }
    }

    $wheelhouse = Join-Path $src 'wheelhouse'
    if (-not (Test-Path $wheelhouse)) { throw "Wheelhouse not found: $wheelhouse" }

    Log 'Installing PyTorch (CUDA 12.8 wheel, offline)...'
    $code = Run-Pip @('install', '--no-index', '--find-links', $wheelhouse, '--disable-pip-version-check', 'torch==2.9.1+cu128', 'torchaudio==2.9.1+cu128')
    if ($code -ne 0) {
        Log 'Offline CUDA PyTorch install failed; trying any torch wheel in the wheelhouse...'
        $code = Run-Pip @('install', '--no-index', '--find-links', $wheelhouse, '--disable-pip-version-check', 'torch', 'torchaudio')
    }
    if ($code -ne 0) {
        Log 'Offline PyTorch install failed; trying online fallback (requires internet)...'
        $code = Run-Pip @('install', '--disable-pip-version-check', 'torch==2.9.1+cu128', 'torchaudio==2.9.1+cu128', '--index-url', 'https://download.pytorch.org/whl/cu128', '--extra-index-url', 'https://pypi.org/simple')
    }
    if ($code -ne 0) {
        Log 'CUDA PyTorch online install failed; trying default PyPI PyTorch...'
        $code = Run-Pip @('install', '--disable-pip-version-check', 'torch', 'torchaudio')
    }
    if ($code -ne 0) { throw 'PyTorch installation failed; see install.log' }

    Log 'Installing Coqui XTTS-v2 and audio codec (offline)...'
    $code = Run-Pip @('install', '--no-index', '--find-links', $wheelhouse, '--disable-pip-version-check', 'coqui-tts==0.28.0', 'torchcodec==0.9.1', 'six==1.17.0')
    if ($code -ne 0) {
        Log 'Offline Coqui install failed; trying online fallback (requires internet)...'
        $code = Run-Pip @('install', '--disable-pip-version-check', 'coqui-tts==0.28.0', 'torchcodec==0.9.1', 'six==1.17.0')
    }
    if ($code -ne 0) { throw 'Coqui XTTS-v2 dependency installation failed; see install.log' }

    Log 'Copying worker files and reference voices...'
    $rc = Start-Process -FilePath 'robocopy.exe' -ArgumentList @((Join-Path $src 'app'), (Join-Path $dst 'app'), '/MIR', '/NFL', '/NDL', '/NJH', '/NJS', '/NP') -Wait -PassThru
    if ($rc.ExitCode -ge 8) { throw "robocopy app failed: $($rc.ExitCode)" }

    Log 'Copying XTTS-v2 model cache (~2 GB, once)...'
    $rc = Start-Process -FilePath 'robocopy.exe' -ArgumentList @((Join-Path $src 'models'), (Join-Path $dst 'models'), '/MIR', '/NFL', '/NDL', '/NJH', '/NJS', '/NP') -Wait -PassThru
    if ($rc.ExitCode -ge 8) { throw "robocopy models failed: $($rc.ExitCode)" }

    if (Test-Path (Join-Path $src 'ffmpeg')) {
        Log 'Copying bundled FFmpeg DLLs...'
        $rc = Start-Process -FilePath 'robocopy.exe' -ArgumentList @((Join-Path $src 'ffmpeg'), (Join-Path $dst 'ffmpeg'), '/MIR', '/NFL', '/NDL', '/NJH', '/NJS', '/NP') -Wait -PassThru
        if ($rc.ExitCode -ge 8) { throw "robocopy ffmpeg failed: $($rc.ExitCode)" }
    }

    if (Test-Path (Join-Path $src 'texts')) {
        Log 'Copying normalized TTS texts...'
        & robocopy.exe (Join-Path $src 'texts') (Join-Path $dst 'texts') /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
    }
    New-Item -ItemType Directory -Force -Path (Join-Path $dst 'models\tts-home') | Out-Null

    # Windows Firewall rule for LAN access on TCP 8765
    try {
        Remove-NetFirewallRule -DisplayName 'LidaGid TTS 8765' -ErrorAction SilentlyContinue | Out-Null
        New-NetFirewallRule -DisplayName 'LidaGid TTS 8765' -Direction Inbound -Protocol TCP -LocalPort 8765 -Action Allow -Profile Any | Out-Null
        Log 'Firewall rule created: TCP 8765 inbound'
    } catch {
        Log "Firewall warning: $_"
    }

    # Windows service via NSSM
    $worker = Join-Path $dst 'app\worker.py'
    if (-not (Test-Path $worker)) { throw "Worker not found: $worker" }
    Log 'Registering Windows service LidaGidTTS...'
    & $nssm install LidaGidTTS $vpy "-u `"$worker`" --auto-update" | Out-Null
    & $nssm set LidaGidTTS AppDirectory (Join-Path $dst 'app') | Out-Null
    & $nssm set LidaGidTTS DisplayName 'LidaGid TTS (XTTS-v2)' | Out-Null
    & $nssm set LidaGidTTS Description 'Local XTTS-v2 narration worker for LidaGid, auto-updates from GitHub' | Out-Null
    & $nssm set LidaGidTTS Start SERVICE_AUTO_START | Out-Null
    & $nssm set LidaGidTTS AppEnvironmentExtra `
        "HF_HOME=$dst\models\hf" `
        "TTS_HOME=$dst\models\tts-home" `
        "HF_HUB_OFFLINE=1" `
        "TRANSFORMERS_OFFLINE=1" `
        "COQUI_TOS_AGREED=1" `
        "PYTHONIOENCODING=utf-8" `
        "LIDAGID_UPDATE_INTERVAL=300" | Out-Null
    & $nssm set LidaGidTTS AppStdout (Join-Path $logs 'worker.log') | Out-Null
    & $nssm set LidaGidTTS AppStderr (Join-Path $logs 'worker.log') | Out-Null
    & $nssm set LidaGidTTS AppStdoutCreationDisposition 4 | Out-Null
    & $nssm set LidaGidTTS AppStderrCreationDisposition 4 | Out-Null
    & $nssm set LidaGidTTS AppRestartDelay 3000 | Out-Null
    & $nssm set LidaGidTTS AppExit Default Restart | Out-Null
    & $nssm set LidaGidTTS AppThrottle 0 | Out-Null

    Log 'Starting LidaGidTTS service...'
    Start-Service -Name LidaGidTTS
    Log 'Waiting for the model and HTTP server to become ready (up to 6 minutes)...'
    $health = $null
    for ($i = 0; $i -lt 72; $i++) {
        Start-Sleep -Seconds 5
        try {
            $health = Invoke-RestMethod -Uri 'http://127.0.0.1:8765/health' -TimeoutSec 3
            if ($health.status -eq 'ok') { break }
        } catch { }
        $svc = Get-Service -Name LidaGidTTS -ErrorAction SilentlyContinue
        if (-not $svc -or $svc.Status -ne 'Running') { break }
    }

    if ($health -and $health.status -eq 'ok') {
        $ips = @()
        try {
            $ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
                Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
                Select-Object -ExpandProperty IPAddress -Unique
        } catch { }
        $urls = @()
        foreach ($ip in $ips) { $urls += "http://${ip}:8765" }
        $urlFile = Join-Path $dst 'URL.txt'
        $lines = @(
            'LidaGid TTS worker is ready.',
            "Model: $($health.model) on $($health.device)",
            "Local: http://127.0.0.1:8765",
            'LAN URLs:'
        ) + ($urls | ForEach-Object { "  $_" })
        $lines | Set-Content -Path $urlFile -Encoding UTF8
        Log 'Installation complete. Worker health: OK'
        Write-Host ''
        $lines | ForEach-Object { Write-Host $_ -ForegroundColor Green }
        Write-Host ''
        Write-Host 'Send the LAN URL to the laptop (also saved in C:\LidaGidTTS\URL.txt).' -ForegroundColor Cyan
        Read-Host 'Press Enter to close this window' | Out-Null
    } else {
        Log 'Service did not become healthy in time.'
        if (Test-Path (Join-Path $logs 'worker.log')) {
            Write-Host '--- worker.log tail ---'
            Get-Content (Join-Path $logs 'worker.log') -Tail 40
        }
        throw 'Worker health check failed; see C:\LidaGidTTS\logs\worker.log'
    }
} catch {
    Log "ERROR: $($_.Exception.Message)"
    Write-Host "Installation failed: $($_.Exception.Message)" -ForegroundColor Red
    Read-Host 'Press Enter to close this window' | Out-Null
    exit 1
}
