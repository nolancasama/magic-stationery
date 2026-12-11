// Letter sounds for My Alphabet Book come from Open Letter Sounds (CC0 1.0, no attribution required):
// https://github.com/purplecomputerorg/openlettersounds — sounds/en-us/marin/a.wav … z.wav, every clip reviewed
// by a person. Usage (macOS, uses afconvert):
//   node scripts/phonics-audio.mjs <folder with a.wav … z.wav>
// Each clip gets 150 ms of silence in front (a browser can drop the first milliseconds of a clip, which used to
// swallow most of a stop consonant) and 100 ms behind, then becomes public/audio/phonics/<letter>.m4a.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");
const source = process.argv[2];
if (!source) throw new Error("Usage: node scripts/phonics-audio.mjs <folder with a.wav … z.wav from Open Letter Sounds>");
if (process.platform !== "darwin") throw new Error("Converting the clips uses macOS afconvert");
const out = fileURLToPath(new URL("../public/audio/phonics/", import.meta.url));

/** Pad a mono 16-bit PCM WAV with silence at both ends. */
function pad(input, output, letter) {
  const wave = readFileSync(input);
  if (wave.toString("ascii", 0, 4) !== "RIFF" || wave.toString("ascii", 8, 12) !== "WAVE") throw new Error(`${letter}.wav is not a WAV file`);
  let format = null;
  for (let chunk = 12; chunk + 8 <= wave.length;) {
    const id = wave.toString("ascii", chunk, chunk + 4);
    const size = wave.readUInt32LE(chunk + 4);
    const start = chunk + 8;
    if (id === "fmt ") format = { channels: wave.readUInt16LE(start + 2), rate: wave.readUInt32LE(start + 4), bits: wave.readUInt16LE(start + 14) };
    if (id === "data") {
      if (!format || format.channels !== 1 || format.bits !== 16) throw new Error(`${letter}.wav must be mono 16-bit PCM`);
      const before = Buffer.alloc(Math.round(format.rate * 0.15) * 2), after = Buffer.alloc(Math.round(format.rate * 0.1) * 2);
      const data = Buffer.concat([before, wave.subarray(start, start + size), after]);
      const head = Buffer.alloc(44);
      head.write("RIFF", 0, "ascii"); head.writeUInt32LE(36 + data.length, 4); head.write("WAVE", 8, "ascii");
      head.write("fmt ", 12, "ascii"); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
      head.writeUInt32LE(format.rate, 24); head.writeUInt32LE(format.rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
      head.write("data", 36, "ascii"); head.writeUInt32LE(data.length, 40);
      writeFileSync(output, Buffer.concat([head, data]));
      return;
    }
    chunk = start + size + (size % 2);
  }
  throw new Error(`${letter}.wav has no data chunk`);
}

const work = mkdtempSync(join(tmpdir(), "ms-phonics-"));
try {
  for (const letter of LETTERS) {
    const padded = join(work, `${letter}.wav`);
    pad(resolve(source, `${letter}.wav`), padded, letter);
    execFileSync("afconvert", ["-f", "m4af", "-d", "aac ", "-c", "1", "-b", "48000", padded, join(work, `${letter}.m4a`)]);
  }
  // Copy only after all 26 clips converted.
  mkdirSync(out, { recursive: true });
  for (const letter of LETTERS) copyFileSync(join(work, `${letter}.m4a`), join(out, `${letter}.m4a`));
  console.log(`Converted 26 Open Letter Sounds clips into ${out}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
