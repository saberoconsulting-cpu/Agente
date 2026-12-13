FROM python:3.11-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
ARG MODEL=small
RUN python -c "import os; from faster_whisper.utils import download_model; model=os.environ['MODEL']; assert model in ('tiny','base','small'); download_model(model,output_dir='/model')" && chmod -R a+rX /model && rm -rf /root/.cache
COPY app.py .
ENV WHISPER_PATH=/model HF_HUB_OFFLINE=1 PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=2
USER 65534:65534
CMD ["uvicorn","app:app","--host","0.0.0.0","--port","8080","--limit-concurrency","12","--no-access-log"]
