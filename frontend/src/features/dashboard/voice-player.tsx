'use client';

import { useEffect, useRef, useState } from 'react';
import { LoaderCircle, Pause, Play } from 'lucide-react';
import { apiBase, authFetch } from '@/lib/api';

const clock = (seconds:number) => Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');
let current: HTMLAudioElement | null = null;

export function VoicePlayer({lead,chat,id,createdAt,mime}:{lead:string;chat:string;id:string;createdAt:string;mime?:string}){
  const end = Date.parse(createdAt)+86400000;
  const [expired,setExpired]=useState(!(end>Date.now()));
  const [playing,setPlaying]=useState(false);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [elapsed,setElapsed]=useState(0);
  const [duration,setDuration]=useState(0);
  const audio=useRef<HTMLAudioElement>(null);
  const request=useRef<AbortController|null>(null);

  useEffect(()=>{
    const player=audio.current;
    function clear(){
      request.current?.abort();
      if(!player)return;
      if(current===player)current=null;
      player.pause();
      if(player.src) URL.revokeObjectURL(player.src);
      player.removeAttribute('src');
      player.load();
    }
    const timer=window.setTimeout(()=>{clear();setExpired(true);},Math.max(0,end-Date.now()));
    return ()=>{clearTimeout(timer);clear();};
  },[end]);

  async function toggle(){
    const player=audio.current;
    if(!player||loading||expired)return;
    if(!player.paused){player.pause();return;}
    if(current && current!==player)current.pause();
    current=player;
    setError('');
    const controller=new AbortController();
    request.current=controller;
    try{
      if(!player.src){
        setLoading(true);
        const response=await authFetch(`${apiBase()}/leads/${lead}/attachments/${id}?conversation_id=${encodeURIComponent(chat)}`,{cache:'no-store',signal:controller.signal});
        if(!response.ok)throw Error();
        const bytes=await response.arrayBuffer();
        if(controller.signal.aborted||Date.now()>=end)return;
        const type=mime?.split(';')[0]||'audio/ogg';
        player.src=URL.createObjectURL(new Blob([bytes],{type}));
      }
      if(current===player)await player.play();
    }catch(reason){
      if(controller.signal.aborted)return;
      if(reason instanceof DOMException && reason.name==='NotAllowedError')setError('Toca de nuevo para escuchar.');
      else setError('Audio no disponible. Toca para reintentar.');
    }finally{if(!controller.signal.aborted)setLoading(false);}
  }

  if(expired)return <small>Audio no disponible · pasaron 24 h</small>;
  return <div className="w-64 max-w-full">
    <audio ref={audio} preload="none" onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)}
      onLoadedMetadata={e=>{if(Number.isFinite(e.currentTarget.duration))setDuration(e.currentTarget.duration);}}
      onTimeUpdate={e=>setElapsed(e.currentTarget.currentTime)} onEnded={()=>{setElapsed(0);setPlaying(false);}}/>
    <div className="flex items-center gap-2">
      <button type="button" onClick={toggle} disabled={loading} aria-label={playing?'Pausar audio':'Reproducir audio'}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-emerald-800">
        {loading?<LoaderCircle className="animate-spin"/>:playing?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}
      </button>
      <input type="range" aria-label="Posición del audio" className="h-11 min-w-0 flex-1 accent-emerald-700" min={0} max={duration||1} step={0.1} value={elapsed} disabled={!duration} onChange={e=>{if(audio.current)audio.current.currentTime=Number(e.target.value);}}/>
      <span className="text-xs tabular-nums">{duration||elapsed?clock(elapsed||duration):'Audio'}</span>
    </div>
    {error&&<small role="status">{error}</small>}
  </div>;
}
