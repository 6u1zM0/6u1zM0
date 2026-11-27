// Real wind: runs scripts/fetch_wind.py (ECMWF open data) and writes
// public/data/wind.json. The page switches from the synthetic field to this
// file automatically. Needs Python with eccodes: `npm run setup:wind`.
import { execFile } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { SOURCES } from '../../src/config.js';
import { abs, writeAtomic } from '../lib.mjs';

async function pythonPath() {
  for (const p of ['.venv/bin/python', '.venv/Scripts/python.exe']) {
    try {
      await stat(abs(p));
      return abs(p);
    } catch {
      /* next */
    }
  }
  return null;
}

export const wind = {
  name: 'wind',
  file: SOURCES.wind.localFile,
  // check hourly; a new ECMWF run (every 6 h) is only downloaded when it exists
  everyMinutes: 60,
  async run() {
    const py = await pythonPath();
    if (!py) throw new Error('Python not set up: run `npm run setup:wind` once');
    let have = '';
    try {
      have = JSON.parse(await readFile(abs(this.file), 'utf8')).refTime || '';
    } catch {
      /* first run */
    }
    const out = await new Promise((resolve, reject) => {
      execFile(py, [abs('scripts/fetch_wind.py'), '--have', have], { maxBuffer: 64 * 1024 * 1024, timeout: 300000 }, (err, stdout, stderr) =>
        err ? reject(new Error((stderr || err.message).trim().split('\n').pop())) : resolve(stdout),
      );
    });
    const j = JSON.parse(out);
    if (j.unchanged) {
      // touch the file so the hourly check isn't repeated every minute
      await writeAtomic(this.file, await readFile(abs(this.file)));
      return `run ${j.unchanged} already on disk`;
    }
    if (!j.nx || j.u.length !== j.nx * j.ny) throw new Error('bad wind grid');
    await writeAtomic(this.file, out);
    return `ECMWF run ${j.refTime}, ${j.nx}×${j.ny}`;
  },
};
