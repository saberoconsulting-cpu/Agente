type Mp4Box = { type: string; headerSize: number; end: number };

export const MAX_AGENT_VIDEO_DURATION_SECONDS = 90;

function readBox(buffer: Buffer, offset: number, parentEnd: number): Mp4Box | null {
  if (offset + 8 > parentEnd) return null;

  const size32 = buffer.readUInt32BE(offset);
  const type = buffer.toString('ascii', offset + 4, offset + 8);
  let headerSize = 8;
  let size = size32;

  if (size32 === 1) {
    if (offset + 16 > parentEnd) return null;
    const extendedSize = buffer.readBigUInt64BE(offset + 8);
    if (extendedSize > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    size = Number(extendedSize);
    headerSize = 16;
  } else if (size32 === 0) {
    size = parentEnd - offset;
  }

  if (size < headerSize || size > parentEnd - offset) return null;
  return { type, headerSize, end: offset + size };
}

export function mp4DurationSeconds(buffer: Buffer): number | null {
  if (buffer.length < 12 || buffer.toString('ascii', 4, 8) !== 'ftyp') return null;

  let offset = 0;
  while (offset < buffer.length) {
    const top = readBox(buffer, offset, buffer.length);
    if (!top) return null;

    if (top.type === 'moov') {
      let childOffset = offset + top.headerSize;
      while (childOffset < top.end) {
        const child = readBox(buffer, childOffset, top.end);
        if (!child) return null;
        if (child.type === 'mvhd') {
          const payload = childOffset + child.headerSize;
          if (payload + 4 > child.end) return null;
          const version = buffer[payload];
          const timescaleOffset = version === 0 ? payload + 12 : version === 1 ? payload + 20 : -1;
          const durationOffset = version === 0 ? payload + 16 : version === 1 ? payload + 24 : -1;
          const durationBytes = version === 0 ? 4 : version === 1 ? 8 : 0;
          if (timescaleOffset < 0 || durationOffset < 0 || durationOffset + durationBytes > child.end) return null;

          const timescale = buffer.readUInt32BE(timescaleOffset);
          const duration = version === 0
            ? BigInt(buffer.readUInt32BE(durationOffset))
            : buffer.readBigUInt64BE(durationOffset);
          if (timescale === 0) return null;

          const seconds = Number(duration) / timescale;
          return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
        }
        childOffset = child.end;
      }
      return null;
    }

    offset = top.end;
  }
  return null;
}
