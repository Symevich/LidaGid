LidaGid TTS — XTTS-v2 worker for Windows (offline flash package)
================================================================

This flash drive contains everything needed to turn a clean Windows PC into a
local XTTS-v2 narration worker with a Windows service that starts automatically
at boot and pulls updates from GitHub in the background.

INSTALL (once, on the strong PC)
--------------------------------
1. Insert the flash drive into the strong PC (Windows 10/11 x64).
2. Open the folder LidaGidTTS on the flash drive and double-click:

       install.bat

   (it asks for Administrator permission — click Yes).
3. Wait 10–25 minutes: the script installs the bundled Python 3.13, Visual C++
   runtime, PyTorch CUDA wheels from the flash drive, the bundled XTTS-v2 model
   and registers the Windows service "LidaGidTTS". No internet is needed for
   installation.
4. At the end the window prints the LAN URL(s), for example:

       http://192.168.1.50:8765

   It is also saved in C:\LidaGidTTS\URL.txt.
5. Send that URL to the assistant / use it from the laptop.

AFTER INSTALLATION
------------------
- The service starts automatically with Windows (service name: LidaGidTTS).
- The worker listens on TCP port 8765 (firewall rule is added by the installer).
- Logs: C:\LidaGidTTS\logs\worker.log
- Auto-update: every 5 minutes the worker checks GitHub (Symevich/LidaGid,
  tools/remote-tts) and pulls changes in the background; updated worker code is
  restarted automatically by the service manager (NSSM).
- Manual control:
      sc query LidaGidTTS
      sc stop LidaGidTTS
      sc start LidaGidTTS
- Uninstall: run uninstall.ps1 as Administrator from this folder
  (or C:\LidaGidTTS\texts if copied), optionally with -Purge.

TROUBLESHOOTING
---------------
- If the laptop cannot connect, check that the PC and laptop are on the same
  LAN and that the network profile is Private/Domain (the installer opens port
  8765 for all profiles, but a third-party firewall may still block it).
- Check health locally: http://127.0.0.1:8765/health
- Check logs: C:\LidaGidTTS\logs\worker.log and install.log
- If the PC has no NVIDIA GPU, the bundled CUDA PyTorch still runs on CPU, but
  XTTS-v2 synthesis will be much slower.
