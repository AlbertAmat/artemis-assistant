// Finds a song with yt-dlp and, once confirmed, saves it into the Nextcloud music folder.
// yt-dlp runs without a shell, and the spoken text only ever travels as a search term.
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { request } from '../http.js';
import { messages } from '../i18n.js';
import { notifyConfirmation } from '../notify.js';

const MAX_SECONDS = 900;
const CLIP_SECONDS = 20;
const COMMON = ['--ignore-config', '--no-warnings', '--js-runtimes', 'node'];
const exec = promisify(execFile);

export const safeName = (title) => String(title).replace(/[\\/:*?"<>|\p{C}]/gu, ' ').replace(/\s+/g, ' ').replace(/^[. ]+/, '').slice(0, 120).trim() || 'song';
const length = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export function songTools(config, { confirmations, fetchFn, tell, player, publish, speakerOnline, preview = {}, run = exec }) {
  const nc = config.nextcloud ?? {};
  if (!nc.url || !nc.user || !nc.password || !nc.musicFolder) return [];
  const say = messages(config.speech?.language);
  const headers = { Authorization: `Basic ${Buffer.from(`${nc.user}:${nc.password}`).toString('base64')}` };
  const folders = nc.musicFolder.split('/').map((f) => f.trim()).filter((f) => f && f !== '.' && f !== '..');

  const dav = (url, options) => request(url, { redirect: 'error', signal: AbortSignal.timeout(120000), ...options }, fetchFn);

  async function upload(name, data) {
    let url = `${nc.url}/remote.php/dav/files/${encodeURIComponent(nc.user)}`;
    for (const folder of folders) {
      url += `/${encodeURIComponent(folder)}`;
      // 405: it is already there.
      await dav(url, { method: 'MKCOL', headers }).catch((err) => { if (!/HTTP 405/.test(err.message)) throw err; });
    }
    // Never overwrites a file.
    await dav(`${url}/${encodeURIComponent(name)}`, { method: 'PUT', headers: { ...headers, 'Content-Type': 'audio/mp4', 'If-None-Match': '*' }, body: data })
      .catch((err) => { throw /HTTP 412/.test(err.message) ? new Error(say.songExists) : err; });
  }

  let offered = null; // the song waiting for a yes: { song, id }

  /** Plays a piece from the middle on the speaker. Nothing is kept: the clip lives in memory for minutes. */
  async function playClip(song) {
    const dir = await mkdtemp(join(tmpdir(), 'clip-'));
    try {
      const from = Math.max(0, Math.floor(song.duration / 2 - CLIP_SECONDS / 2));
      const source = join(dir, 'clip.m4a'), clip = join(dir, 'clip.wav');
      await run('yt-dlp', [...COMMON, '--no-playlist', '-f', 'bestaudio[ext=m4a]', '--download-sections', `*${from}-${from + CLIP_SECONDS}`, '-o', source,
        '--', `https://www.youtube.com/watch?v=${song.id}`], { timeout: 90000 });
      // The speaker takes WAV.
      await run('ffmpeg', ['-loglevel', 'error', '-i', source, '-t', String(CLIP_SECONDS), '-ac', '1', '-ar', '44100', clip], { timeout: 60000 });
      player.play([publish(await readFile(clip))], safeName(song.title));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  async function download(song) {
    const dir = await mkdtemp(join(tmpdir(), 'song-'));
    try {
      const file = join(dir, 'song.m4a');
      await run('yt-dlp', [...COMMON, '--no-playlist', '-f', 'bestaudio[ext=m4a]', '--max-filesize', '60M', '-o', file,
        '--', `https://www.youtube.com/watch?v=${song.id}`], { timeout: 300000 });
      await upload(`${safeName(song.title)}.m4a`, await readFile(file));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  const previewTool = {
    name: 'preview_song',
    description: 'Plays 20 seconds of the song that is waiting to be downloaded, to check it is the right one',
    parameters: { type: 'object', properties: {} },
    async run() {
      const pending = confirmations.current();
      if (!offered || pending?.id !== offered.id) return { final: say.noSongPending };
      if (!speakerOnline?.()) return { final: say.echoOffline };
      pending.expires = confirmations.now() + confirmations.ttlMs; // time to listen and answer
      // While it sounds the microphone must not open by itself, or it would hear the song.
      preview.until = Date.now() + (CLIP_SECONDS + 20) * 1000;
      playClip(offered.song).catch((err) => tell(say.previewFailed(String(err.stderr || err.message).trim().split('\n').pop().slice(0, 160))));
      return { final: say.previewing };
    },
  };

  return [{
    name: 'download_song',
    description: 'Searches for a song and asks to confirm saving it into Nextcloud',
    untrusted: true,
    parameters: { type: 'object', required: ['query'], properties: { query: { type: 'string' } } },
    async run({ query } = {}) {
      const wanted = String(query ?? '').trim().slice(0, 200);
      if (!wanted) return say.missingName;
      const { stdout } = await run('yt-dlp', [...COMMON, '--flat-playlist', '--print', '%(.{id,title,duration})j', '--', `ytsearch5:${wanted}`], { timeout: 60000 });
      const song = stdout.split('\n').filter(Boolean).map((line) => JSON.parse(line))
        .find((s) => /^[\w-]{11}$/.test(s.id) && s.duration > 0 && s.duration <= MAX_SECONDS);
      if (!song) return { final: say.notFound };
      const title = safeName(song.title);
      const summary = say.songSummary(title, length(song.duration));
      const pending = confirmations.create(summary, async () => {
        // It takes a while: the result is announced when it ends.
        download(song).then(
          () => tell(say.songSaved(title, folders.join('/'))),
          (err) => tell(say.songFailed(title, String(err.stderr || err.message).trim().split('\n').pop().slice(0, 160))),
        ).catch(() => {});
      });
      const sent = await notifyConfirmation(config, pending, fetchFn).catch(() => false);
      offered = { song, id: pending.id };
      return { final: `${say.askDownload(summary, sent)}${player && speakerOnline?.() ? ` ${say.previewHint}` : ''}` };
    },
  }, ...(player && publish ? [previewTool] : [])];
}
