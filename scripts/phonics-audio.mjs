// Run with Node on macOS. Each phoneme is rendered offline from IPA with AVSpeechSynthesizer
// (scripts/phonics-ipa.swift); `say`'s [[inpt PHON]] mode is ignored on macOS 26.
// PHONICS_VOICE can name an installed voice identifier (default: the system en-US voice).
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// IPA per letter: short vowels, stops without an added vowel, Q as /kw/, X as /ks/.
const phonemes = {
  a: "æ", b: "b", c: "k", d: "d", e: "ɛ", f: "f", g: "g",
  h: "h", i: "ɪ", j: "dʒ", k: "k", l: "l", m: "m", n: "n",
  o: "ɑ", p: "p", q: "kw", r: "r", s: "s", t: "t", u: "ʌ",
  v: "v", w: "w", x: "ks", y: "j", z: "z",
};

const sampleRate = 22050;
const voice = process.env.PHONICS_VOICE ?? "";
const out = fileURLToPath(new URL("../public/audio/phonics/", import.meta.url));

/** Trim silence in afconvert's mono 16-bit WAV, keeping 25 ms at each edge. */
function trimWave(path, letter) {
  const wave = readFileSync(path);
  for (let chunk = 12; chunk + 8 <= wave.length;) {
    const size = wave.readUInt32LE(chunk + 4);
    const start = chunk + 8;
    if (wave.toString("ascii", chunk, chunk + 4) !== "data") {
      chunk = start + size + (size % 2);
      continue;
    }

    const end = start + size;
    let first = end;
    let last = start;
    for (let sample = start; sample + 1 < end; sample += 2) {
      if (Math.abs(wave.readInt16LE(sample)) < 24) continue;
      first = Math.min(first, sample);
      last = sample + 2;
    }
    if (first >= last) throw new Error(`the voice produced no audible samples for ${letter.toUpperCase()} (voice: ${voice})`);

    const margin = Math.round(sampleRate * 0.025) * 2;
    const kept = wave.subarray(Math.max(start, first - margin), Math.min(end, last + margin));
    const trimmed = Buffer.concat([wave.subarray(0, start), kept]);
    trimmed.writeUInt32LE(trimmed.length - 8, 4);
    trimmed.writeUInt32LE(kept.length, chunk + 4);
    writeFileSync(path, trimmed);
    return;
  }
  throw new Error(`afconvert did not produce a PCM data chunk for ${letter.toUpperCase()}`);
}

if (process.platform !== "darwin") throw new Error("Generating phonics clips requires macOS say and afconvert");

const work = mkdtempSync(join(tmpdir(), "ms-phonics-"));
try {
  const renderer = join(work, "phonics-ipa");
  execFileSync("swiftc", ["-O", "-o", renderer, fileURLToPath(new URL("./phonics-ipa.swift", import.meta.url))]);
  for (const [letter, phoneme] of Object.entries(phonemes)) {
    const raw = join(work, `${letter}.caf`);
    const wave = join(work, `${letter}.wav`);
    const clip = join(work, `${letter}.m4a`);
    execFileSync(renderer, [phoneme, raw, ...(voice ? [voice] : [])]);
    execFileSync("afconvert", ["-f", "WAVE", "-d", `LEI16@${sampleRate}`, "-c", "1", raw, wave]);
    trimWave(wave, letter);
    execFileSync("afconvert", ["-f", "m4af", "-d", "aac ", "-c", "1", "-b", "48000", "--no-filler", wave, clip]);
    if (statSync(clip).size >= 15_000) console.warn(`${letter}.m4a is at least 15 kB. Check the clip length.`);
  }

  // Copy only after all 26 clips were generated successfully.
  mkdirSync(out, { recursive: true });
  for (const letter of Object.keys(phonemes)) {
    const filename = `${letter}.m4a`;
    copyFileSync(join(work, filename), join(out, filename));
  }
  console.log(`Generated 26 phonics clips in ${out}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
