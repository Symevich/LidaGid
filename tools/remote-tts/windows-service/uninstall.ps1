# Removes the LidaGid TTS Windows service (keeps files unless -Purge is passed).
param([switch]$Purge)
$ErrorActionPreference = 'Stop'
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    $argLine = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`"" + $(if ($Purge) { ' -Purge' } else { '' })
    Start-Process -FilePath 'powershell.exe' -ArgumentList $argLine -Verb RunAs
    exit 0
}
$dst = 'C:\LidaGidTTS'
$nssm = Join-Path $dst 'nssm.exe'
if (Get-Service -Name 'LidaGidTTS' -ErrorAction SilentlyContinue) {
    if (Test-Path $nssm) {
        & $nssm stop LidaGidTTS | Out-Null
        Start-Sleep -Seconds 2
        & $nssm remove LidaGidTTS confirm | Out-Null
    } else {
        Stop-Service LidaGidTTS -Force -ErrorAction SilentlyContinue
        & sc.exe delete LidaGidTTS | Out-Null
    }
    Write-Host 'Service LidaGidTTS removed.'
}
try { Remove-NetFirewallRule -DisplayName 'LidaGid TTS 8765' -ErrorAction SilentlyContinue | Out-Null } catch { }
if ($Purge -and (Test-Path $dst)) {
    Remove-Item -Recurse -Force $dst
    Write-Host "Removed $dst"
}
