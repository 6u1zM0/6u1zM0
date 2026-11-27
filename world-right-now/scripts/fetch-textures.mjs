// Downloads the NASA Blue Marble (day) and Black Marble (night) textures into
// public/textures/. Run once; the files are committed so hosting needs no fetch.
// The night texture is downsized with ImageMagick (`magick` or `convert`) or
// macOS `sips` if available; otherwise the smaller fallback image is used.
import { mkdir, writeFile, stat, rename, unlink } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOURCES } from '../src/config.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const force = process.argv.includes('--force');

async function exists(p) {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

async function download(url, file) {
  console.log(`  downloading ${url}`);
  const res = await fetch(url, { signal: AbortSignal.timeout(10 * 60 * 1000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, buf);
  console.log(`  ${(buf.length / 1e6).toFixed(1)} MB`);
}

function tryResize(src, dst, maxWidth) {
  const attempts = [
    ['magick', [src, '-resize', `${maxWidth}x>`, '-quality', '88', dst]],
    ['convert', [src, '-resize', `${maxWidth}x>`, '-quality', '88', dst]],
    ['sips', ['--resampleWidth', String(maxWidth), src, '--out', dst]],
  ];
  for (const [cmd, args] of attempts) {
    try {
      execFileSync(cmd, args, { stdio: 'ignore' });
      return true;
    } catch {
      /* try next tool */
    }
  }
  return false;
}

async function main() {
  const day = SOURCES.dayTexture;
  const dayFile = join(ROOT, day.localFile);
  if (force || !(await exists(dayFile))) {
    console.log('Day texture (Blue Marble):');
    try {
      await download(day.url, dayFile);
    } catch (err) {
      console.warn('  ' + err.message + ' — trying NASA GIBS instead');
      await download(day.gibsUrl, dayFile);
    }
  } else console.log('Day texture already present.');

  const night = SOURCES.nightTexture;
  const nightFile = join(ROOT, night.localFile);
  if (force || !(await exists(nightFile))) {
    console.log('Night texture (Black Marble):');
    const raw = nightFile + '.raw.jpg';
    let ok = false;
    try {
      await download(night.url, raw);
      ok = tryResize(raw, nightFile, night.maxWidth);
      if (!ok) console.log('  no image resizer found, using the smaller fallback image instead');
    } catch (err) {
      console.warn('  ' + err.message);
    }
    if (await exists(raw)) await unlink(raw);
    if (!ok) {
      try {
        await download(night.gibsUrl, nightFile);
      } catch (err) {
        console.warn('  ' + err.message + ' — trying the small version');
        await download(night.fallbackUrl, nightFile);
      }
    }
  } else console.log('Night texture already present.');
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
