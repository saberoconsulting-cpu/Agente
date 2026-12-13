'use client';

import { useEffect, useRef, useState } from 'react';
import { Mic, Square, Trash2, Send } from 'lucide-react';
import { useUnsavedChanges } from '@/components/action-confirmation';

type Clip = { file: File; url: string; id: string };

export function VoiceRecorder({ busy, send, compact = false }: { busy: boolean; send: (file: File, id: string) => Promise<boolean>; compact?: boolean }) {
  const recorder = useRef<MediaRecorder | null>(null);
  const [clip, setClip] = useState<Clip>();
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');
  const generation = useRef(0);
  useUnsavedChanges('voice-draft', recording || !!clip);

  function release() {
    generation.current++;
    const current = recorder.current;
    if (!current) return;
    current.onstop = null;
    if (current.state !== 'inactive') current.stop();
    current.stream.getTracks().forEach(track => track.stop());
    recorder.current = null;
  }

  useEffect(() => () => release(), []);
  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url); }, [clip]);
  useEffect(() => {
    if (!recording) return;
    const start = Date.now();
    const timer = setInterval(() => {
      const seconds = Math.floor((Date.now()-start)/1000);
      setElapsed(seconds);
      if (seconds >= 299 && recorder.current?.state === 'recording') recorder.current.stop();
    }, 250);
    return () => clearInterval(timer);
  }, [recording]);

  async function record() {
    setError('');
    const version = ++generation.current;
    let stream: MediaStream | undefined;
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw Error();
      stream = await navigator.mediaDevices.getUserMedia({audio:true});
      if (version !== generation.current) { stream.getTracks().forEach(t => t.stop()); return; }
      const mimeType = ['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(t => MediaRecorder.isTypeSupported(t));
      const current = new MediaRecorder(stream, { ...(mimeType ? {mimeType} : {}), audioBitsPerSecond: 48000 });
      recorder.current = current;
      const parts: Blob[] = [];
      current.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
      current.onerror = () => { release(); setRecording(false); setError('Se interrumpió la grabación.'); };
      current.onstop = () => {
        current.stream.getTracks().forEach(t => t.stop());
        recorder.current = null;
        setRecording(false);
        const file = new File(parts, 'voz', {type:current.mimeType.split(';')[0]});
        if (!file.size || file.size > 16*1024*1024) { setError('Graba un audio de hasta 16 MB.'); return; }
        setClip({ file, id: crypto.randomUUID(), url: URL.createObjectURL(file) });
      };
      current.start(1000);
      setElapsed(0);
      setRecording(true);
    } catch {
      stream?.getTracks().forEach(t => t.stop());
      setError('Revisa el permiso de micrófono y usa un navegador compatible con HTTPS.');
    }
  }

  return <div className={`flex flex-wrap items-center gap-2 text-sm text-slate-700 ${compact ? 'shrink-0' : ''}`}>
    {!recording && !clip && <button type="button" aria-label="Grabar audio" title="Grabar audio" disabled={busy} onClick={record} className={compact ? 'grid h-11 w-11 place-items-center rounded-full bg-white text-slate-700 shadow-sm' : 'flex items-center gap-2 rounded-xl bg-blue-50 px-3 py-2 text-blue-800'}><Mic size={18}/>{!compact&&'Grabar audio'}</button>}
    {recording && <><span className="font-bold text-red-700">Grabando {Math.floor(elapsed/60)}:{String(elapsed%60).padStart(2,'0')}</span>
      <button type="button" onClick={()=>{if(recorder.current?.state==='recording') recorder.current.stop();}}><Square size={16}/>Detener</button></>}
    {clip && <><audio controls src={clip.url} className="max-w-full" aria-label="Escuchar grabación"/>
      <button type="button" className="flex gap-1 rounded-xl bg-blue-700 px-3 py-2 text-white" disabled={busy} onClick={async()=>{if(await send(clip.file,clip.id)) setClip(undefined);}}><Send size={16}/>Enviar audio</button></>}
    {(clip || recording) && <button type="button" disabled={busy} onClick={()=>{release();setClip(undefined);setRecording(false);}}><Trash2 size={16}/>{recording?'Cancelar':'Eliminar'}</button>}
    {error && <span role="alert">{error}</span>}
  </div>;
}
