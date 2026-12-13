/// <reference types="jest" />
import { mp4DurationSeconds } from './mp4-duration';

function box(type: string, payload: Buffer) {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(payload.length + header.length);
  header.write(type, 4, 'ascii');
  return Buffer.concat([header, payload]);
}

function mp4WithDuration(seconds: number, version: 0 | 1 = 0) {
  const timescale = 1000;
  const header = Buffer.alloc(version === 0 ? 20 : 32);
  header[0] = version;
  header.writeUInt32BE(timescale, version === 0 ? 12 : 20);
  if (version === 0) header.writeUInt32BE(Math.round(seconds * timescale), 16);
  else header.writeBigUInt64BE(BigInt(Math.round(seconds * timescale)), 24);
  return Buffer.concat([box('ftyp', Buffer.from('isom0000')), box('moov', box('mvhd', header))]);
}

describe('mp4DurationSeconds', () => {
  it.each([0, 1] as const)('reads movie-header version %s', version => {
    expect(mp4DurationSeconds(mp4WithDuration(90, version))).toBe(90);
  });

  it('returns null when the duration metadata is missing or malformed', () => {
    expect(mp4DurationSeconds(box('ftyp', Buffer.from('isom0000')))).toBeNull();
    expect(mp4DurationSeconds(Buffer.from('not an mp4'))).toBeNull();
  });
});
