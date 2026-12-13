<p align="center"><img src="assets/originais/CFRecRouter_icone_alta_resolucao.png" width="140" alt="CFRecRouter"></p>

<h1 align="center">CFRecRouter</h1>
<p align="center"><b>ASIO Recorder · MIDI-SysEx Player · MIDI Router</b><br>by <b>Synth Patch Vault</b> · Windows</p>

<p align="center"><img src="docs/tela.jpg" alt="CFRecRouter panel" width="100%"></p>

**CFRecRouter** brings together, on a single screen styled like rack-mounted gear, the tools to record samples from synthesizers and talk to them over MIDI. It is made for people who sample keyboards and sound modules (for sample banks, MPC, etc.) through an ASIO audio interface such as the Audient iD14.

## What it does

### ASIO Recorder
- Records straight from the audio interface's **ASIO** driver, as **WAV 44.1 kHz / 24-bit stereo**.
- Saves automatically to **Music\Amostras** when you press STOP, with date and time in the file name.
- Writes to disk while recording: if the power goes out, you lose at most about 2 seconds.
- **LED meters** with peak hold and CLIP indicator, plus a status line that tells you in words whether the signal is missing, low, OK or clipping.
- **Input map**: shows at a glance which inputs have signal (analog, ADAT 1–8 and Loopback on the iD14) and switches pairs with one click.
- On stop: lookahead **limiter** (no distortion), **normalization** to 0 / −0.3 / −1 dBFS, and a **source clip detector** that warns when the audio was already clipped on the way in.
- **Review**: waveform player for the last recording (click to jump), list of recent takes, and a button that opens the folder with the last take selected.

### MIDI Player
- Plays **.mid** files (formats 0 and 1, .rmi) to the devices patched with a cable.
- Tempo from 25% to 200% on a fader, loop, and correct program, controller and pitch-bend chase when seeking.
- Can send the file's own SysEx and wait for each device to finish receiving it (needed for firmware updates distributed as .mid).

### SysEx Sender
- Sends **.syx** files (or just the SysEx in a .mid) with a progress bar, time estimate and manufacturer detection.
- **Per-device speed profiles** so vintage synths receive data safely: Roland D-50 / D-550, Roland JV / XP, Waldorf microQ, Kawai K3 / K3M, Yamaha AN1x, Alesis Ion and generic.

### MIDI Router
- **Patchbay** with DIN sockets: drag a cable from a source (controller keyboard, Player, SysEx Sender) to one or more devices.
- Per cable: output channel, transpose, and blocking of Clock, SysEx, Aftertouch, Program Change or Pitch Bend.
- **PANIC** button (All Notes Off on every output) and a monitor of the last MIDI message.

## Download and use

1. Download **CFRecRouter_Portatil.zip** from [Releases](../../releases/latest) (Windows 10/11, 64-bit only).
2. Unzip it and double-click **CFRecRouter.exe**. Nothing to install, not even Python.
3. It opens in its own **Google Chrome** or **Microsoft Edge** window (required for Web MIDI). Closing that window quits the program.

The `.exe` is not digitally signed: the first time, Windows may warn about an "unknown publisher". Click **More info → Run anyway**. Keep the `app` and `runtime` folders next to the `.exe`.

| Shortcut | Action |
|---|---|
| **Space** | record / stop |
| **P** | play / pause the MIDI Player |
| **L** | listen to the last recording |
| Knobs | drag up/down, mouse wheel, or click on either side |

Having trouble? Run `Diagnostico (abre com console).bat` from the program folder to see its messages. The error log is at `%LOCALAPPDATA%\CFRecRouter\cfrecrouter.log`.

The interface is currently in Portuguese.

## Requirements
- Windows 10 or 11, 64-bit.
- Audio interface with an **ASIO** driver (developed and tuned for the Audient iD14 MkII).
- Google Chrome or Microsoft Edge.
- For MIDI: devices connected through a USB MIDI interface or a USB controller keyboard.

## For developers

| Folder | Contents |
|---|---|
| `src/` | Python engine (`cfrecrouter.py`) and interface (`cfrecrouter.html`, generated) |
| `tools/` | interface sources and the `build.py` generator |
| `launcher/` | C source of `CFRecRouter.exe` |
| `build/` | portable-folder build (Linux) and single-file `.exe` build with PyInstaller (Windows) |
| `docs/` | [design decisions and lessons learned](docs/DECISOES.md) (Portuguese), approved visual proposal and screenshots |
| `assets/` | original logo, high-resolution icon and `.ico` |
| `versions/` | earlier versions |

Run from source: `python src/cfrecrouter.py` (requires `pip install sounddevice soundfile numpy`). Without an audio interface: `python src/cfrecrouter.py --demo`.

Version history: [CHANGELOG.md](CHANGELOG.md).

---

© Synth Patch Vault. Built with Claude, by Anthropic.
