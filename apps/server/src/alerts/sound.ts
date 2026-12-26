import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Tone } from '@om/shared';
import { SOUNDS } from '../paths.ts';

/** 成功返回空字符串，失败返回原因 */
export type Play = (tone: Tone, seconds: number, stop?: AbortSignal, volume?: number) => Promise<string>;
/** stop 停掉正在放的和排队的 */
export type Speaker = Play & { stop: () => void };

const RATE = 22_050;
type Spoken = 'male' | 'female';
/** 每个声音在第 t 秒的样子，-1 到 1 */
const strike = (t: number, f: number, fade: number) => t < 0 ? 0 : Math.min(1, t * 400) * Math.exp(-t * fade) * (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(4 * Math.PI * f * t)) / 1.35;
const SHAPES: Record<Exclude<Tone, Spoken>, (t: number) => number> = {
  // 两个音，一秒一遍
  chime: t => { const u = t % 1; return (strike(u, 880, 7) + strike(u - 0.22, 660, 6)) * 0.7; },
  // 连着敲
  bell: t => strike(t % 0.5, 1320, 9),
  // 高低来回
  alarm: t => { const u = t % 0.5; return Math.sin(2 * Math.PI * (u < 0.25 ? 960 : 720) * t) * 0.7 * Math.min(1, (u % 0.25) * 200, (0.25 - u % 0.25) * 200); },
};
const VOICE = 48_000;
/** 真人念的 Attention，一遍一遍接起来，中间停一下。只放得下整遍，剩下的空着；seconds 是 0 就念一遍。素材来源见 assets/来源.md */
export function voice(who: Spoken, seconds: number): Buffer {
  const file = readFileSync(join(SOUNDS, `attention-${who}.wav`)), one = file.subarray(44), step = one.length + VOICE * 0.3 * 2;
  const size = Math.max(one.length, VOICE * seconds * 2), b = Buffer.alloc(44 + size); file.copy(b, 0, 0, 44); b.writeUInt32LE(36 + size, 4); b.writeUInt32LE(size, 40);
  for (let at = 0; at + one.length <= size; at += step) one.copy(b, 44 + at);
  return b;
}
/** 现做一段声音文件，正好这么多秒 */
export function wave(tone: Exclude<Tone, Spoken>, seconds: number): Buffer {
  const n = Math.round(RATE * seconds), b = Buffer.alloc(44 + n * 2), shape = SHAPES[tone];
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  // 结尾压下去，免得“啪”一声
  for (let i = 0; i < n; i++) { const t = i / RATE; b.writeInt16LE(Math.round(shape(t) * Math.min(1, (seconds - t) * 50) * 0.6 * 32767), 44 + i * 2); }
  return b;
}

/** 按音量调小，0 到 100。耳朵对小声更敏感，所以按平方算 */
export function loud(b: Buffer, volume: number): Buffer { if (volume >= 100) return b; const by = (volume / 100) ** 2, out = Buffer.from(b); for (let i = 44; i + 1 < out.length; i += 2) out.writeInt16LE(Math.round(out.readInt16LE(i) * by), i); return out; }

const WAVE = `$ErrorActionPreference='Stop';(New-Object System.Media.SoundPlayer $env:OM_WAVE).PlaySync()`;
export function run(script: string, env: Record<string, string>, stop?: AbortSignal): Promise<string> {
  return new Promise(done => {
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { windowsHide: true, stdio: 'ignore', timeout: 80_000, ...(stop && { signal: stop }), env: { ...process.env, OM_WAVE: '', ...env } });
    p.on('error', e => done(stop?.aborted ? '' : `声音没有放出来：${e.message}`));
    p.on('close', code => done(code === 0 || stop?.aborted ? '' : '声音没有放出来，请检查电脑的声音设备'));
  });
}

/** level 是现在的音量，试听时可以另外指定 */
export const player = (level: () => number): Play => async (tone, seconds, stop, volume = level()) => {
  if (volume <= 0) return '';
  if (process.platform !== 'win32') return '提示音目前只支持 Windows';
  const dir = join(tmpdir(), 'openmarket-sounds'), file = join(dir, `${tone}-${seconds}${tone === 'female' ? '-2' : ''}${volume < 100 ? `-v${volume}` : ''}.wav`);
  // 女声换过一次素材，文件名也换，免得放出以前存的
  try { if (!existsSync(file)) { mkdirSync(dir, { recursive: true }); writeFileSync(file, loud(tone === 'male' || tone === 'female' ? voice(tone, seconds) : wave(tone, seconds || 1), volume)); } } catch (e) { return `声音没有放出来：${(e as Error).message}`; }
  return run(WAVE, { OM_WAVE: file }, stop);
};
/** 一个一个放。几条提醒同时触发时最多排两个，免得响个没完 */
export function speaker(one: Play = player(() => 100)): Speaker {
  let last: Promise<unknown> = Promise.resolve(), waiting = 0, turn = new AbortController();
  const say: Play = (tone, seconds, _stop, volume) => {
    if (waiting >= 2) return Promise.resolve('');
    waiting++; const { signal } = turn, next = last.then(() => signal.aborted ? '' : one(tone, seconds, signal, volume)).finally(() => { waiting--; });
    last = next.catch(() => {}); return next;
  };
  return Object.assign(say, { stop: () => { turn.abort(); turn = new AbortController(); } });
}
