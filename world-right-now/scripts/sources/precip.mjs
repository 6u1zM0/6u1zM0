// NASA GPM IMERG precipitation rate, global equirectangular PNG from GIBS
import { SOURCES } from '../../src/config.js';
import { fetchWithTimeout, writeAtomic } from '../lib.mjs';

export const precip = {
  name: 'precipitation',
  file: SOURCES.precipitation.localFile,
  everyMinutes: SOURCES.precipitation.refreshMinutes,
  async run() {
    const res = await fetchWithTimeout(SOURCES.precipitation.url, { timeoutMs: 120000 });
    const type = res.headers.get('content-type') || '';
    const buf = Buffer.from(await res.arrayBuffer());
    // GIBS answers errors as XML with status 200: only accept a real PNG
    if (!type.includes('png') || buf.length < 1000 || buf.readUInt32BE(0) !== 0x89504e47) {
      throw new Error('GIBS did not return a PNG');
    }
    await writeAtomic(this.file, buf);
    return `${(buf.length / 1024).toFixed(0)} KB`;
  },
};
