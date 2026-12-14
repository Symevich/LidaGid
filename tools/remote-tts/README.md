# LidaGid remote TTS worker (XTTS-v2)

This folder is copied to / cloned on the powerful PC. It runs a local HTTP TTS
server using Coqui **XTTS-v2** (multilingual: Russian + English) with voice
cloning from two short reference recordings (`voices/ru_ref.wav`,
`voices/en_ref.wav`). Nothing is sent to any cloud service — only the one-time
model download comes from Hugging Face.

## Requirements

- Windows 10/11 with an NVIDIA GPU (recommended; RTX / GTX with current driver).
  CPU also works but is much slower.
- Python 3.10–3.13 installed and available as `py -3.13` / `python`.
- Internet access on the strong PC for the first setup + model download.
- The two PCs on the same local network.

## One-time setup

Open PowerShell in this folder (`tools\remote-tts`) and run:

```powershell
powershell -ExecutionPolicy Bypass -File .\setup_worker.ps1
```

The script creates `.venv`, installs PyTorch (CUDA if `nvidia-smi` finds an
NVIDIA GPU), `coqui-tts`, `torchcodec` and `six`. The download is large
(PyTorch CUDA ≈ 2–3 GB + model ≈ 1.9 GB on first start).

## Start the worker

```powershell
powershell -ExecutionPolicy Bypass -File .\start_worker.ps1
```

Wait until the console prints:

```
READY — XTTS-v2 worker is listening. Send this URL to the laptop:
   http://192.168.x.x:8765
```

If Windows Defender Firewall asks, allow Python on **private networks**. If
there was no prompt and the laptop cannot connect, run once in an elevated
PowerShell:

```powershell
New-NetFirewallRule -DisplayName "LidaGid TTS 8765" -Direction Inbound -Protocol TCP -LocalPort 8765 -Action Allow -Profile Private
```

Send the printed `http://...:8765` URL to the assistant — the laptop will run
`tools/tts-remote.py --server <URL>`, send the rewritten texts and collect the
finished audio.

For a clean Windows PC without Python/Git, use the offline flash package built
from `windows-service/` (bundled Python, wheels, model, NSSM service and
background auto-update). Run `install.bat` from the flash drive; the service is
named `LidaGidTTS`, starts automatically with Windows and checks GitHub
(`tools/remote-tts/version.txt`) every 5 minutes.

API (for reference):
- `GET /health` → JSON with status, model, device, sample rate, languages.
- `POST /synthesize` with JSON `{"text": "...", "language": "ru"|"en"}` → WAV.
- `--auto-update` → background updater (enabled by the Windows service).
