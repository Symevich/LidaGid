# Start the XTTS-v2 worker on the powerful PC.
# On the first run it downloads the XTTS-v2 model (about 1.9 GB) into the user cache.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$vpy = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (-not (Test-Path $vpy)) {
    Write-Host "The worker environment is missing. Run .\setup_worker.ps1 first." -ForegroundColor Red
    exit 1
}
$env:COQUI_TOS_AGREED = '1'
if (-not $env:TTS_HOME) { $env:TTS_HOME = Join-Path $PSScriptRoot '.tts-cache' }
Write-Host "Starting XTTS-v2 worker (first launch may download the model)..."
& $vpy -u (Join-Path $PSScriptRoot 'worker.py') @args
