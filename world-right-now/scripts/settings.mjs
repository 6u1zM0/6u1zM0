// Private settings for the streaming laptop, kept in stream-settings.json
// (never committed: see .gitignore). Environment variables override the file.
//
//   {
//     "youtubeApiKey": "AIza...",                // YouTube Data API v3 key
//     "youtubeChannel": "@TheWorldRightNowLive"  // handle or channel id (UC...)
//   }
import { readFile } from 'node:fs/promises';
import { abs } from './lib.mjs';

export async function loadSettings() {
  let file = {};
  try {
    file = JSON.parse(await readFile(abs('stream-settings.json'), 'utf8'));
  } catch {
    /* no file yet */
  }
  return {
    youtubeApiKey: process.env.YT_API_KEY || file.youtubeApiKey || '',
    youtubeChannel: process.env.YT_CHANNEL || file.youtubeChannel || '',
    youtubeVideoId: process.env.YT_VIDEO_ID || file.youtubeVideoId || '', // optional fixed video
  };
}
