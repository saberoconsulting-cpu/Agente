"""Run with a public Spanish WAV, reference text and pre-downloaded local models."""
import os
import re
import sys
import tempfile
import time
from pathlib import Path

import numpy as np
from fastapi.testclient import TestClient

import app


def words(text):
    return re.findall(r"\w+", text.lower())


def wer(ref, hyp):
    previous = list(range(len(hyp)+1))
    for i, w in enumerate(ref, 1):
        row = [i]
        for j, word in enumerate(hyp, 1):
            row.append(min(previous[j]+1, row[-1]+1, previous[j-1]+int(w != word)))
        previous = row
    return round(previous[-1]/len(ref), 3)


def benchmark(root, name):
    os.environ["WHISPER_PATH"] = str(root/name)
    headers = {"Authorization": "Bearer " + app.SECRET}
    ref = words((root/"reference.txt").read_text(encoding="utf8"))
    with TestClient(app.app) as client:
        assert client.get("/metrics").status_code == 401
        assert client.post("/encode", content=b"invalid format", headers=headers).status_code == 415

        def post(path, data):
            response = client.post("/"+path, content=data, headers=headers)
            response.raise_for_status()
            return response

        # A private scratch directory should never contain media, including on decoder failure.
        with tempfile.TemporaryDirectory() as directory:
            old = os.environ.get("TMPDIR")
            os.environ["TMPDIR"] = directory
            try:
                assert client.post("/decode", content=b"OggS"+bytes(100), headers=headers).status_code == 422
                post("encode", (root/"spanish.wav").read_bytes())
                assert not list(Path(directory).iterdir())
            finally:
                if old is None:
                    os.environ.pop("TMPDIR", None)
                else:
                    os.environ["TMPDIR"] = old
        ogg = post("encode", (root/"spanish.wav").read_bytes()).content
        assert ogg.startswith(b"OggS") and b"OpusHead" in ogg
        clean = post("decode", ogg).content
        samples = np.frombuffer(clean, dtype="<i2").astype(float)
        noise = np.random.default_rng(1).normal(0, samples.std()/3.1623, samples.size)
        noisy = np.clip(samples+noise, -32768, 32767).astype("<i2").tobytes()
        print(name, "seconds", len(clean)/32000, flush=True)
        for label, data in [("cold", clean), ("warm", clean), ("noise10dB", noisy), ("silence", bytes(64000))]:
            start = time.monotonic()
            text = post("transcribe", data).json()["text"]
            elapsed = round(time.monotonic()-start, 3)
            metrics = client.get("/metrics", headers=headers).json()
            print(label, elapsed, text, wer(ref, words(text)), metrics, flush=True)
            if label == "silence":
                assert not text


if __name__ == "__main__":
    for model in sys.argv[2:]:
        benchmark(Path(sys.argv[1]), model)
