"""Private audio processor. No tenant identifiers, Meta credentials or audio files."""
import asyncio
import hmac
import multiprocessing as mp
import os
import subprocess
from contextlib import asynccontextmanager
from time import monotonic

import psutil
from fastapi import FastAPI, HTTPException, Request, Response

MAX_BYTES = 16 * 1024 * 1024
MAX_SECONDS = 300
PCM_RATE = 32000
SECRET = os.environ["VOICE_TOKEN"]
if len(SECRET) < 32:
    raise RuntimeError("VOICE_TOKEN too short")


def infer(pipe):
    import numpy as np
    from faster_whisper import WhisperModel
    model = WhisperModel(os.environ["WHISPER_PATH"], device="cpu", compute_type="int8",
                         cpu_threads=2, num_workers=1, local_files_only=True)
    while True:
        samples = np.frombuffer(pipe.recv_bytes(), dtype="<i2").astype("float32") / 32768
        segments, _ = model.transcribe(samples, language="es", beam_size=1, vad_filter=True,
                                       condition_on_previous_text=False)
        pipe.send(" ".join(s.text.strip() for s in segments).strip()[:8000])


class Engine:
    process = None
    pipe = None

    def close(self):
        if self.process:
            self.process.kill()
            self.process.join(3)
            self.process.close()
            self.pipe.close()
            self.process = None

    def recognize(self, data):
        if not self.process:
            ctx = mp.get_context("spawn")
            self.pipe, child = ctx.Pipe()
            self.process = ctx.Process(target=infer, args=(child,), daemon=True)
            self.process.start()
            child.close()
        self.pipe.send_bytes(data)
        return self.pipe.recv()


engine = Engine()


@asynccontextmanager
async def lifespan(_):
    yield
    engine.close()


app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
busy = errors = 0
lock = asyncio.Lock()
started = monotonic()
proc = psutil.Process()


def authenticate(request):
    if not hmac.compare_digest(request.headers.get("authorization", "").encode(),
                               ("Bearer " + SECRET).encode()):
        raise HTTPException(401)


@app.get("/metrics")
async def metrics(request: Request):
    authenticate(request)
    processes = [proc, *proc.children(recursive=True)]
    rss = cpu = 0
    for p in processes:
        try:
            rss += p.memory_info().rss
            cpu += sum(p.cpu_times()[:2])
        except psutil.NoSuchProcess:
            pass
    return dict(active=busy, waiting=max(0, busy-int(lock.locked())), errors=errors,
                ram_mb=round(rss/1048576, 1), cpu_seconds=round(cpu, 2),
                uptime_seconds=round(monotonic()-started))


def convert(data, encode):
    # Force a supported demuxer. Never open files, playlists or network protocols.
    if data.startswith(b"OggS"):
        fmt = "ogg"
    elif data.startswith(b"\x1aE\xdf\xa3"):
        fmt = "matroska"
    elif data[4:8] == b"ftyp":
        fmt = "mov"
    elif data.startswith(b"RIFF") and data[8:12] == b"WAVE":
        fmt = "wav"
    elif data.startswith(b"ID3") or (data[0] == 255 and data[1] >= 224):
        fmt = "aac" if data[0] == 255 and data[1] & 6 == 0 else "mp3"
    else:
        raise HTTPException(415)

    def run(src, args):
        try:
            return subprocess.run([os.getenv("FFMPEG", "ffmpeg"), "-nostdin", "-v", "error",
                                   "-threads", "1", "-protocol_whitelist", "pipe", *args, "pipe:1"],
                                  input=src, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                  timeout=12, check=True).stdout
        except (subprocess.SubprocessError, OSError):
            raise HTTPException(422) from None

    pcm = run(data, ["-f", fmt, "-i", "pipe:0", "-map", "0:a:0", "-t", str(MAX_SECONDS+1),
                     "-ac", "1", "-ar", "16000", "-f", "s16le"])
    if not 3200 <= len(pcm) <= MAX_SECONDS * PCM_RATE:
        raise HTTPException(422)
    if not encode:
        return Response(pcm, media_type="application/octet-stream")
    ogg = run(pcm, ["-f", "s16le", "-ar", "16000", "-ac", "1", "-i", "pipe:0",
                    "-c:a", "libopus", "-b:a", "24k", "-f", "ogg"])
    return Response(ogg, media_type="audio/ogg", headers={"X-Audio-Ms": str(len(pcm)//32)})


@app.post("/{operation}")
async def process(operation: str, request: Request):
    global busy, errors
    authenticate(request)
    if operation not in ("decode", "encode", "transcribe"):
        raise HTTPException(404)
    length = request.headers.get("content-length", "")
    if not length.isdigit() or not 12 <= int(length) <= MAX_BYTES:
        raise HTTPException(413)
    if busy >= 4:
        raise HTTPException(429)
    busy += 1
    try:
        data = await asyncio.wait_for(request.body(), 6)
        if len(data) != int(length):
            raise HTTPException(400)
        if operation != "transcribe":
            return await asyncio.to_thread(convert, data, operation == "encode")
        if len(data) % 2 or not 3200 <= len(data) <= MAX_SECONDS * PCM_RATE:
            raise HTTPException(422)
        await asyncio.wait_for(lock.acquire(), 15)
        try:
            text = await asyncio.wait_for(asyncio.to_thread(engine.recognize, data), 70)
            return {"text": text}
        except Exception:
            engine.close()
            raise HTTPException(503) from None
        finally:
            lock.release()
    except asyncio.TimeoutError:
        errors += 1
        raise HTTPException(503) from None
    except HTTPException:
        errors += 1
        raise
    finally:
        busy -= 1
