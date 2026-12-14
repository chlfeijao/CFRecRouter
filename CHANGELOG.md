# Version history

## Rev. 4.2 — 2026-12-13
- Panels keep a fixed size while in use. The status line under the meters no longer breaks into several lines on "SEM SINAL" (it was picking up the layout of the lower area, which shared the class name `.low`).
- The ASIO driver error now appears over the input map instead of adding a row.
- Input map always on one row, with full names; recordings list, Player/SysEx status lines and SysEx destinations have fixed heights.
- Recorder columns share the width proportionally, so narrower windows don't squeeze the middle column; removed the overlapping "−3" scale label.

## Rev. 4.1 — 2026-12-13
- Switching to another ASIO driver and back to the interface's own (e.g. Audient iD14) no longer fails with "Failed to load ASIO driver": PortAudio is restarted on every switch (it can only load one ASIO driver at a time) and the device is remembered by name. "Reconnect" also restarts PortAudio.
- "Open folder" opens File Explorer with the last recording selected and brings that window to the front.
- Panel icon in high resolution and twice as large (116 px), with the name and text lines realigned beside it; the device display is no longer truncated.

## Rev. 4.0 — 2026-12-13
- Rack-gear look: light graphite brushed steel, Synth Patch Vault logo on the chassis, VFD displays, LED meters, illuminated buttons, knobs and toggle switches, patchbay with DIN sockets and 3D cables.
- **CFRecRouter** name and its own icon; portable executable (`CFRecRouter.exe` + `app` + `runtime`).
- No console window: errors appear in a Windows message box and in `%LOCALAPPDATA%\CFRecRouter\cfrecrouter.log`; opens as an app window in Chrome/Edge.
- Removed "Record along" and "tail" from the Player.

## Rev. 3.2
- Renamed "Gravador/Player MIDI-SysEx/MIDI Router".

## Rev. 3.1
- Review player for recordings (waveform, click to jump, L key); pauses itself when recording starts.

## Rev. 3.0
- ASIO Recorder and MIDI Router on one screen, served by the local engine; closing the page shuts the engine down.

## Recorder (G1.x)
- G1.0 ASIO recording at 44.1 kHz / 24-bit into Music\Amostras · G1.1 signal indicator · G1.2 driver opened once with all inputs + input map · G1.3 ADAT/Loopback names, limiter, normalization, clip detector · G1.4 review player.

## MIDI Router (1.0 – 2.0)
- 1.0 button routing · 1.1 MIDI-OX-style cables · 2.0 MIDI file player, SysEx sender, per-device speed profiles, ordered per-output queue, Worker-based timer.
