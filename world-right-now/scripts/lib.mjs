// Shared helpers for the Node data scripts.
import { mkdir, rename, stat, writeFile, copyFile } from 'node:fs/promises';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const abs = (p) => join(ROOT, p);
const UA = 'the-world-right-now/0.2 (ambient globe stream)';

export async function ageMinutes(file) {
  try {
    const s = await stat(abs(file));
    return (Date.now() - s.mtimeMs) / 60000;
  } catch {
    return Infinity;
  }
}

export async function fetchWithTimeout(url, { timeoutMs = 60000, ...opts } = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: { 'User-Agent': UA, ...(opts.headers || {}) },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url.split('?')[0]}`);
  return res;
}

export async function fetchJson(url, opts) {
  return (await fetchWithTimeout(url, opts)).json();
}

/**
 * Atomically writes public/… files (tmp + rename) and mirrors them into dist/
 * when a production build exists, so `npm run preview` serves fresh data too.
 */
export async function writeAtomic(file, data) {
  const target = abs(file);
  await mkdir(dirname(target), { recursive: true });
  const tmp = target + '.tmp';
  await writeFile(tmp, data);
  await rename(tmp, target);
  const rel = relative(abs('public'), target);
  if (!rel.startsWith('..')) {
    const distCopy = join(ROOT, 'dist', rel);
    try {
      await stat(join(ROOT, 'dist'));
      await mkdir(dirname(distCopy), { recursive: true });
      await copyFile(target, distCopy);
    } catch {
      /* no build yet */
    }
  }
}
