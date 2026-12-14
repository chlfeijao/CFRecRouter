#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
CFRecRouter — Rev. 4.2 — Synth Patch Vault
Gravador ASIO · Player MIDI-SysEx · MIDI Router — motor local + interface HTML.

Grava em ASIO (ex.: Audient iD14), estéreo, 44,1 kHz, WAV 24-bit, direto em
  <Músicas>\\Amostras
O arquivo é gravado em disco durante a captura e finalizado no STOP.

Uso:   CFRecRouter.exe                 (ou: python cfrecrouter.py)
       CFRecRouter.exe --demo          (sem placa: gera um sinal de teste)
Log:   %LOCALAPPDATA%\\CFRecRouter\\cfrecrouter.log
"""
import os
import sys
import re
import json
import time
import queue
import socket
import argparse
import datetime
import threading
import webbrowser
import urllib.request
import urllib.parse
from pathlib import Path
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

APP = "CFRecRouter"
FROZEN = getattr(sys, "frozen", False)


def _setup_log():
    """No .exe não há console: tudo que seria impresso vai para um arquivo de log."""
    if not FROZEN and sys.stdout is not None:
        return
    base = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / APP
    try:
        base.mkdir(parents=True, exist_ok=True)
        f = open(base / "cfrecrouter.log", "a", encoding="utf-8", buffering=1)
        f.write(f"\n===== {datetime.datetime.now():%Y-%m-%d %H:%M:%S} =====\n")
        sys.stdout = sys.stderr = f
    except Exception:
        pass


def msgbox(text, title=APP, icon=0x10):
    """Janela de aviso do Windows (no .exe não existe console para mostrar erros)."""
    print(text)
    if os.name == "nt":
        try:
            import ctypes
            ctypes.windll.user32.MessageBoxW(None, text, title, icon)
        except Exception:
            pass


_setup_log()

# Precisa ser definido ANTES de importar sounddevice para habilitar o ASIO.
os.environ.setdefault("SD_ENABLE_ASIO", "1")

try:
    import numpy as np
    import soundfile as sf
except ImportError:
    msgbox("Faltam componentes do Python. Rode:\n\npython -m pip install sounddevice soundfile numpy")
    sys.exit(1)

try:
    import sounddevice as sd
except Exception as e:  # no modo demo não é obrigatório
    sd = None
    SD_ERR = str(e)

SR = 44100
CH = 2
SUBTYPE = "PCM_24"
PORT = 8765
HERE = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))   # dentro do .exe: pasta temporária do pacote
TMP_EXT = ".gravando"


# ----------------------------------------------------------------- pasta Músicas
def music_dir() -> Path:
    """Pasta 'Músicas' real do Windows (respeita redirecionamento p/ OneDrive)."""
    if os.name == "nt":
        try:
            import ctypes
            from ctypes import wintypes

            class GUID(ctypes.Structure):
                _fields_ = [("D1", wintypes.DWORD), ("D2", wintypes.WORD),
                            ("D3", wintypes.WORD), ("D4", ctypes.c_ubyte * 8)]

            # FOLDERID_Music {4BD8D571-6D19-48D3-BE97-422220080E43}
            fid = GUID(0x4BD8D571, 0x6D19, 0x48D3,
                       (ctypes.c_ubyte * 8)(0xBE, 0x97, 0x42, 0x22, 0x20, 0x08, 0x0E, 0x43))
            p = ctypes.c_wchar_p()
            if ctypes.windll.shell32.SHGetKnownFolderPath(ctypes.byref(fid), 0, None, ctypes.byref(p)) == 0:
                out = Path(p.value)
                ctypes.windll.ole32.CoTaskMemFree(p)
                return out
        except Exception:
            pass
    return Path.home() / "Music"


# ----------------------------------------------------------------- stream de teste
class DemoStream:
    samplerate = SR

    def __init__(self, cb, nch=2):
        self.cb, self.run, self.nch = cb, False, nch

    def start(self):
        self.run = True
        threading.Thread(target=self._loop, daemon=True).start()

    def _loop(self):
        n, bs, t0 = 0, 441, time.time()
        while self.run:
            t = np.arange(n, n + bs) / SR
            env = 0.5 + 0.48 * np.sin(2 * np.pi * 0.25 * t)
            l = np.sin(2 * np.pi * 220 * t) * env
            r = np.sin(2 * np.pi * 330 * t) * (1 - env) * 0.6
            buf = np.zeros((bs, self.nch), np.float32)
            buf[:, 4], buf[:, 5] = l, r          # demo: sinal no ADAT 3-4 (entradas 5-6)
            buf[:, 8] = 0.05 * np.sin(2 * np.pi * 110 * t)  # e um sinal fraco na entrada 9
            self.cb(buf, bs, None, None)
            n += bs
            d = t0 + n / SR - time.time()
            if d > 0:
                time.sleep(d)

    def stop(self):
        self.run = False

    def close(self):
        self.run = False


def friendly(e: Exception) -> str:
    m = str(e)
    low = m.lower()
    if "sample rate" in low:
        return ("O driver ASIO recusou 44,1 kHz. Feche DAWs/players que estejam usando a iD14 "
                "em outra taxa e tente de novo.")
    if "failed to load asio driver" in low:
        return ("O driver ASIO não carregou. Feche outros programas que usem esse driver "
                "e clique em 'Reconectar'.")
    if "unavailable" in low or "host error" in low or "busy" in low:
        return ("Driver ASIO ocupado ou indisponível. Feche a DAW/outro app que esteja usando a "
                "iD14 em ASIO e clique em 'Reconectar'.")
    return m


# ----------------------------------------------------------------- pós-processamento
MAX_INMEM_SEC = 30 * 60   # acima disso: só normalização (em blocos), sem limitador


def detect_clips(x, run=3, level=0.9999):
    """Conta trechos com >= `run` amostras seguidas em fundo de escala (clipe na fonte)."""
    total = 0
    for c in range(x.shape[1]):
        hot = np.abs(x[:, c]) >= level
        if not hot.any():
            continue
        d = np.diff(np.concatenate(([0], hot.view(np.int8), [0])))
        starts, ends = np.flatnonzero(d == 1), np.flatnonzero(d == -1)
        total += int(np.sum((ends - starts) >= run))
    return total


def limiter(x, thr_db, lookahead_ms=5.0, release_ms=80.0, blk=16):
    """Limitador de pico com lookahead (sem distorção): nenhum pico passa de thr_db."""
    thr = 10 ** (thr_db / 20)
    n = len(x)
    nb = -(-n // blk)
    pad = np.zeros((nb * blk - n, x.shape[1]), x.dtype)
    peaks = np.abs(np.concatenate([x, pad])).max(axis=1).reshape(nb, blk).max(axis=1)
    if peaks.max() <= thr:
        return x, 0.0
    req = np.minimum(1.0, thr / np.maximum(peaks, 1e-12))
    W = max(1, int(round(lookahead_ms / 1000 * SR / blk)))
    # mínimo à frente (lookahead)
    ext = np.concatenate([req, np.ones(W - 1)])
    h = np.lib.stride_tricks.sliding_window_view(ext, W).min(axis=1)
    # release exponencial
    a = np.exp(-blk / (release_ms / 1000 * SR))
    h2 = h.copy()
    g = 1.0
    for i in range(nb):
        g = 1.0 - (1.0 - g) * a
        if h[i] < g:
            g = h[i]
        h2[i] = g
    # suavização (ataque) — média móvel causal de W blocos: garante g <= requerido no pico
    cs = np.concatenate([np.ones(W), h2])
    c = np.cumsum(cs)
    sm = (c[W:] - c[:-W]) / W
    sm = np.minimum(sm, np.concatenate([[1.0], sm[:-1]]))  # segurança na interpolação
    centers = np.arange(nb) * blk + blk / 2
    gain = np.interp(np.arange(n), centers, sm).astype(x.dtype)
    y = x * gain[:, None]
    np.clip(y, -thr, thr, out=y)
    return y, float(20 * np.log10(max(sm.min(), 1e-9)))


def process_take(src: Path, dst: Path, opts: dict) -> dict:
    """Limitador + normalização. Lê o .gravando (24-bit) e escreve o .wav final."""
    rep = {"clips": 0, "gr": 0.0, "norm": None}
    info = sf.info(str(src))
    lim_on, norm_on = bool(opts.get("limiter")), bool(opts.get("normalize"))
    thr, target = float(opts.get("thr", -1.0)), float(opts.get("target", 0.0))
    target = min(target, 0.0)

    if info.frames == 0 or (not lim_on and not norm_on and info.duration <= MAX_INMEM_SEC):
        if info.duration <= MAX_INMEM_SEC and info.frames:
            x, _ = sf.read(str(src), dtype="float32", always_2d=True)
            rep["clips"] = detect_clips(x)
        os.replace(src, dst)
        return rep

    if info.duration <= MAX_INMEM_SEC:
        x, _ = sf.read(str(src), dtype="float32", always_2d=True)
        rep["clips"] = detect_clips(x)
        if lim_on:
            x, rep["gr"] = limiter(x, thr)
        if norm_on:
            pk = float(np.abs(x).max())
            if pk > 1e-6:
                g = (10 ** (target / 20)) / pk
                x *= g
                rep["norm"] = 20 * np.log10(g)
                np.clip(x, -1.0, 1.0, out=x)
        sf.write(str(dst), x, SR, subtype=SUBTYPE, format="WAV")
        os.remove(src)
        return rep

    # gravação muito longa: só normalização, em blocos (não estoura a memória)
    pk = 0.0
    for b in sf.blocks(str(src), blocksize=SR * 10, dtype="float32", always_2d=True):
        pk = max(pk, float(np.abs(b).max()))
    g = (10 ** (target / 20)) / pk if (norm_on and pk > 1e-6) else 1.0
    with sf.SoundFile(str(dst), "w", SR, CH, SUBTYPE, format="WAV") as out:
        for b in sf.blocks(str(src), blocksize=SR * 10, dtype="float32", always_2d=True):
            out.write(np.clip(b * g, -1.0, 1.0))
    rep["norm"] = 20 * np.log10(g) if norm_on else None
    rep["skipped_limiter"] = lim_on
    os.remove(src)
    return rep


# ----------------------------------------------------------------- motor
class Engine:
    def __init__(self, demo=False):
        self.demo = demo
        self.lock = threading.RLock()
        self.stream = None
        self.devices = []
        self.device_id = None
        self.pair = 0
        self.error = None
        self.peak = np.zeros(CH, np.float32)
        self.nin = 2
        self.peak_all = np.zeros(2, np.float32)
        self.raw_error = None
        self.device_name = None
        self.proc = {}
        self.processing = False
        self.clip = [False, False]
        self.xruns = 0
        self.sink = None
        self.writer = None
        self.sfile = None
        self.tmp = self.final = None
        self.rec_frames = 0
        self.rec_xruns0 = 0
        self.folder = music_dir() / "Amostras"
        self.folder.mkdir(parents=True, exist_ok=True)
        self._recover_orphans()
        self.files = self._scan_files()
        self.refresh_devices()
        self.open_stream()

    # -- estado
    @property
    def recording(self):
        return self.sink is not None

    def _scan_files(self, n=10):
        fs = sorted(self.folder.glob("*.wav"), key=lambda p: p.stat().st_mtime, reverse=True)[:n]
        out = []
        for p in fs:
            try:
                info = sf.info(str(p))
                dur = info.frames / info.samplerate
            except Exception:
                dur = 0
            out.append({"name": p.name, "size": p.stat().st_size, "dur": dur})
        return out

    def _recover_orphans(self):
        """Arquivos que ficaram '.gravando' (queda de energia, crash) viram .wav."""
        for p in self.folder.glob("*" + TMP_EXT):
            dst = p.with_name(p.name[: -len(TMP_EXT)].replace(".wav", "") + "_recuperado.wav")
            try:
                os.replace(p, dst)
                print(f"Recuperado: {dst.name}")
            except Exception:
                pass

    # -- dispositivos
    def refresh_devices(self):
        if self.demo:
            self.devices = [{"id": 0, "name": "DEMO Audient (sinal de teste)", "inputs": 12}]
            self.device_id = 0
            return
        if sd is None:
            self.devices, self.device_id = [], None
            self.error = f"sounddevice não carregou: {SD_ERR}"
            return
        try:
            apis = sd.query_hostapis()
            asio = next((i for i, a in enumerate(apis) if "ASIO" in a["name"]), None)
        except Exception as e:
            asio, self.error = None, str(e)
        if asio is None:
            self.devices, self.device_id = [], None
            self.error = "API ASIO não encontrada. Verifique se o driver Audient está instalado."
            return
        devs = []
        for i, d in enumerate(sd.query_devices()):
            if d["hostapi"] == asio and d["max_input_channels"] >= 2:
                devs.append({"id": i, "name": d["name"], "inputs": d["max_input_channels"]})
        self.devices = devs
        ids = [d["id"] for d in devs]
        if self.device_name:
            same = next((d for d in devs if d["name"] == self.device_name), None)
            if same:
                self.device_id = same["id"]
        if self.device_id not in ids:
            pref = [d for d in devs if "audient" in d["name"].lower()]
            self.device_id = (pref or devs or [{"id": None}])[0]["id"]

    def _dev(self):
        return next((d for d in self.devices if d["id"] == self.device_id), None)

    def reinit_audio(self):
        """O PortAudio só consegue carregar um driver ASIO por processo de cada vez: depois de
        usar outro driver, voltar ao da iD14 dá 'Failed to load ASIO driver'. Reiniciar a
        biblioteca descarrega o driver anterior. Os números dos dispositivos podem mudar,
        por isso o dispositivo é lembrado pelo nome."""
        if self.demo or sd is None:
            return
        self.close_stream()
        try:
            sd._terminate()
            sd._initialize()
        except Exception as e:
            print("Reinício do PortAudio falhou:", e)
        self.refresh_devices()

    def switch_device(self, dev_id):
        d = next((x for x in self.devices if x["id"] == dev_id), None)
        if d is None:
            raise RuntimeError("Dispositivo não encontrado. Clique em 'Reconectar'.")
        self.device_name = d["name"]
        self.pair = 0
        self.reinit_audio()
        self.open_stream()

    # -- stream (fica sempre aberto: medidores ao vivo e REC instantâneo)
    def close_stream(self):
        if self.stream is not None:
            try:
                self.stream.stop()
                self.stream.close()
            except Exception:
                pass
        self.stream = None

    def open_stream(self):
        with self.lock:
            if self.recording:
                raise RuntimeError("Pare a gravação antes de trocar a entrada.")
            self.close_stream()
            self.error = self.raw_error = None
            if self.device_id is None:
                self.error = self.error or "Nenhum dispositivo ASIO com entradas encontrado."
                return
            d = self._dev()
            # Abre TODAS as entradas uma única vez; o par é escolhido no callback.
            # Trocar de par não reabre o driver (o driver da Audient não gosta disso).
            self.nin = max(2, min(d["inputs"] if d else 2, 64))
            self.nin -= self.nin % 2
            self.peak_all = np.zeros(self.nin, np.float32)
            self.pair = min(self.pair, self.nin // 2 - 1)
            last = None
            for attempt in range(4):
                try:
                    if self.demo:
                        self.stream = DemoStream(self._callback, self.nin)
                    else:
                        self.stream = sd.InputStream(
                            device=self.device_id, samplerate=SR, channels=self.nin,
                            dtype="float32", callback=self._callback)
                    self.stream.start()
                    d = self._dev()
                    if d:
                        self.device_name = d["name"]
                    return
                except Exception as e:
                    last = e
                    self.close_stream()
                    print(f"ERRO (tentativa {attempt + 1}/4):", e)
                    time.sleep(0.6)
                    if attempt == 1 and not self.demo:
                        self.reinit_audio()          # descarrega um driver ASIO que ficou preso
                        d = self._dev()
                        if d is None:
                            break
            self.error = friendly(last)
            self.raw_error = str(last)

    def _callback(self, indata, frames, t, status):
        if status and getattr(status, "input_overflow", False):
            self.xruns += 1
        pa = np.abs(indata).max(axis=0)
        if len(pa) == len(self.peak_all):
            np.maximum(self.peak_all, pa, out=self.peak_all)
        c = self.pair * 2
        p = pa[c:c + 2]
        np.maximum(self.peak, p, out=self.peak)
        if p[0] >= 0.999:
            self.clip[0] = True
        if p[1] >= 0.999:
            self.clip[1] = True
        q = self.sink
        if q is not None:
            q.put(indata[:, c:c + 2].copy())

    # -- gravação
    def _next_name(self, prefix):
        p = re.sub(r"[^\w \-]", "", prefix or "", flags=re.UNICODE).strip() or "Amostra"
        stamp = datetime.datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
        name, k = f"{p}_{stamp}.wav", 2
        while (self.folder / name).exists():
            name, k = f"{p}_{stamp}_{k}.wav", k + 1
        return name

    def _write_loop(self, q, f):
        hdr_t = time.time()

        def update_header():
            try:  # atualiza cabeçalho WAV: protege contra queda de energia
                sf._snd.sf_command(f._file, 0x1060, sf._ffi.NULL, 0)  # SFC_UPDATE_HEADER_NOW
            except Exception:
                pass

        done = False
        while not done:
            blocks = [q.get()]
            while True:
                try:
                    blocks.append(q.get_nowait())
                except queue.Empty:
                    break
            if any(b is None for b in blocks):
                done = True
                blocks = [b for b in blocks if b is not None]
            if blocks:
                data = np.concatenate(blocks)
                f.write(data)
                self.rec_frames += len(data)
            if time.time() - hdr_t > 2:
                update_header()
                hdr_t = time.time()

    def start(self, prefix=None, proc=None):
        with self.lock:
            if self.recording:
                return
            if self.stream is None:
                self.open_stream()
                if self.stream is None:
                    raise RuntimeError(self.error or "Sem entrada de áudio.")
            self.folder.mkdir(parents=True, exist_ok=True)
            name = self._next_name(prefix)
            self.final = self.folder / name
            self.tmp = self.folder / (name + TMP_EXT)
            self.sfile = sf.SoundFile(str(self.tmp), "w", SR, CH, SUBTYPE, format="WAV")
            q = queue.Queue()
            self.proc = dict(proc or {})
            self.rec_frames = 0
            self.rec_xruns0 = self.xruns
            self.writer = threading.Thread(target=self._write_loop, args=(q, self.sfile), daemon=True)
            self.writer.start()
            self.sink = q
            print(f"REC  -> {self.final}")

    def stop(self):
        with self.lock:
            if not self.recording:
                return None
            q, self.sink = self.sink, None
            q.put(None)
            self.writer.join()
            self.sfile.close()
            self.processing = True
            try:
                rep = process_take(self.tmp, self.final, self.proc)
            except Exception as e:  # nunca perder o take: salva o bruto
                print("Falha no processamento, salvando sem processar:", e)
                rep = {"error": str(e)}
                if self.tmp.exists():
                    os.replace(self.tmp, self.final)
            finally:
                self.processing = False
            info = {"name": self.final.name, "size": self.final.stat().st_size,
                    "dur": self.rec_frames / SR, "proc": rep}
            self.files = ([info] + [f for f in self.files if f["name"] != info["name"]])[:10]
            print(f"STOP -> salvo {info['name']} ({info['dur']:.1f} s)")
            self.sfile = self.writer = self.tmp = None
            return info

    def status(self):
        pk = self.peak.copy()
        self.peak[:] = 0
        pall = self.peak_all.copy()
        self.peak_all[:] = 0
        d = self._dev()
        return {
            "state": "recording" if self.recording else ("error" if self.error else "ready"),
            "error": self.error,
            "demo": self.demo,
            "devices": self.devices,
            "device": self.device_id,
            "deviceName": d["name"] if d else None,
            "pair": self.pair,
            "pairs": self.nin // 2 if d else 0,
            "allPeak": [float(x) for x in pall],
            "rawError": self.raw_error,
            "samplerate": SR,
            "bits": 24,
            "peak": [float(pk[0]), float(pk[1])],
            "clip": list(self.clip),
            "frames": self.rec_frames if self.recording else 0,
            "xruns": (self.xruns - self.rec_xruns0) if self.recording else 0,
            "recName": self.final.name if self.recording else None,
            "folder": str(self.folder),
            "files": self.files,
        }


# ----------------------------------------------------------------- HTTP
ENGINE: Engine = None
SERVER = None
# auto-desligamento: a página manda "sinal de vida" a cada 2 s e "tchau" ao fechar
HB = {"last": None, "bye": None}
BYE_GRACE = 4.0      # s: tempo para um recarregamento (F5) ou outra janela se manifestar
HB_TIMEOUT = 120.0   # s: sem sinal de vida nenhum (navegador travou/fechou sem avisar)


def heartbeat():
    now = time.time()
    HB["last"] = now
    if HB["bye"] and now - HB["bye"] > 1.0:
        HB["bye"] = None          # outra janela/recarregamento continua usando o app


def watchdog():
    while True:
        time.sleep(0.5)
        now = time.time()
        bye = HB["bye"] and now - HB["bye"] > BYE_GRACE
        lost = HB["last"] and now - HB["last"] > HB_TIMEOUT
        if bye or lost:
            print("\nInterface fechada — salvando e encerrando...")
            try:
                ENGINE.stop()
            except Exception as e:
                print("Erro ao salvar:", e)
            threading.Thread(target=SERVER.shutdown, daemon=True).start()
            return


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _json(self, obj, code=200):
        b = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def _send_audio(self, name):
        """Entrega um .wav da pasta Amostras (só nome simples, nada de caminhos). Suporta Range."""
        p = ENGINE.folder / name
        if Path(name).name != name or not name.lower().endswith(".wav") or not p.is_file():
            return self._json({"error": "arquivo não encontrado"}, 404)
        size = p.stat().st_size
        start, end, code = 0, size - 1, 200
        m = re.match(r"bytes=(\d*)-(\d*)", self.headers.get("Range") or "")
        if m and (m.group(1) or m.group(2)):
            if m.group(1):
                start = int(m.group(1))
                if m.group(2):
                    end = min(int(m.group(2)), size - 1)
            else:
                start = max(0, size - int(m.group(2)))
            code = 206
        if start > end:
            self.send_response(416)
            self.send_header("Content-Range", f"bytes */{size}")
            self.end_headers()
            return
        self.send_response(code)
        self.send_header("Content-Type", "audio/wav")
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(end - start + 1))
        if code == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.end_headers()
        try:
            with open(p, "rb") as f:
                f.seek(start)
                left = end - start + 1
                while left > 0:
                    chunk = f.read(min(65536, left))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    left -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass  # o navegador cancelou (busca/troca de arquivo): normal

    def do_GET(self):
        if self.path in ("/", "/index.html"):
            b = (HERE / "cfrecrouter.html").read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(b)))
            self.end_headers()
            self.wfile.write(b)
        elif self.path == "/api/status":
            heartbeat()
            self._json(ENGINE.status())
        elif self.path == "/favicon.ico":
            try:
                b = (HERE / "CFRecRouter.ico").read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "image/x-icon")
                self.send_header("Content-Length", str(len(b)))
                self.end_headers()
                self.wfile.write(b)
            except OSError:
                self._json({"error": "not found"}, 404)
        elif self.path.startswith("/api/audio/"):
            self._send_audio(urllib.parse.unquote(self.path[len("/api/audio/"):].split("?")[0]))
        elif self.path == "/api/ping":
            heartbeat()
            self._json({"app": "cfrecrouter"})
        else:
            self._json({"error": "not found"}, 404)

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        try:
            body = json.loads(self.rfile.read(n) or b"{}")
        except Exception:
            body = {}
        try:
            if self.path == "/api/bye":
                HB["bye"] = time.time()
                self._json({"ok": True})
            elif self.path == "/api/start":
                ENGINE.start(body.get("prefix"), body.get("proc"))
                self._json({"ok": True})
            elif self.path == "/api/stop":
                self._json({"ok": True, "file": ENGINE.stop()})
            elif self.path == "/api/config":
                if ENGINE.recording:
                    raise RuntimeError("Pare a gravação antes de trocar a entrada.")
                if "pair" in body:
                    ENGINE.pair = max(0, min(int(body["pair"]), ENGINE.nin // 2 - 1))
                    ENGINE.clip = [False, False]
                if "device" in body and int(body["device"]) != ENGINE.device_id:
                    with ENGINE.lock:
                        ENGINE.switch_device(int(body["device"]))
                elif ENGINE.stream is None:
                    ENGINE.open_stream()
                self._json({"ok": True})
            elif self.path == "/api/rescan":
                with ENGINE.lock:
                    if ENGINE.recording:
                        raise RuntimeError("Pare a gravação primeiro.")
                    ENGINE.reinit_audio()
                    ENGINE.open_stream()
                self._json({"ok": True})
            elif self.path == "/api/clip-reset":
                ENGINE.clip = [False, False]
                self._json({"ok": True})
            elif self.path == "/api/open-folder":
                last = ENGINE.folder / ENGINE.files[0]["name"] if ENGINE.files else None
                threading.Thread(target=open_folder, args=(ENGINE.folder, last), daemon=True).start()
                self._json({"ok": True})
            else:
                self._json({"error": "not found"}, 404)
        except Exception as e:
            self._json({"ok": False, "error": str(e)}, 400)


def open_folder(folder, select=None):
    """Abre a pasta no Explorador (com a última gravação selecionada) e traz essa janela para a
    frente. O Windows não deixa um programa em segundo plano roubar o foco, então o motor se liga
    por um instante à janela que está na frente (AttachThreadInput) para poder passar o foco."""
    if os.name != "nt":
        return
    import subprocess
    import ctypes
    from ctypes import wintypes
    try:
        if select and Path(select).exists():
            subprocess.Popen(f'explorer /select,"{select}"')
        else:
            subprocess.Popen(["explorer", str(folder)])
    except Exception as e:
        print("Não abriu a pasta:", e)
        return
    user32, kernel32 = ctypes.windll.user32, ctypes.windll.kernel32
    name = Path(folder).name.lower()
    found = [None]
    PROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def cb(hwnd, _):
        cls = ctypes.create_unicode_buffer(64)
        user32.GetClassNameW(hwnd, cls, 64)
        if cls.value == "CabinetWClass" and user32.IsWindowVisible(hwnd):
            t = ctypes.create_unicode_buffer(512)
            user32.GetWindowTextW(hwnd, t, 512)
            if name in t.value.lower():
                found[0] = hwnd
                return False          # a lista vem da frente para trás: a mais recente primeiro
        return True

    proc = PROC(cb)
    end = time.time() + 6
    while time.time() < end:
        found[0] = None
        user32.EnumWindows(proc, 0)
        if found[0]:
            break
        time.sleep(0.15)
    hwnd = found[0]
    if not hwnd:
        return
    time.sleep(0.15)                  # deixa o Explorador terminar de desenhar a janela
    if user32.IsIconic(hwnd):
        user32.ShowWindow(hwnd, 9)    # SW_RESTORE
    fg = user32.GetForegroundWindow()
    fg_tid = user32.GetWindowThreadProcessId(fg, None)
    me = kernel32.GetCurrentThreadId()
    attached = bool(fg_tid and fg_tid != me and user32.AttachThreadInput(me, fg_tid, True))
    try:
        user32.BringWindowToTop(hwnd)
        user32.SetForegroundWindow(hwnd)
    finally:
        if attached:
            user32.AttachThreadInput(me, fg_tid, False)
    if user32.GetForegroundWindow() != hwnd:      # plano B: um toque de Alt libera a troca de foco
        user32.keybd_event(0x12, 0, 0, 0)
        user32.keybd_event(0x12, 0, 2, 0)
        user32.SetForegroundWindow(hwnd)


def open_ui(url):
    """Abre como janela de aplicativo (sem abas nem barra de endereço) no Chrome ou no Edge,
    que têm o Web MIDI do MIDI Router; se não achar nenhum, usa o navegador padrão."""
    if os.name == "nt":
        import subprocess
        cands = []
        for base in (os.environ.get("PROGRAMFILES"), os.environ.get("PROGRAMFILES(X86)"), os.environ.get("LOCALAPPDATA")):
            if base:
                cands += [Path(base) / "Google/Chrome/Application/chrome.exe",
                          Path(base) / "Microsoft/Edge/Application/msedge.exe"]
        for c in cands:
            if c.exists():
                try:
                    subprocess.Popen([str(c), f"--app={url}", "--window-size=1720,1080"])
                    return
                except Exception:
                    pass
    webbrowser.open(url)


def already_running(port):
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/ping", timeout=0.5) as r:
            return json.loads(r.read()).get("app") == "cfrecrouter"
    except Exception:
        return False


def install_close_handler():
    """Ao fechar a janela do console no meio de uma gravação, finaliza o arquivo."""
    if os.name != "nt":
        return
    import ctypes
    HANDLER = ctypes.WINFUNCTYPE(ctypes.c_int, ctypes.c_uint)

    def h(evt):
        try:
            ENGINE.stop()
            ENGINE.close_stream()
        except Exception:
            pass
        return 0

    install_close_handler._ref = HANDLER(h)  # manter referência viva
    ctypes.windll.kernel32.SetConsoleCtrlHandler(install_close_handler._ref, True)


def main():
    global ENGINE, SERVER
    ap = argparse.ArgumentParser()
    ap.add_argument("--demo", action="store_true", help="sinal de teste, sem placa")
    ap.add_argument("--port", type=int, default=PORT)
    ap.add_argument("--no-browser", action="store_true")
    ap.add_argument("--manter-aberto", action="store_true", help="não encerrar ao fechar a interface")
    a = ap.parse_args()

    url = f"http://127.0.0.1:{a.port}/"
    if already_running(a.port):
        print("CFRecRouter já está aberto — abrindo a interface.")
        open_ui(url)
        return

    ENGINE = Engine(demo=a.demo)
    install_close_handler()
    try:
        srv = SERVER = ThreadingHTTPServer(("127.0.0.1", a.port), Handler)
    except OSError as e:
        msgbox(f"A porta {a.port} está ocupada por outro programa.\n\n{e}")
        ENGINE.stop()
        ENGINE.close_stream()
        sys.exit(1)
    if not a.manter_aberto:
        threading.Thread(target=watchdog, daemon=True).start()
    print("=" * 60)
    print(" CFRecRouter  ·  Rev. 4.2  ·  Synth Patch Vault")
    print(f" Dispositivo : {ENGINE._dev()['name'] if ENGINE._dev() else '—'}")
    print(f" Formato     : WAV {SR} Hz / 24-bit / estéreo")
    print(f" Pasta       : {ENGINE.folder}")
    print(f" Interface   : {url}")
    print(" Fechar a janela do CFRecRouter encerra o motor.")
    print("=" * 60)
    if ENGINE.error:
        print("AVISO:", ENGINE.error)
    if not a.no_browser:
        threading.Timer(0.6, lambda: open_ui(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        ENGINE.stop()
        ENGINE.close_stream()


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        msgbox(f"O CFRecRouter encontrou um erro e vai fechar:\n\n{e}")
        sys.exit(1)
