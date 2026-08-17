import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const root = "/work";
const assetRoot = path.join(root, "assets");

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function writeJson(file, value) {
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
}

function writeWav(file, sampleRate, left, right = left) {
  ensureDir(path.dirname(file));
  const channels = 2;
  const bitsPerSample = 16;
  const blockAlign = channels * bitsPerSample / 8;
  const byteRate = sampleRate * blockAlign;
  const dataSize = left.length * blockAlign;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(channels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(byteRate, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);
  let offset = 44;
  for (let i = 0; i < left.length; i += 1) {
    buffer.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(left[i] * 32767))), offset);
    buffer.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(right[i] * 32767))), offset + 2);
    offset += 4;
  }
  fs.writeFileSync(file, buffer);
}

function makeEnvelope(len, attack, decay) {
  return (t) => {
    if (t < attack) return t / attack;
    if (t > len - decay) return Math.max(0, (len - t) / decay);
    return 1;
  };
}

function synthTone({ seconds, sampleRate = 44100, freqs, noise = 0, attack = 0.005, decay = 0.08, wobble = 0, gain = 0.6 }) {
  const length = Math.floor(seconds * sampleRate);
  const env = makeEnvelope(seconds, attack, decay);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    const amp = env(t) * gain;
    let sample = 0;
    for (const freq of freqs) {
      const mod = wobble ? Math.sin(t * wobble * Math.PI * 2) * 0.01 * freq : 0;
      sample += Math.sin((freq + mod) * t * Math.PI * 2);
    }
    sample /= freqs.length;
    sample += (Math.random() * 2 - 1) * noise;
    left[i] = sample * amp;
    right[i] = sample * amp * (0.95 + 0.05 * Math.sin(t * 5));
  }
  return { sampleRate, left, right };
}

function mix(tracks) {
  const sampleRate = tracks[0].sampleRate;
  const length = Math.max(...tracks.map((t) => t.left.length));
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (const track of tracks) {
    for (let i = 0; i < track.left.length; i += 1) {
      left[i] += track.left[i];
      right[i] += track.right[i];
    }
  }
  for (let i = 0; i < length; i += 1) {
    left[i] = Math.max(-1, Math.min(1, left[i]));
    right[i] = Math.max(-1, Math.min(1, right[i]));
  }
  return { sampleRate, left, right };
}

function noteToMidi(note) {
  const map = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const match = note.match(/^([A-G])([b#]?)(\d)$/);
  if (!match) throw new Error(`bad note ${note}`);
  const [, n, accidental, oct] = match;
  let midi = map[n] + (Number(oct) + 1) * 12;
  if (accidental === "#") midi += 1;
  if (accidental === "b") midi -= 1;
  return midi;
}

function vlq(value) {
  const bytes = [value & 0x7f];
  value >>= 7;
  while (value > 0) {
    bytes.unshift((value & 0x7f) | 0x80);
    value >>= 7;
  }
  return Buffer.from(bytes);
}

function writeMidi(file, bpm, notes) {
  ensureDir(path.dirname(file));
  const ppq = 480;
  const events = [];
  const push = (delta, bytes) => {
    events.push(vlq(delta));
    events.push(Buffer.from(bytes));
  };
  const mpqn = Math.round(60000000 / bpm);
  push(0, [0xff, 0x51, 0x03, (mpqn >> 16) & 0xff, (mpqn >> 8) & 0xff, mpqn & 0xff]);
  push(0, [0xc0, 81]);
  let cursor = 0;
  const ordered = notes.flatMap((n) => ([
    { t: n.t, on: true, note: n.note, vel: n.vel ?? 100 },
    { t: n.t + n.dur, on: false, note: n.note, vel: 0 },
  ])).sort((a, b) => a.t - b.t || Number(a.on) - Number(b.on));
  for (const event of ordered) {
    const tick = Math.round(event.t * ppq);
    push(Math.max(0, tick - cursor), [event.on ? 0x90 : 0x80, noteToMidi(event.note), event.on ? event.vel : 0]);
    cursor = tick;
  }
  push(ppq, [0xff, 0x2f, 0x00]);
  const track = Buffer.concat(events);
  const header = Buffer.alloc(14);
  header.write("MThd", 0);
  header.writeUInt32BE(6, 4);
  header.writeUInt16BE(0, 8);
  header.writeUInt16BE(1, 10);
  header.writeUInt16BE(ppq, 12);
  const trackHeader = Buffer.alloc(8);
  trackHeader.write("MTrk", 0);
  trackHeader.writeUInt32BE(track.length, 4);
  fs.writeFileSync(file, Buffer.concat([header, trackHeader, track]));
}

async function generateImages() {
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 64, height: 64 } });
  await page.setContent("<html><body style='margin:0;background:#000'></body></html>");

  const componentTypes = [
    ["capacitor", "#6fbfff", "cap"],
    ["coil", "#8fc1ff", "coil"],
    ["emitter", "#9fe8ff", "emit"],
    ["arcnode", "#8b8cff", "ring"],
    ["discharge", "#ffd58a", "rig"],
    ["choke", "#66d9e8", "choke"],
    ["rectifier", "#ff6b3d", "rect"],
    ["regulator", "#b6e05a", "reg"],
  ];
  const comboNames = [
    "fusecluster", "staticweb", "slagdriver", "corroder", "ionprism", "forkarray",
    "nullcore", "rupturenode", "blightcoil", "reactorpile", "auroralance", "singularity",
  ];
  const loadTypes = ["mote", "spark", "slug", "cluster", "filament", "dynamo", "overload"];

  const spriteJobs = [];
  spriteJobs.push({ path: "board/yard_tile.png", kind: "yard", w: 20, h: 20 });
  spriteJobs.push({ path: "board/entry.png", kind: "entry", w: 40, h: 40 });
  spriteJobs.push({ path: "board/collector.png", kind: "collector", w: 40, h: 40 });
  spriteJobs.push({ path: "board/waypoint.png", kind: "waypoint", w: 20, h: 20 });
  spriteJobs.push({ path: "board/housing.png", kind: "housing", w: 160, h: 140 });
  spriteJobs.push({ path: "components/blocker.png", kind: "blocker", w: 40, h: 40 });
  spriteJobs.push({ path: "projectiles/combo.png", kind: "projectile", w: 24, h: 12, color: "#ffe9a8" });
  for (const proj of [
    ["capacitor", "#bfe7ff"],
    ["emitter", "#9ef6ff"],
    ["discharge", "#ffd58a"],
    ["choke", "#66d9e8"],
    ["rectifier", "#ff845d"],
  ]) {
    spriteJobs.push({ path: `projectiles/${proj[0]}.png`, kind: "projectile", w: 24, h: 12, color: proj[1] });
  }
  for (const [type, color, glyph] of componentTypes) {
    for (let quality = 1; quality <= 5; quality += 1) {
      spriteJobs.push({ path: `components/${type}_${quality}.png`, kind: "component", w: 40, h: 40, type, color, glyph, quality });
    }
  }
  comboNames.forEach((name, index) => spriteJobs.push({ path: `components/combos/${name}.png`, kind: "combo", w: 40, h: 40, color: ["#ffe9a8", "#ffb38f", "#a8f7ff", "#c6ff9f"][index % 4], glyph: name.slice(0, 2).toUpperCase() }));
  loadTypes.forEach((type, index) => spriteJobs.push({ path: `load/${type}.png`, kind: "load", w: type === "dynamo" || type === "overload" ? 34 : 24, h: type === "dynamo" || type === "overload" ? 34 : 24, type, index }));
  for (const [type, color] of componentTypes) {
    spriteJobs.push({ path: `icons/${type}.png`, kind: "icon", w: 20, h: 20, color });
  }
  spriteJobs.push({ path: "icons/charge.png", kind: "icon", w: 20, h: 20, color: "#ffe9a8" });
  spriteJobs.push({ path: "icons/integrity.png", kind: "icon", w: 20, h: 20, color: "#ff7f7f" });

  for (const type of ["mote", "spark", "slug", "cluster", "filament", "dynamo"]) {
    for (let frame = 0; frame < 4; frame += 1) {
      spriteJobs.push({ path: `animations/load/${type}_${frame}.png`, kind: "loadFrame", w: 24, h: 24, type, frame });
    }
  }
  for (const [type, color] of componentTypes) {
    for (let frame = 0; frame < 4; frame += 1) {
      spriteJobs.push({ path: `animations/components/${type}_${frame}.png`, kind: "towerFrame", w: 40, h: 40, type, color, frame });
    }
  }
  for (let frame = 0; frame < 4; frame += 1) {
    spriteJobs.push({ path: `animations/press/press_${frame}.png`, kind: "press", w: 64, h: 64, frame });
  }

  for (const job of spriteJobs) {
    const data = await page.evaluate((spec) => {
      const canvas = document.createElement("canvas");
      canvas.width = spec.w;
      canvas.height = spec.h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no canvas");
      ctx.imageSmoothingEnabled = false;

      const fillRoundRect = (x, y, w, h, r, color) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.fill();
      };

      const metallic = (color, q) => {
        const a = q / 5;
        ctx.fillStyle = "#1f2a30";
        ctx.fillRect(2, 2, spec.w - 4, spec.h - 4);
        fillRoundRect(4, 4, spec.w - 8, spec.h - 8, 6, `rgba(255,255,255,${0.06 + a * 0.08})`);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.strokeRect(5, 5, spec.w - 10, spec.h - 10);
      };

      if (spec.kind === "yard") {
        ctx.fillStyle = "#12181d";
        ctx.fillRect(0, 0, spec.w, spec.h);
        for (let i = 0; i < 10; i += 1) {
          ctx.fillStyle = `rgba(255,255,255,${0.02 + (i % 3) * 0.01})`;
          ctx.fillRect((i * 7) % spec.w, (i * 5) % spec.h, 3, 3);
        }
        ctx.strokeStyle = "rgba(140,170,190,0.08)";
        ctx.strokeRect(0, 0, spec.w, spec.h);
      } else if (spec.kind === "entry") {
        fillRoundRect(2, 8, 36, 24, 6, "#27343d");
        ctx.fillStyle = "#68d1ff";
        ctx.fillRect(6, 14, 28, 12);
        ctx.strokeStyle = "#ffe9a8";
        ctx.strokeRect(4, 10, 32, 20);
      } else if (spec.kind === "collector") {
        fillRoundRect(2, 6, 36, 28, 6, "#2d3539");
        ctx.fillStyle = "#ffcb4f";
        ctx.fillRect(8, 10, 24, 4);
        ctx.fillStyle = "#0d1114";
        ctx.fillRect(10, 18, 20, 10);
        ctx.strokeStyle = "#ffcb4f";
        ctx.strokeRect(6, 8, 28, 24);
      } else if (spec.kind === "waypoint") {
        ctx.fillStyle = "#2b3944";
        ctx.fillRect(4, 4, 12, 12);
        ctx.fillStyle = "#ffe9a8";
        ctx.fillRect(8, 2, 4, 16);
        ctx.fillRect(2, 8, 16, 4);
      } else if (spec.kind === "housing") {
        ctx.fillStyle = "#39434b";
        ctx.fillRect(0, 0, spec.w, spec.h);
        for (let x = 8; x < spec.w; x += 24) {
          ctx.fillStyle = "#4d5a63";
          ctx.fillRect(x, 10, 10, spec.h - 20);
        }
        ctx.strokeStyle = "#8ca0ad";
        ctx.strokeRect(1, 1, spec.w - 2, spec.h - 2);
      } else if (spec.kind === "blocker") {
        ctx.fillStyle = "#3a3f42";
        ctx.beginPath();
        ctx.arc(20, 20, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#50585d";
        ctx.fillRect(10, 9, 20, 22);
      } else if (spec.kind === "component") {
        metallic(spec.color, spec.quality);
        const glow = 0.12 + spec.quality * 0.12;
        ctx.fillStyle = `rgba(255,255,255,${glow})`;
        ctx.fillRect(8, 8, 24, 24);
        ctx.fillStyle = spec.color;
        if (spec.glyph === "cap") {
          ctx.fillRect(14, 11, 4, 18);
          ctx.fillRect(22, 11, 4, 18);
          ctx.fillRect(12, 17, 16, 4);
        } else if (spec.glyph === "coil") {
          for (let i = 0; i < 4; i += 1) ctx.strokeRect(10 + i * 5, 12, 3, 16);
        } else if (spec.glyph === "emit") {
          ctx.beginPath();
          ctx.arc(20, 20, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillRect(18, 6, 4, 28);
        } else if (spec.glyph === "ring") {
          ctx.lineWidth = 3;
          ctx.strokeStyle = spec.color;
          ctx.beginPath();
          ctx.arc(20, 20, 9, 0, Math.PI * 2);
          ctx.stroke();
        } else if (spec.glyph === "rig") {
          ctx.fillRect(10, 14, 20, 12);
          ctx.fillRect(28, 18, 6, 4);
        } else if (spec.glyph === "choke") {
          ctx.fillRect(11, 15, 18, 10);
          ctx.strokeStyle = spec.color;
          ctx.lineWidth = 2;
          ctx.strokeRect(8, 12, 24, 16);
        } else if (spec.glyph === "rect") {
          ctx.fillRect(12, 12, 16, 16);
          ctx.fillStyle = "#ffd2c3";
          ctx.fillRect(18, 8, 4, 24);
        } else if (spec.glyph === "reg") {
          ctx.lineWidth = 3;
          ctx.strokeStyle = spec.color;
          ctx.beginPath();
          ctx.arc(20, 20, 10, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = "#f8ffcf";
          ctx.fillRect(18, 10, 4, 20);
        }
        for (let i = 0; i < spec.quality; i += 1) {
          ctx.fillStyle = `rgba(255,255,255,${0.08 + i * 0.02})`;
          ctx.fillRect(4 + i * 2, 4, 2, 2);
        }
      } else if (spec.kind === "combo") {
        metallic(spec.color, 5);
        ctx.strokeStyle = "#ffe9a8";
        ctx.lineWidth = 2;
        ctx.strokeRect(6, 6, 28, 28);
        ctx.fillStyle = spec.color;
        ctx.font = "bold 12px monospace";
        ctx.fillText(spec.glyph, 11, 23);
        ctx.fillStyle = "#ffe9a8";
        ctx.fillRect(8, 27, 24, 4);
      } else if (spec.kind === "projectile") {
        ctx.fillStyle = spec.color;
        ctx.beginPath();
        ctx.moveTo(0, 6);
        ctx.lineTo(16, 0);
        ctx.lineTo(24, 6);
        ctx.lineTo(16, 12);
        ctx.closePath();
        ctx.fill();
      } else if (spec.kind === "load") {
        const colors = ["#81c4ff", "#a7ecff", "#ffcc6d", "#9ef5b8", "#d5b3ff", "#ff9e6d", "#ff66bf"];
        ctx.fillStyle = colors[spec.index];
        ctx.beginPath();
        ctx.arc(spec.w / 2, spec.h / 2, spec.w / 2 - 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#0d1114";
        ctx.fillRect(spec.w / 2 - 3, 5, 6, spec.h - 10);
        if (spec.type === "filament") {
          ctx.fillStyle = "#e8fbff";
          ctx.fillRect(2, spec.h / 2 - 1, spec.w - 4, 2);
        }
        if (spec.type === "dynamo" || spec.type === "overload") {
          ctx.strokeStyle = "#ffe9a8";
          ctx.lineWidth = 2;
          ctx.strokeRect(5, 5, spec.w - 10, spec.h - 10);
        }
      } else if (spec.kind === "icon") {
        ctx.fillStyle = spec.color;
        ctx.beginPath();
        ctx.arc(10, 10, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#0d1114";
        ctx.fillRect(8, 4, 4, 12);
      } else if (spec.kind === "loadFrame") {
        const phase = spec.frame / 4;
        ctx.fillStyle = spec.type === "filament" ? "#c4f7ff" : spec.type === "dynamo" ? "#ffba7a" : "#96d2ff";
        ctx.beginPath();
        ctx.arc(12, 12, 8 + Math.sin(phase * Math.PI * 2) * 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#0d1114";
        ctx.fillRect(10, 4, 4, 16);
      } else if (spec.kind === "towerFrame") {
        metallic(spec.color, 5);
        const glow = 10 + spec.frame * 3;
        ctx.fillStyle = spec.color;
        ctx.globalAlpha = 0.2 + spec.frame * 0.15;
        ctx.beginPath();
        ctx.arc(20, 20, glow / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillRect(16, 8, 8, 24);
      } else if (spec.kind === "press") {
        ctx.fillStyle = "#26343e";
        ctx.fillRect(8, 8, 48, 48);
        ctx.fillStyle = "#ffe9a8";
        ctx.fillRect(18, 12 + spec.frame * 5, 28, 10);
        ctx.fillStyle = "#7fd3ff";
        ctx.fillRect(20, 42, 24, 8);
      }

      return canvas.toDataURL("image/png");
    }, job);
    const file = path.join(assetRoot, job.path);
    ensureDir(path.dirname(file));
    fs.writeFileSync(file, Buffer.from(data.split(",")[1], "base64"));
  }

  await browser.close();
}

function generateParticles() {
  const systems = {
    build_spark: particleBurst("#fff5a8", "#68d1ff", 500, 20, 1.2),
    combine_flash: particleBurst("#ffffff", "#ffe9a8", 700, 28, 1.7),
    chain: particleBeam("#ffffff", "#7dbfff"),
    discharge_ring: particleRing("#bfe7ff", "#7f8dff"),
    impact: particleBurst("#ffffff", "#ffcf7a", 280, 16, 0.9),
    slow: particleBurst("#d9ffff", "#66d9e8", 420, 14, 0.7),
    burn: particleBurst("#ffd3b0", "#ff6b3d", 420, 18, 0.8),
    death: particleBurst("#ffffff", "#8fd8ff", 520, 26, 1.1),
    death_big: particleBurst("#ffffff", "#ffb36c", 800, 40, 1.9),
    leak: particleBurst("#ffe9a8", "#ff5252", 700, 30, 1.5),
  };
  for (const [name, system] of Object.entries(systems)) {
    writeJson(path.join(assetRoot, "fx", `${name}.json`), system);
  }
}

function particleBurst(from, to, durationMs, count, speed) {
  return {
    dimensions: 2,
    field: { width: 64, height: 64 },
    durationMs,
    fps: 24,
    loop: false,
    forces: { drag: 0.9, gravity: -0.1, turbulence: { amplitude: 0.4, scale: 0.08 } },
    emitters: [
      {
        name: "core",
        shape: "disc",
        position: [32, 32, 0],
        extent: { radius: 3, size: [0, 0, 0] },
        emission: { mode: "burst", count, atMs: 0 },
        lifetimeMs: durationMs * 0.9,
        lifetimeSpread: durationMs * 0.2,
        speed: 14 * speed,
        speedSpread: 4 * speed,
        direction: [0, 1, 0],
        coneAngle: 360,
        particle: {
          sizeCurve: { interp: "ease-out", from: 2.6, to: 0.25 },
          opacityCurve: { interp: "linear", from: 1, to: 0 },
          colorGradient: [{ color: from, at: 0 }, { color: to, at: 1 }],
          stretch: 2.2,
        },
      },
    ],
  };
}

function particleBeam(from, to) {
  return {
    dimensions: 2,
    field: { width: 64, height: 64 },
    durationMs: 220,
    fps: 24,
    loop: false,
    forces: { drag: 1.4, turbulence: { amplitude: 0.2, scale: 0.1 } },
    emitters: [
      {
        name: "beam",
        shape: "edge",
        position: [16, 32, 0],
        extent: { radius: 0, size: [32, 0, 0] },
        emission: { mode: "burst", count: 42, atMs: 0 },
        lifetimeMs: 150,
        lifetimeSpread: 60,
        speed: 4,
        speedSpread: 1,
        direction: [1, 0, 0],
        coneAngle: 18,
        particle: {
          sizeCurve: { interp: "linear", from: 2.4, to: 0.4 },
          opacityCurve: { interp: "linear", from: 1, to: 0.05 },
          colorGradient: [{ color: from, at: 0 }, { color: to, at: 1 }],
          stretch: 3.8,
        },
      },
    ],
  };
}

function particleRing(from, to) {
  return {
    dimensions: 2,
    field: { width: 96, height: 96 },
    durationMs: 420,
    fps: 24,
    loop: false,
    forces: { drag: 0.5 },
    emitters: [
      {
        name: "ring",
        shape: "disc",
        position: [48, 48, 0],
        extent: { radius: 4, size: [0, 0, 0] },
        emission: { mode: "burst", count: 42, atMs: 0 },
        lifetimeMs: 300,
        lifetimeSpread: 80,
        speed: 22,
        speedSpread: 3,
        direction: [0, 1, 0],
        coneAngle: 360,
        particle: {
          sizeCurve: { interp: "linear", from: 2.8, to: 0.3 },
          opacityCurve: { interp: "linear", from: 0.9, to: 0 },
          colorGradient: [{ color: from, at: 0 }, { color: to, at: 1 }],
          stretch: 1.7,
        },
      },
    ],
  };
}

function generateAudio() {
  const sfxDir = path.join(assetRoot, "audio", "sfx");
  const stamp = mix([
    synthTone({ seconds: 0.22, freqs: [110, 220], noise: 0.08, attack: 0.001, decay: 0.15, gain: 0.8 }),
    synthTone({ seconds: 0.14, freqs: [660], noise: 0.02, attack: 0.001, decay: 0.08, gain: 0.35 }),
  ]);
  const settle = synthTone({ seconds: 0.18, freqs: [80, 120], noise: 0.1, attack: 0.001, decay: 0.1, gain: 0.7 });
  const zap = synthTone({ seconds: 0.16, freqs: [420, 840], noise: 0.12, attack: 0.001, decay: 0.08, wobble: 24, gain: 0.6 });
  const zapFast = synthTone({ seconds: 0.08, freqs: [720, 1440], noise: 0.08, attack: 0.001, decay: 0.04, gain: 0.45 });
  const chain = mix([
    synthTone({ seconds: 0.22, freqs: [300, 450, 600], noise: 0.12, attack: 0.001, decay: 0.12, wobble: 16, gain: 0.55 }),
    synthTone({ seconds: 0.18, freqs: [1200], noise: 0.05, attack: 0.001, decay: 0.1, gain: 0.18 }),
  ]);
  const discharge = mix([
    synthTone({ seconds: 0.38, freqs: [70, 140, 280], noise: 0.18, attack: 0.001, decay: 0.28, wobble: 4, gain: 0.75 }),
    synthTone({ seconds: 0.22, freqs: [900], noise: 0.04, attack: 0.001, decay: 0.18, gain: 0.16 }),
  ]);
  const combine = mix([
    synthTone({ seconds: 0.45, freqs: [392, 523.25, 783.99], noise: 0.01, attack: 0.002, decay: 0.18, gain: 0.45 }),
    synthTone({ seconds: 0.3, freqs: [1046.5], noise: 0.01, attack: 0.001, decay: 0.16, gain: 0.18 }),
  ]);
  const kill = synthTone({ seconds: 0.15, freqs: [180, 90], noise: 0.15, attack: 0.001, decay: 0.08, gain: 0.6 });
  const alarm = mix([
    synthTone({ seconds: 0.55, freqs: [220, 330], noise: 0.08, attack: 0.01, decay: 0.16, wobble: 7, gain: 0.5 }),
    synthTone({ seconds: 0.55, freqs: [880], noise: 0.02, attack: 0.01, decay: 0.14, gain: 0.14 }),
  ]);

  writeWav(path.join(sfxDir, "stamp.wav"), stamp.sampleRate, stamp.left, stamp.right);
  writeWav(path.join(sfxDir, "settle.wav"), settle.sampleRate, settle.left, settle.right);
  writeWav(path.join(sfxDir, "zap.wav"), zap.sampleRate, zap.left, zap.right);
  writeWav(path.join(sfxDir, "zap_fast.wav"), zapFast.sampleRate, zapFast.left, zapFast.right);
  writeWav(path.join(sfxDir, "chain.wav"), chain.sampleRate, chain.left, chain.right);
  writeWav(path.join(sfxDir, "discharge.wav"), discharge.sampleRate, discharge.left, discharge.right);
  writeWav(path.join(sfxDir, "combine.wav"), combine.sampleRate, combine.left, combine.right);
  writeWav(path.join(sfxDir, "kill.wav"), kill.sampleRate, kill.left, kill.right);
  writeWav(path.join(sfxDir, "alarm.wav"), alarm.sampleRate, alarm.left, alarm.right);

  const musicSeconds = 16;
  const sr = 44100;
  const length = musicSeconds * sr;
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const notes = [];
  const bpm = 108;
  const beatSec = 60 / bpm;
  const addVoice = (freq, start, dur, gain, pan = 0) => {
    const startIndex = Math.floor(start * sr);
    const endIndex = Math.min(length, Math.floor((start + dur) * sr));
    for (let i = startIndex; i < endIndex; i += 1) {
      const t = (i - startIndex) / sr;
      const env = Math.min(1, t / 0.01) * Math.max(0, (dur - t) / 0.1);
      const sample = (Math.sin(freq * (start + t) * Math.PI * 2) + 0.3 * Math.sin(freq * 2 * (start + t) * Math.PI * 2)) * gain * env;
      left[i] += sample * (1 - pan);
      right[i] += sample * (1 + pan);
    }
  };
  const bassNotes = ["C2", "C2", "G1", "Bb1", "C2", "Eb2", "G1", "Bb1"];
  for (let bar = 0; bar < 8; bar += 1) {
    const start = bar * 2 * beatSec;
    const midi = noteToMidi(bassNotes[bar]);
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    addVoice(freq, start, 1.6 * beatSec, 0.32);
    notes.push({ note: bassNotes[bar], t: bar * 2, dur: 1.5, vel: 96 });
  }
  const arp = ["C4", "Eb4", "G4", "Bb4", "G4", "Eb4"];
  for (let step = 0; step < 32; step += 1) {
    const note = arp[step % arp.length];
    const midi = noteToMidi(note);
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const start = step * 0.5 * beatSec;
    addVoice(freq, start, 0.42 * beatSec, 0.12, step % 2 ? 0.15 : -0.15);
    notes.push({ note, t: step * 0.5, dur: 0.4, vel: 68 });
  }
  for (let i = 0; i < length; i += 1) {
    const t = i / sr;
    const hiss = (Math.random() * 2 - 1) * 0.012 * (0.5 + 0.5 * Math.sin(t * 0.6));
    left[i] = Math.max(-1, Math.min(1, left[i] + hiss));
    right[i] = Math.max(-1, Math.min(1, right[i] + hiss));
  }
  writeWav(path.join(assetRoot, "audio", "music", "reactor_bed.wav"), sr, left, right);
  writeMidi(path.join(assetRoot, "audio", "music", "reactor_bed.mid"), bpm, notes);
}

async function main() {
  ensureDir(assetRoot);
  await generateImages();
  generateParticles();
  generateAudio();
  console.log("assets generated");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
