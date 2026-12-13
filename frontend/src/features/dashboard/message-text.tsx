'use client';

import { useEffect, useRef } from 'react';

export function MessageText({ text, send }: { text: string; send: (value: string) => Promise<void>; cancel?: () => void }) {
  const deliver = useRef(send);
  const claimed = useRef(false);

  useEffect(() => {
    deliver.current = send;
  }, [send]);

  useEffect(() => {
    if (claimed.current) return;
    claimed.current = true;
    void deliver.current(text);
  }, [text]);

  return (
    <div className="block min-h-11 w-full whitespace-pre-wrap break-words">
      {text}
      <span className="mt-1 block text-xs font-medium text-emerald-900">Enviando…</span>
    </div>
  );
}
