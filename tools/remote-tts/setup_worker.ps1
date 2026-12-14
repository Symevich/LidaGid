# Run this once on the powerful PC (PowerShell).
# It creates a local virtual environment next to this script and installs
# PyTorch (CUDA build when an NVIDIA GPU is detected), Coqui XTTS-v2 and its audio codec.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

function Find-Python {
    $candidates = @(
        @('py', '-3.13'),
        @('py', '-3.12'),
        @('py', '-3.11'),
        @('py', '-3.10'),
        @('python', '')
    )
    foreach ($c in $candidates) {
        try {
            $exe = $c[0]
            $args = @()
            if ($c[1]) { $args += $c[1] }
            $args += @('-c', 'import sys; print(sys.version_info[0]*100+sys.version_info[1])')
            $ver = & $exe @args 2>$null
            if ($LASTEXITCODE -eq 0 -and [int]$ver -ge 310) {
                return @($exe) + ($(if ($c[1]) { @($c[1]) } else { @() }))
            }
        } catch {}
    }
    return $null
}

$py = Find-Python
if (-not $py) {
    Write-Host "Python 3.10-3.13 was not found. Install Python from https://www.python.org/downloads/ (tick 'Add python.exe to PATH') and rerun this script." -ForegroundColor Red
    exit 1
}

$venv = Join-Path $PSScriptRoot '.venv'
if (-not (Test-Path $venv)) {
    Write-Host "Creating virtual environment..."
    $exe = $py[0]
    $pyArgs = @()
    if ($py.Count -gt 1) { $pyArgs = $py[1..($py.Count - 1)] }
    & $exe @pyArgs -m venv $venv
}
$vpy = Join-Path $venv 'Scripts\python.exe'
& $vpy -m pip install --upgrade pip

$installed = $false
if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
    Write-Host "NVIDIA GPU detected; trying CUDA builds of PyTorch..."
    foreach ($index in @(
        'https://download.pytorch.org/whl/cu128',
        'https://download.pytorch.org/whl/cu126',
        'https://download.pytorch.org/whl/cu124'
    )) {
        Write-Host "Trying $index ..."
        & $vpy -m pip install torch torchaudio --index-url $index
        if ($LASTEXITCODE -eq 0) { $installed = $true; break }
    }
}
if (-not $installed) {
    Write-Host "Installing PyTorch (CPU build; CUDA was not available)..."
    & $vpy -m pip install torch torchaudio
    if ($LASTEXITCODE -ne 0) { throw 'PyTorch installation failed' }
}

& $vpy -m pip install coqui-tts torchcodec six
if ($LASTEXITCODE -ne 0) { throw 'coqui-tts installation failed' }

$gpu = & $vpy -c "import torch; print('CUDA: ' + str(torch.cuda.is_available()))"
Write-Host $gpu
Write-Host ""
Write-Host "Setup complete. Now run:  .\start_worker.ps1" -ForegroundColor Green
