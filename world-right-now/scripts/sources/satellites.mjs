import { SOURCES } from '../../src/config.js';
import { refreshSatellitesIfStale } from '../fetch-satellites.mjs';

export const satellites = {
  name: 'satellites',
  file: SOURCES.satellites.localFile,
  everyMinutes: SOURCES.satellites.minFetchIntervalHours * 60,
  retryMinutes: 60, // be extra polite with CelesTrak after a failure
  async run() {
    const ok = await refreshSatellitesIfStale({ force: true, quiet: true });
    if (!ok) throw new Error('CelesTrak fetch failed');
    return 'updated';
  },
};
