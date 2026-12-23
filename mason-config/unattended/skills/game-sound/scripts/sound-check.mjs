#!/usr/bin/env node
// Measure a sound and draw it, for checking audio without hearing it.
//
// Usage: node sound-check.mjs <audio file> [picture.png]
import { spawnSync } from "node:child_process";

const [file, picture] = process.argv.slice(2);
if (!file) { console.error("Usage: node sound-check.mjs <audio file> [picture.png]"); process.exit(1); }

function ffmpeg(args, encoding) {
  const result = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", ...args], { encoding, maxBuffer: 2 ** 30 });
  if (result.status !== 0) { console.error(`ffmpeg failed: ${result.stderr ?? result.error}`); process.exit(1); }
  return result;
}

const RATE = 48000;
const db = (x) => (x > 0 ? (20 * Math.log10(x)).toFixed(1) : "-inf");
const raw = ffmpeg(["-v", "error", "-i", file, "-ac", "1", "-ar", String(RATE), "-f", "f32le", "-"], "buffer").stdout;
const samples = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length - (raw.length % 4)));
if (!samples.length) { console.error("The file has no audio."); process.exit(1); }

let peak = 0, sum = 0, clipped = 0, first = -1, last = -1;
samples.forEach((value, i) => {
  const size = Math.abs(value);
  if (size > peak) peak = size;
  if (size >= 0.999) clipped++;
  if (size > 0.003) { if (first < 0) first = i; last = i; }
  sum += value;
});
const rms = (from, to) => {
  let total = 0;
  for (let i = from; i < to; i++) total += samples[i] ** 2;
  return Math.sqrt(total / Math.max(1, to - from));
};
const log = ffmpeg(["-i", file, "-af", "ebur128", "-f", "null", "-"], "utf8").stderr;
const edge = Math.min(RATE / 10, samples.length >> 1);
const seconds = (count) => (count / RATE).toFixed(2);

console.log(`length           ${seconds(samples.length)} s, ${log.match(/Audio: .*?(\d+ Hz, [^,]+)/)?.[1]}`);
console.log(`loudness         ${log.match(/Integrated loudness:\s+I:\s+(\S+) LUFS/)?.[1]} LUFS (-70 means too short or quiet to measure)`);
console.log(`peak             ${db(peak)} dB, ${clipped} clipped samples`);
console.log(`silence          ${first < 0 ? "all of it" : `${seconds(first)} s before, ${seconds(samples.length - 1 - last)} s after`}`);
console.log(`DC offset        ${(sum / samples.length).toFixed(4)}`);
console.log(`loop seam        jump ${Math.abs(samples[0] - samples.at(-1)).toFixed(3)}, level ${db(rms(0, edge))} dB at the start, ${db(rms(samples.length - edge, samples.length))} dB at the end`);

if (picture) {
  ffmpeg(["-v", "error", "-y", "-i", file, "-filter_complex",
    "[0:a]aformat=channel_layouts=mono,asplit[a][b];[a]showwavespic=s=1200x240:colors=white[w];[b]showspectrumpic=s=1200x400:legend=0:scale=log[s];[w][s]vstack",
    "-frames:v", "1", "-update", "1", picture], "utf8");
  console.log(`picture          ${picture}: waveform above, spectrogram below (low notes at the bottom)`);
}
