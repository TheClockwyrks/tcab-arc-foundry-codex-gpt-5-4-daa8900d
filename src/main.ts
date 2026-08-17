import { ParticleCanvasPlayer } from "@test-cabinet/particle-runtime/canvas";
import type { ParticleSystem } from "@test-cabinet/particle-runtime/dist/contract";

const STAGE_W = 1280;
const STAGE_H = 720;
const BOARD_Y = 56;
const BOARD_W = 1000;
const GRID_COLS = 50;
const GRID_ROWS = 33;
const TILE = 20;
const TICK = 1 / 60;
const QUALITY_NAMES = ["Scrap", "Tuned", "Charged", "Primed", "Tesla-Prime"] as const;
const QUALITY_MULTS = [1, 3, 9, 40, 110];
const TARGETS = ["first", "last", "nearest", "strongest", "weakest"] as const;
const SPEEDS = [1, 2, 4, 8] as const;
const REFINEMENT_COSTS = [20, 50, 80, 110, 140, 170, 200, 230];
const REFINEMENT_ODDS = [
  [1, 0, 0, 0, 0],
  [0.7, 0.3, 0, 0, 0],
  [0.55, 0.35, 0.1, 0, 0],
  [0.4, 0.4, 0.2, 0, 0],
  [0.28, 0.38, 0.26, 0.08, 0],
  [0.2, 0.32, 0.32, 0.14, 0.02],
  [0.12, 0.26, 0.34, 0.22, 0.06],
  [0.08, 0.18, 0.3, 0.28, 0.16],
  [0.04, 0.12, 0.28, 0.34, 0.22],
] as const;

type Screen = "title" | "mapselect" | "difficultyselect" | "howto" | "playing" | "paused" | "victory" | "overload";
type Phase = "build" | "wave" | "finale" | null;
type MapId = "substation" | "switchyard" | "transformer";
type DifficultyId = "easy" | "medium" | "hard";
type ComponentType = "capacitor" | "coil" | "emitter" | "arcnode" | "discharge" | "choke" | "rectifier" | "regulator";
type EnemyType = "mote" | "spark" | "slug" | "cluster" | "filament" | "dynamo" | "overload";
type TowerKind = "candidate" | "component" | "blocker" | "combo";
type Targeting = typeof TARGETS[number];

interface DifficultySpec {
  id: DifficultyId;
  name: string;
  waves: number;
  baseMult: number;
  k: number;
  c: number;
  r: number;
}

interface Waypoint {
  index: number;
  col: number;
  row: number;
}

interface MapSpec {
  id: MapId;
  name: string;
  entry: { col: number; row: number };
  collector: { col: number; row: number };
  waypoints: Waypoint[];
  housings: Array<{ c0: number; r0: number; c1: number; r1: number }>;
  blurb: string;
}

interface BaseTowerSpec {
  id: ComponentType;
  name: string;
  range: number;
  fireRate: number;
  baseDamage: number;
  desc: string;
  projectile?: string;
  chainLeaps?: number[];
  splashRadius?: number[];
  slowAmounts?: number[];
  burnFrac?: number;
  burnDuration?: number;
  auraRadius?: number[];
  auraBonus?: number[];
}

interface ComboSpec {
  id: string;
  name: string;
  recipe: Array<{ type: ComponentType; quality: number }>;
  range: number;
  fireRate: number;
  damage: number;
  desc: string;
  abilities: string[];
  splash?: number;
  chain?: { leaps: number; range: number; falloff: number };
  slow?: { amount: number; duration: number };
  burn?: { frac: number; duration: number };
  crit?: { chance: number; mult: number };
  multishot?: number;
  aura?: { radius: number; bonus: number };
}

interface Tower {
  id: string;
  kind: TowerKind;
  type: ComponentType | string | null;
  quality: number | null;
  level: number | null;
  col: number;
  row: number;
  heading: number;
  targeting: Targeting | null;
  cooldown: number;
  kills: number;
  damageDealt: number;
  fireAnim: number;
}

interface Unit {
  id: string;
  type: EnemyType;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  baseSpeed: number;
  speed: number;
  flying: boolean;
  route: Array<{ x: number; y: number; col: number; row: number }>;
  routeIndex: number;
  waypointIndex: number;
  progress: number;
  slowFactor: number;
  slowUntil: number;
  burnDps: number;
  burnUntil: number;
  invincible: boolean;
}

interface Projectile {
  id: string;
  sourceId: string;
  targetId: string | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  type: string;
  heading: number;
  damage: number;
  ttl: number;
  payload: HitPayload;
}

interface HitPayload {
  damage: number;
  splash?: number;
  chain?: { leaps: number; range: number; falloff: number; slow?: { amount: number; duration: number }; burn?: { frac: number; duration: number } };
  slow?: { amount: number; duration: number };
  burn?: { frac: number; duration: number };
  crit?: boolean;
}

interface WaveSpawn {
  type: EnemyType;
  at: number;
}

interface WavePlan {
  units: WaveSpawn[];
  total: number;
  preview: EnemyType[];
}

interface FXInstance {
  id: string;
  systemId: string;
  canvas: HTMLCanvasElement;
  player: ParticleCanvasPlayer;
  x: number;
  y: number;
  life: number;
  duration: number;
}

interface MenuButton {
  action: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  disabled: boolean;
}

interface StatusControl {
  action: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  state: boolean | number;
}

const DIFFICULTIES: Record<DifficultyId, DifficultySpec> = {
  easy: { id: "easy", name: "Easy", waves: 40, baseMult: 0.2, k: 0.5, c: 0.08, r: 1.09 },
  medium: { id: "medium", name: "Medium", waves: 50, baseMult: 0.22, k: 1.17, c: 0.28, r: 1.145 },
  hard: { id: "hard", name: "Hard", waves: 60, baseMult: 0.24, k: 1.3, c: 0.22, r: 1.15 },
};

const MAPS: Record<MapId, MapSpec> = {
  substation: {
    id: "substation",
    name: "The Substation",
    blurb: "Perimeter spiral with long folded legs.",
    entry: { col: 0, row: 5 },
    collector: { col: 49, row: 20 },
    waypoints: [
      { index: 1, col: 44, row: 5 },
      { index: 2, col: 44, row: 27 },
      { index: 3, col: 5, row: 27 },
      { index: 4, col: 5, row: 14 },
      { index: 5, col: 36, row: 14 },
      { index: 6, col: 36, row: 20 },
    ],
    housings: [],
  },
  switchyard: {
    id: "switchyard",
    name: "The Switchyard",
    blurb: "Crossing center lanes with repeated diagonals.",
    entry: { col: 25, row: 0 },
    collector: { col: 25, row: 32 },
    waypoints: [
      { index: 1, col: 5, row: 26 },
      { index: 2, col: 44, row: 6 },
      { index: 3, col: 5, row: 6 },
      { index: 4, col: 44, row: 26 },
      { index: 5, col: 24, row: 16 },
      { index: 6, col: 5, row: 16 },
    ],
    housings: [],
  },
  transformer: {
    id: "transformer",
    name: "The Transformer Yard",
    blurb: "Fixed steel housings pre-shape the maze.",
    entry: { col: 0, row: 2 },
    collector: { col: 0, row: 30 },
    waypoints: [
      { index: 1, col: 44, row: 5 },
      { index: 2, col: 24, row: 16 },
      { index: 3, col: 44, row: 28 },
      { index: 4, col: 24, row: 28 },
      { index: 5, col: 6, row: 28 },
      { index: 6, col: 6, row: 16 },
    ],
    housings: [
      { c0: 12, r0: 6, c1: 19, r1: 12 },
      { c0: 30, r0: 20, c1: 37, r1: 26 },
    ],
  },
};

const BASE_TOWERS: Record<ComponentType, BaseTowerSpec> = {
  capacitor: { id: "capacitor", name: "Capacitor", range: 100, fireRate: 1.6, baseDamage: 6, desc: "Balanced single-target bolt.", projectile: "capacitor" },
  coil: { id: "coil", name: "Coil", range: 110, fireRate: 1, baseDamage: 5, desc: "Chain-lightning through packed units.", chainLeaps: [2, 2, 3, 3, 4] },
  emitter: { id: "emitter", name: "Emitter", range: 88, fireRate: 4.5, baseDamage: 2, desc: "Rapid spark spray for swarms.", projectile: "emitter" },
  arcnode: { id: "arcnode", name: "Arc-Node", range: 96, fireRate: 0.85, baseDamage: 5, desc: "Area discharge on impact.", splashRadius: [42, 47, 52, 57, 62] },
  discharge: { id: "discharge", name: "Discharge Rig", range: 160, fireRate: 0.5, baseDamage: 18, desc: "Long-range heavy bolt.", projectile: "discharge" },
  choke: { id: "choke", name: "Choke", range: 104, fireRate: 1.3, baseDamage: 3, desc: "Low damage with a dragging slow.", projectile: "choke", slowAmounts: [0.22, 0.25, 0.28, 0.31, 0.34] },
  rectifier: { id: "rectifier", name: "Rectifier", range: 96, fireRate: 1.1, baseDamage: 2, desc: "Low hit, strong overcurrent burn.", projectile: "rectifier", burnFrac: 0.5, burnDuration: 2 },
  regulator: { id: "regulator", name: "Regulator", range: 0, fireRate: 0, baseDamage: 0, desc: "Support aura that boosts nearby towers.", auraRadius: [90, 96, 102, 108, 114], auraBonus: [0.1, 0.13, 0.16, 0.19, 0.22] },
};

const COMBOS: ComboSpec[] = [
  { id: "fusecluster", name: "Fuse Cluster", recipe: [{ type: "regulator", quality: 1 }, { type: "rectifier", quality: 1 }, { type: "arcnode", quality: 1 }], range: 108, fireRate: 1, damage: 40, desc: "Splash bolt that also burns.", abilities: ["splash", "burn"], splash: 55, burn: { frac: 0.4, duration: 2 } },
  { id: "staticweb", name: "Static Web", recipe: [{ type: "coil", quality: 1 }, { type: "capacitor", quality: 1 }, { type: "choke", quality: 1 }], range: 120, fireRate: 1.2, damage: 34, desc: "Chaining bolt that slows every fork.", abilities: ["chain", "slow"], chain: { leaps: 3, range: 80, falloff: 0.75 }, slow: { amount: 0.25, duration: 1.2 } },
  { id: "slagdriver", name: "Slag Driver", recipe: [{ type: "discharge", quality: 2 }, { type: "discharge", quality: 1 }, { type: "emitter", quality: 1 }], range: 175, fireRate: 0.6, damage: 120, desc: "Long-range heavy bolt that can crit.", abilities: ["crit"], crit: { chance: 0.25, mult: 2 } },
  { id: "corroder", name: "Corroder", recipe: [{ type: "rectifier", quality: 3 }, { type: "regulator", quality: 3 }, { type: "choke", quality: 2 }], range: 110, fireRate: 1.1, damage: 40, desc: "Burns, slows, and projects an aura.", abilities: ["burn", "slow", "aura"], burn: { frac: 0.6, duration: 3 }, slow: { amount: 0.2, duration: 1 }, aura: { radius: 80, bonus: 0.1 } },
  { id: "ionprism", name: "Ion Prism", recipe: [{ type: "discharge", quality: 3 }, { type: "rectifier", quality: 4 }, { type: "emitter", quality: 2 }], range: 140, fireRate: 0.9, damage: 220, desc: "Splash bolt that burns and can crit.", abilities: ["splash", "burn", "crit"], splash: 50, burn: { frac: 0.5, duration: 2 }, crit: { chance: 0.2, mult: 1.8 } },
  { id: "forkarray", name: "Fork Array", recipe: [{ type: "emitter", quality: 3 }, { type: "capacitor", quality: 3 }, { type: "coil", quality: 2 }], range: 118, fireRate: 1.8, damage: 100, desc: "Fires at three targets at once.", abilities: ["multishot"], multishot: 3 },
  { id: "nullcore", name: "Null Core", recipe: [{ type: "regulator", quality: 5 }, { type: "capacitor", quality: 4 }, { type: "arcnode", quality: 3 }], range: 120, fireRate: 1, damage: 420, desc: "Splash core wrapped in a strong aura.", abilities: ["splash", "aura"], splash: 55, aura: { radius: 100, bonus: 0.2 } },
  { id: "rupturenode", name: "Rupture Node", recipe: [{ type: "discharge", quality: 5 }, { type: "arcnode", quality: 4 }, { type: "emitter", quality: 3 }], range: 150, fireRate: 0.7, damage: 1770, desc: "Heavy shot with a burning detonation.", abilities: ["splash", "burn"], splash: 60, burn: { frac: 0.5, duration: 2 } },
  { id: "blightcoil", name: "Blight Coil", recipe: [{ type: "rectifier", quality: 5 }, { type: "choke", quality: 4 }, { type: "coil", quality: 2 }], range: 128, fireRate: 1.1, damage: 375, desc: "Chaining bolt that slows and burns.", abilities: ["chain", "burn", "slow"], chain: { leaps: 3, range: 80, falloff: 0.7 }, burn: { frac: 0.6, duration: 3 }, slow: { amount: 0.3, duration: 1.5 } },
  { id: "reactorpile", name: "Reactor Pile", recipe: [{ type: "coil", quality: 5 }, { type: "choke", quality: 3 }, { type: "regulator", quality: 2 }], range: 130, fireRate: 1.4, damage: 420, desc: "Fires two heavy chain-lightning bolts at once.", abilities: ["chain", "multishot"], chain: { leaps: 4, range: 85, falloff: 0.75 }, multishot: 2 },
  { id: "auroralance", name: "Aurora Lance", recipe: [{ type: "choke", quality: 5 }, { type: "coil", quality: 4 }, { type: "discharge", quality: 4 }], range: 190, fireRate: 0.7, damage: 1980, desc: "Enormous reach, damage, slow, and chain.", abilities: ["chain", "slow"], chain: { leaps: 2, range: 75, falloff: 0.6 }, slow: { amount: 0.4, duration: 1.8 } },
  { id: "singularity", name: "Singularity", recipe: [{ type: "arcnode", quality: 5 }, { type: "regulator", quality: 4 }, { type: "rectifier", quality: 2 }, { type: "arcnode", quality: 2 }], range: 150, fireRate: 1, damage: 490, desc: "Splash, burn, crit, and aura in one.", abilities: ["splash", "burn", "crit", "aura"], splash: 65, burn: { frac: 0.6, duration: 2.5 }, crit: { chance: 0.3, mult: 2.2 }, aura: { radius: 90, bonus: 0.15 } },
];

const ENEMIES: Record<EnemyType, { name: string; hp: number; speed: number; flying: boolean; bounty: number; leak: number }> = {
  mote: { name: "Mote", hp: 44, speed: 60, flying: false, bounty: 1, leak: 1 },
  spark: { name: "Spark", hp: 27, speed: 120, flying: false, bounty: 1, leak: 1 },
  slug: { name: "Slug", hp: 180, speed: 38, flying: false, bounty: 3, leak: 2 },
  cluster: { name: "Cluster", hp: 16, speed: 72, flying: false, bounty: 1, leak: 1 },
  filament: { name: "Filament", hp: 74, speed: 85, flying: true, bounty: 2, leak: 1 },
  dynamo: { name: "Dynamo", hp: 1500, speed: 30, flying: false, bounty: 40, leak: 5 },
  overload: { name: "Overload Dynamo", hp: 9999999, speed: 70, flying: false, bounty: 0, leak: 0 },
};

class RNG {
  private state: number;
  constructor(seed: number) {
    this.state = seed >>> 0;
  }
  next() {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(max: number) {
    return Math.floor(this.next() * max);
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function distance(ax: number, ay: number, bx: number, by: number) {
  return Math.hypot(bx - ax, by - ay);
}

function tileCenter(col: number, row: number) {
  return { x: col * TILE + 10, y: BOARD_Y + row * TILE + 10 };
}

function towerCenter(col: number, row: number) {
  return { x: 20 * (col + 1), y: BOARD_Y + 20 * (row + 1) };
}

function comboDamage(level: number, reference: number) {
  return reference * [0.5, 0.63, 0.78, 1.02][level];
}

function comboRange(level: number, reference: number) {
  return reference + [0, 4, 8, 12][level];
}

function comboUpgradeCost(combo: ComboSpec, nextLevel: number) {
  return Math.round(combo.damage * [0.8, 1.5, 2.8][nextLevel - 1]);
}

function waveHp(baseHp: number, wave: number, difficulty: DifficultySpec) {
  return baseHp * difficulty.baseMult * ((1 + difficulty.k * (wave - 1)) + difficulty.c * (Math.pow(difficulty.r, wave - 1) - 1));
}

function waypointTiles(c: number, r: number) {
  return [
    { col: c - 1, row: r },
    { col: c, row: r },
    { col: c + 1, row: r },
    { col: c, row: r < 16 ? r + 1 : r - 1 },
  ];
}

function inside(x: number, y: number, rect: { x: number; y: number; w: number; h: number }) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

class AssetLibrary {
  images = new Map<string, HTMLImageElement>();
  particles = new Map<string, ParticleSystem>();
  audioBuffers = new Map<string, AudioBuffer>();
  constructor(private audio: AudioContext | null) {}

  async load() {
    const pngs = import.meta.glob("../assets/**/*.png", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
    const jsons = import.meta.glob("../assets/**/*.json", { eager: true, import: "default" }) as Record<string, ParticleSystem>;
    const wavs = import.meta.glob("../assets/**/*.wav", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

    await Promise.all(Object.entries(pngs).map(async ([key, url]) => {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = url;
      });
      this.images.set(key, image);
    }));

    Object.entries(jsons).forEach(([key, value]) => this.particles.set(key, value));

    if (this.audio) {
      await Promise.all(Object.entries(wavs).map(async ([key, url]) => {
        const data = await fetch(url).then((r) => r.arrayBuffer());
        this.audioBuffers.set(key, await this.audio!.decodeAudioData(data));
      }));
    }
  }

  getImage(path: string) {
    return this.images.get(path) ?? null;
  }

  getParticle(path: string) {
    return this.particles.get(path) ?? null;
  }

  playSound(path: string, muted: boolean) {
    if (muted || !this.audio) return;
    const buffer = this.audioBuffers.get(path);
    if (!buffer) return;
    const source = this.audio.createBufferSource();
    source.buffer = buffer;
    source.connect(this.audio.destination);
    source.start();
  }
}

// The main file stays intentionally monolithic for this build so the sim, renderer,
// and debug API share one explicit state model.
class Game {
  private ctx: CanvasRenderingContext2D;
  private assets!: AssetLibrary;
  private audioContext: AudioContext | null = null;
  private screen: Screen = "title";
  private phase: Phase = null;
  private paused = false;
  private muted = false;
  private debugOverlay = false;
  private map: MapSpec | null = null;
  private difficulty: DifficultySpec | null = null;
  private selectedMap: MapId = "substation";
  private selectedDifficulty: DifficultyId = "medium";
  private titleIndex = 0;
  private wave = 0;
  private totalWaves = 0;
  private charge = 10;
  private integrity = 20;
  private refinement = 0;
  private stampsLeft = 5;
  private speedIndex = 0;
  private simTime = 0;
  private mazeLength = 0;
  private mazeRating = 0;
  private selected: string | null = null;
  private combineSet: string[] = [];
  private overlays = { combos: false, dmgBoard: false };
  private held: { active: boolean; col: number; row: number; legal: boolean } | null = null;
  private pointer = { x: 0, y: 0 };
  private hoverMaze = false;
  private towers: Tower[] = [];
  private units: Unit[] = [];
  private projectiles: Projectile[] = [];
  private fx: FXInstance[] = [];
  private grid = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(0));
  private pathTiles: Array<{ col: number; row: number }> = [];
  private wavePlan: WavePlan | null = null;
  private nextSpawnIndex = 0;
  private liveWaveTime = 0;
  private autoStep = true;
  private rng = new RNG(1);
  private nextRollOverride: { type: ComponentType; quality: number } | null = null;
  private idCounter = 1;
  private keyHeld = new Set<string>();
  private lastFrame = 0;
  private musicNode: AudioBufferSourceNode | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D unavailable");
    this.ctx = ctx;
    this.ctx.imageSmoothingEnabled = false;
  }

  async init() {
    try {
      this.audioContext = new AudioContext();
    } catch {
      this.audioContext = null;
    }
    this.assets = new AssetLibrary(this.audioContext);
    await this.assets.load();
    this.installInput();
    this.installDebugApi();
    this.rebuildGrid();
    requestAnimationFrame(this.frame);
  }

  private frame = (timestamp: number) => {
    if (!this.lastFrame) this.lastFrame = timestamp;
    const dt = Math.min(0.05, (timestamp - this.lastFrame) / 1000);
    this.lastFrame = timestamp;
    if (this.autoStep && this.screen === "playing" && !this.paused) {
      let ticks = dt * 60 * SPEEDS[this.speedIndex];
      while (ticks >= 1) {
        this.stepSim();
        ticks -= 1;
      }
    }
    this.render();
    requestAnimationFrame(this.frame);
  };

  private installInput() {
    window.addEventListener("mousemove", (event) => {
      this.pointer = this.toStage(event.clientX, event.clientY);
      this.updateHeldPreview();
      this.hoverMaze = this.pointer.y <= 56 && this.pointer.x >= 320 && this.pointer.x <= 430;
    });
    window.addEventListener("mousedown", (event) => {
      this.ensureAudio();
      const point = this.toStage(event.clientX, event.clientY);
      if (event.button === 2) {
        this.rightClick(point.x, point.y);
      } else if (event.shiftKey) {
        this.shiftClick(point.x, point.y);
      } else {
        this.click(point.x, point.y);
      }
    });
    window.addEventListener("contextmenu", (event) => event.preventDefault());
    window.addEventListener("keydown", (event) => {
      if (this.keyHeld.has(event.code)) return;
      this.keyHeld.add(event.code);
      this.keyDown(event.code);
    });
    window.addEventListener("keyup", (event) => {
      this.keyHeld.delete(event.code);
    });
  }

  private installDebugApi() {
    const api = {
      version: 2,
      reset: (options?: { seed?: number }) => this.reset(options),
      step: (ticks: number) => this.apiStep(ticks),
      setAutoStep: (enabled: boolean) => { this.autoStep = enabled; },
      snapshot: () => this.snapshot(),
      panelButtons: () => this.panelButtons(),
      menuButtons: () => this.menuButtons(),
      statusControls: () => this.statusControls(),
      startRun: (options?: { map?: MapId; difficulty?: DifficultyId }) => this.startRun(options?.map ?? "substation", options?.difficulty ?? "medium"),
      setCharge: (amount: number) => { this.charge = amount; },
      setIntegrity: (amount: number) => { this.integrity = amount; },
      setRefinement: (level: number) => { this.refinement = clamp(Math.round(level), 0, 8); },
      setWave: (n: number) => { this.wave = Math.max(0, Math.round(n)); this.wavePlan = this.composeWave(Math.max(1, this.wave + 1)); },
      setNextRoll: (type: ComponentType | null, quality?: number) => {
        this.nextRollOverride = type ? { type, quality: clamp(Math.round(quality ?? 1), 1, 5) } : null;
      },
      placeRock: (col: number, row: number) => this.placeRock(col, row),
      select: (id: string) => { this.selected = this.findTower(id)?.id ?? null; },
      setCombineSet: (ids: string[]) => { this.combineSet = ids.slice(); },
      keep: (id: string) => this.keep(id),
      downgrade: (id: string) => this.downgrade(id),
      combine: (id: string) => this.combine(id),
      dismantle: (id: string) => this.dismantle(id),
      setTargeting: (id: string, priority: Targeting) => {
        const tower = this.findTower(id);
        if (tower && tower.kind !== "candidate" && tower.kind !== "blocker" && tower.type !== "regulator") tower.targeting = priority;
      },
      upgradeQuality: () => this.upgradeQuality(),
      upgradeCombo: (id: string) => this.upgradeCombo(id),
      spawnUnit: (type: EnemyType, options?: { count?: number; wave?: number }) => this.spawnDebugUnit(type, options?.count ?? 1, options?.wave),
      setUnitHp: (id: string, hp: number) => this.setUnitHp(id, hp),
      keyDown: (code: string) => this.keyDown(code),
      keyUp: (_code: string) => undefined,
      press: (code: string) => this.keyDown(code),
      pointerMove: (x: number, y: number) => { this.pointer = { x, y }; this.updateHeldPreview(); },
      click: (x: number, y: number) => this.click(x, y),
      rightClick: (x: number, y: number) => this.rightClick(x, y),
      shiftClick: (x: number, y: number) => this.shiftClick(x, y),
    };
    (window as Window & { __foundry: typeof api }).__foundry = api;
  }

  private ensureAudio() {
    if (this.audioContext?.state === "suspended") this.audioContext.resume();
  }

  private reset(options?: { seed?: number }) {
    this.autoStep = false;
    this.screen = "title";
    this.phase = null;
    this.paused = false;
    this.map = null;
    this.difficulty = null;
    this.wave = 0;
    this.totalWaves = 0;
    this.charge = 10;
    this.integrity = 20;
    this.refinement = 0;
    this.stampsLeft = 5;
    this.speedIndex = 0;
    this.simTime = 0;
    this.mazeLength = 0;
    this.mazeRating = 0;
    this.selected = null;
    this.combineSet = [];
    this.overlays = { combos: false, dmgBoard: false };
    this.held = null;
    this.towers = [];
    this.units = [];
    this.projectiles = [];
    this.fx = [];
    this.wavePlan = null;
    this.nextSpawnIndex = 0;
    this.liveWaveTime = 0;
    this.rng = new RNG(options?.seed ?? 1);
    this.nextRollOverride = null;
    this.idCounter = 1;
    this.stopMusic();
    this.rebuildGrid();
  }

  private nextId(prefix: string) {
    return `${prefix}-${this.idCounter++}`;
  }

  private keyDown(code: string) {
    if (code === "Backquote") {
      this.debugOverlay = !this.debugOverlay;
      return;
    }
    if (this.screen === "title" || this.screen === "mapselect" || this.screen === "difficultyselect" || this.screen === "howto" || this.screen === "paused" || this.screen === "victory" || this.screen === "overload") {
      this.handleMenuKey(code);
      return;
    }
    switch (code) {
      case "KeyB": if (this.phase === "build") this.armStamp(); break;
      case "KeyK": if (this.selected) this.keep(this.selected); break;
      case "KeyC": if (this.selected) this.combine(this.selected); break;
      case "KeyG": if (this.selected) this.downgrade(this.selected); break;
      case "KeyU":
        if (this.selected && this.findTower(this.selected)?.kind === "combo") this.upgradeCombo(this.selected);
        else this.upgradeQuality();
        break;
      case "KeyT": this.cycleTargeting(); break;
      case "KeyX":
      case "Delete":
      case "Backspace": if (this.selected) this.dismantle(this.selected); break;
      case "KeyF": this.speedIndex = (this.speedIndex + 1) % SPEEDS.length; break;
      case "Space": if (this.phase !== "build") this.paused = !this.paused; break;
      case "KeyM":
        this.muted = !this.muted;
        if (this.muted) this.stopMusic();
        else this.startMusic();
        break;
      case "KeyV": this.overlays.combos = !this.overlays.combos; break;
      case "KeyL": this.overlays.dmgBoard = !this.overlays.dmgBoard; break;
      case "Escape":
        if (this.held?.active) this.held = null;
        else if (this.selected) this.selected = null;
        else this.screen = "paused";
        break;
    }
  }

  private handleMenuKey(code: string) {
    const buttons = this.menuButtons();
    if (!buttons.length) return;
    if (code === "ArrowDown" || code === "KeyS") this.titleIndex = (this.titleIndex + 1) % buttons.length;
    if (code === "ArrowUp" || code === "KeyW") this.titleIndex = (this.titleIndex - 1 + buttons.length) % buttons.length;
    if (code === "Enter" || code === "Space") this.activateMenuAction(buttons[this.titleIndex].action);
    if (code === "Escape") {
      if (this.screen === "mapselect") this.screen = "title";
      else if (this.screen === "difficultyselect") this.screen = "mapselect";
      else if (this.screen === "howto") this.screen = "title";
      else if (this.screen === "paused") this.screen = "playing";
    }
  }

  private activateMenuAction(action: string) {
    switch (action) {
      case "salvage": this.screen = "mapselect"; this.titleIndex = 0; break;
      case "howto": this.screen = "howto"; this.titleIndex = 0; break;
      case "map-substation": this.selectedMap = "substation"; this.screen = "difficultyselect"; this.titleIndex = 0; break;
      case "map-switchyard": this.selectedMap = "switchyard"; this.screen = "difficultyselect"; this.titleIndex = 0; break;
      case "map-transformer": this.selectedMap = "transformer"; this.screen = "difficultyselect"; this.titleIndex = 0; break;
      case "difficulty-easy": this.startRun(this.selectedMap, "easy"); break;
      case "difficulty-medium": this.startRun(this.selectedMap, "medium"); break;
      case "difficulty-hard": this.startRun(this.selectedMap, "hard"); break;
      case "back":
        if (this.screen === "difficultyselect") this.screen = "mapselect";
        else this.screen = "title";
        this.titleIndex = 0;
        break;
      case "resume": this.screen = "playing"; this.paused = false; break;
      case "restart": this.startRun(this.selectedMap, this.selectedDifficulty); break;
      case "quit":
      case "menu": this.reset(); break;
      case "again": this.startRun(this.selectedMap, this.selectedDifficulty); break;
    }
  }

  private startRun(mapId: MapId, difficultyId: DifficultyId) {
    this.ensureAudio();
    this.screen = "playing";
    this.phase = "build";
    this.paused = false;
    this.map = MAPS[mapId];
    this.difficulty = DIFFICULTIES[difficultyId];
    this.selectedMap = mapId;
    this.selectedDifficulty = difficultyId;
    this.wave = 0;
    this.totalWaves = this.difficulty.waves;
    this.charge = 10;
    this.integrity = 20;
    this.refinement = 0;
    this.stampsLeft = 5;
    this.selected = null;
    this.combineSet = [];
    this.overlays = { combos: false, dmgBoard: false };
    this.held = null;
    this.towers = [];
    this.units = [];
    this.projectiles = [];
    this.fx = [];
    this.wavePlan = this.composeWave(1);
    this.liveWaveTime = 0;
    this.nextSpawnIndex = 0;
    this.mazeRating = 0;
    this.rebuildGrid();
    this.startMusic();
  }

  private startMusic() {
    if (this.muted || !this.audioContext) return;
    const buffer = this.assets.audioBuffers.get("../assets/audio/music/reactor_bed.wav");
    if (!buffer) return;
    this.stopMusic();
    const source = this.audioContext.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(this.audioContext.destination);
    source.start();
    this.musicNode = source;
  }

  private stopMusic() {
    this.musicNode?.stop();
    this.musicNode = null;
  }

  private armStamp() {
    if (this.phase !== "build" || this.stampsLeft <= 0) return;
    this.held = { active: true, col: 0, row: 0, legal: false };
    this.updateHeldPreview();
  }

  private updateHeldPreview() {
    if (!this.held?.active) return;
    this.held.col = clamp(Math.floor(this.pointer.x / TILE), 0, 48);
    this.held.row = clamp(Math.floor((this.pointer.y - BOARD_Y) / TILE), 0, 31);
    this.held.legal = this.canPlace(this.held.col, this.held.row);
  }

  private click(x: number, y: number) {
    if (this.screen !== "playing") {
      const menu = this.menuButtons().find((button) => inside(x, y, button));
      if (menu && !menu.disabled) this.activateMenuAction(menu.action);
      return;
    }
    const status = this.statusControls().find((control) => inside(x, y, control));
    if (status) {
      if (status.action === "speed") this.speedIndex = (this.speedIndex + 1) % SPEEDS.length;
      else if (status.action === "pause" && this.phase !== "build") this.paused = !this.paused;
      else if (status.action === "mute") {
        this.muted = !this.muted;
        if (this.muted) this.stopMusic();
        else this.startMusic();
      }
      return;
    }

    if (y <= 56) {
      if (x >= 450 && x <= 540) this.overlays.combos = !this.overlays.combos;
      if (x >= 545 && x <= 660) this.overlays.dmgBoard = !this.overlays.dmgBoard;
      return;
    }

    if (x >= 1000) {
      const button = this.panelButtons().find((item) => inside(x, y, item));
      if (button && !button.disabled) this.activatePanelAction(button.action);
      if (x >= 1020 && x <= 1240 && y >= 175 && y <= 217) this.upgradeQuality();
      if (x >= 1020 && x <= 1240 && y >= 230 && y <= 276) this.armStamp();
      return;
    }

    if (this.held?.active) {
      if (this.held.legal) this.placeRock(this.held.col, this.held.row);
      return;
    }

    const tower = this.towers.find((item) => x >= item.col * TILE && x <= item.col * TILE + 40 && y >= BOARD_Y + item.row * TILE && y <= BOARD_Y + item.row * TILE + 40);
    this.selected = tower?.id ?? null;
    this.combineSet = [];
  }

  private shiftClick(x: number, y: number) {
    const tower = this.towers.find((item) => x >= item.col * TILE && x <= item.col * TILE + 40 && y >= BOARD_Y + item.row * TILE && y <= BOARD_Y + item.row * TILE + 40);
    if (!tower) return;
    if (this.combineSet.includes(tower.id)) this.combineSet = this.combineSet.filter((id) => id !== tower.id);
    else this.combineSet.push(tower.id);
    this.selected = tower.id;
  }

  private rightClick(_x: number, _y: number) {
    if (this.held?.active) this.held = null;
  }

  private activatePanelAction(action: string) {
    if (!this.selected) return;
    if (action === "keep") this.keep(this.selected);
    else if (action === "downgrade") this.downgrade(this.selected);
    else if (action === "combine" || action === "comborecipe") this.combine(this.selected);
    else if (action === "comboupgrade") this.upgradeCombo(this.selected);
    else if (action === "targeting") this.cycleTargeting();
    else if (action === "remove") this.dismantle(this.selected);
  }

  private apiStep(ticks: number) {
    if (!Number.isInteger(ticks) || ticks < 0) throw new Error("ticks must be a non-negative integer");
    this.autoStep = false;
    for (let i = 0; i < ticks; i += 1) this.stepSim();
  }

  private stepSim() {
    if (this.screen !== "playing" || this.paused || !this.phase) return;
    this.simTime += TICK;
    if (this.phase === "wave" || this.phase === "finale") this.updateWave();
    this.updateUnits();
    this.updateTowers();
    this.updateProjectiles();
    this.updateFx();
    this.cleanup();
  }

  private updateWave() {
    if (this.phase === "wave" && this.wavePlan) {
      this.liveWaveTime += TICK;
      while (this.nextSpawnIndex < this.wavePlan.units.length && this.wavePlan.units[this.nextSpawnIndex].at <= this.liveWaveTime) {
        this.spawnUnitInternal(this.wavePlan.units[this.nextSpawnIndex].type, this.wave);
        this.nextSpawnIndex += 1;
      }
      if (this.nextSpawnIndex >= this.wavePlan.units.length && this.units.length === 0) {
        if (this.wave >= this.totalWaves) {
          this.phase = "finale";
          this.spawnUnitInternal("overload", this.wave);
        } else {
          this.charge += 8 + 2 * this.wave;
          this.phase = "build";
          this.stampsLeft = 5;
          this.wavePlan = this.composeWave(this.wave + 1);
          this.liveWaveTime = 0;
          this.nextSpawnIndex = 0;
        }
      }
    } else if (this.phase === "finale" && this.units.length === 0) {
      this.screen = "victory";
      this.phase = null;
    }
  }

  private rebuildGrid() {
    this.grid = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(0));
    if (this.map) {
      for (const housing of this.map.housings) {
        for (let row = housing.r0; row <= housing.r1; row += 1) {
          for (let col = housing.c0; col <= housing.c1; col += 1) this.grid[row][col] = 3;
        }
      }
      for (const waypoint of this.map.waypoints) {
        for (const tile of waypointTiles(waypoint.col, waypoint.row)) this.grid[tile.row][tile.col] = 2;
      }
    }
    for (const tower of this.towers) {
      for (let dy = 0; dy < 2; dy += 1) {
        for (let dx = 0; dx < 2; dx += 1) this.grid[tower.row + dy][tower.col + dx] = 1;
      }
    }
    this.recomputeMaze();
  }

  private recomputeMaze() {
    if (!this.map) return;
    let total = 0;
    const path: Array<{ col: number; row: number }> = [];
    let current = this.map.entry;
    const checkpoints = [...this.map.waypoints.map((wp) => ({ col: wp.col, row: wp.row })), this.map.collector];
    for (const next of checkpoints) {
      const leg = this.findPath(current.col, current.row, next.col, next.row);
      if (!leg) continue;
      for (let i = path.length ? 1 : 0; i < leg.length; i += 1) path.push(leg[i]);
      for (let i = 1; i < leg.length; i += 1) {
        const a = leg[i - 1];
        const b = leg[i];
        total += a.col !== b.col && a.row !== b.row ? Math.SQRT2 : 1;
      }
      current = next;
    }
    this.pathTiles = path;
    this.mazeLength = total;
  }

  private findPath(startCol: number, startRow: number, endCol: number, endRow: number) {
    const key = (col: number, row: number) => `${col},${row}`;
    const open = [{ col: startCol, row: startRow, g: 0, f: 0 }];
    const came = new Map<string, string>();
    const score = new Map<string, number>([[key(startCol, startRow), 0]]);
    const seen = new Set<string>();
    while (open.length) {
      open.sort((a, b) => a.f - b.f);
      const current = open.shift()!;
      if (current.col === endCol && current.row === endRow) {
        const output = [{ col: endCol, row: endRow }];
        let cursor = key(endCol, endRow);
        while (came.has(cursor)) {
          const [pc, pr] = came.get(cursor)!.split(",").map(Number);
          output.push({ col: pc, row: pr });
          cursor = came.get(cursor)!;
        }
        output.reverse();
        return output;
      }
      seen.add(key(current.col, current.row));
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const col = current.col + dx;
          const row = current.row + dy;
          if (col < 0 || row < 0 || col >= GRID_COLS || row >= GRID_ROWS) continue;
          if (this.grid[row][col] === 1 || this.grid[row][col] === 3) continue;
          if (dx !== 0 && dy !== 0) {
            if (this.grid[current.row][col] === 1 || this.grid[current.row][col] === 3) continue;
            if (this.grid[row][current.col] === 1 || this.grid[row][current.col] === 3) continue;
          }
          const cell = key(col, row);
          if (seen.has(cell)) continue;
          const step = dx !== 0 && dy !== 0 ? Math.SQRT2 : 1;
          const g = current.g + step;
          if (g < (score.get(cell) ?? Infinity)) {
            came.set(cell, key(current.col, current.row));
            score.set(cell, g);
            open.push({ col, row, g, f: g + Math.hypot(endCol - col, endRow - row) });
          }
        }
      }
    }
    return null;
  }

  private canPlace(col: number, row: number) {
    if (!this.map || col < 0 || row < 0 || col > 48 || row > 31) return false;
    const rerollBlocker = this.towers.find((tower) => tower.kind === "blocker" && tower.col === col && tower.row === row);
    for (let dy = 0; dy < 2; dy += 1) {
      for (let dx = 0; dx < 2; dx += 1) {
        const tc = col + dx;
        const tr = row + dy;
        const occupied = this.towers.find((tower) => tower.col <= tc && tower.col + 1 >= tc && tower.row <= tr && tower.row + 1 >= tr);
        if (occupied && (!rerollBlocker || occupied.id !== rerollBlocker.id)) return false;
        if (this.grid[tr][tc] === 2 || this.grid[tr][tc] === 3) return false;
      }
    }
    const previous = this.towers.slice();
    if (rerollBlocker) this.towers = this.towers.filter((tower) => tower.id !== rerollBlocker.id);
    this.towers.push({ id: "__test__", kind: "candidate", type: "capacitor", quality: 1, level: null, col, row, heading: 0, targeting: null, cooldown: 0, kills: 0, damageDealt: 0, fireAnim: 0 });
    this.rebuildGrid();
    let legal = true;
    const checkpoints = [this.map.entry, ...this.map.waypoints.map((wp) => ({ col: wp.col, row: wp.row })), this.map.collector];
    for (let i = 0; i < checkpoints.length - 1; i += 1) {
      if (!this.findPath(checkpoints[i].col, checkpoints[i].row, checkpoints[i + 1].col, checkpoints[i + 1].row)) {
        legal = false;
        break;
      }
    }
    this.towers = previous;
    this.rebuildGrid();
    return legal;
  }

  private rollCandidate() {
    if (this.nextRollOverride) {
      const fixed = this.nextRollOverride;
      this.nextRollOverride = null;
      return fixed;
    }
    const types = Object.keys(BASE_TOWERS) as ComponentType[];
    const type = types[this.rng.int(types.length)];
    const odds = REFINEMENT_ODDS[this.refinement];
    let roll = this.rng.next();
    let quality = 1;
    for (let i = 0; i < odds.length; i += 1) {
      roll -= odds[i];
      if (roll <= 0) {
        quality = i + 1;
        break;
      }
    }
    return { type, quality };
  }

  private placeRock(col: number, row: number) {
    if (this.phase !== "build" || this.stampsLeft <= 0 || !this.canPlace(col, row)) return;
    const blocker = this.towers.find((tower) => tower.kind === "blocker" && tower.col === col && tower.row === row);
    if (blocker) this.towers = this.towers.filter((tower) => tower.id !== blocker.id);
    const rolled = this.rollCandidate();
    const tower: Tower = {
      id: this.nextId("tower"),
      kind: "candidate",
      type: rolled.type,
      quality: rolled.quality,
      level: null,
      col,
      row,
      heading: 0,
      targeting: null,
      cooldown: 0,
      kills: 0,
      damageDealt: 0,
      fireAnim: 0.15,
    };
    this.towers.push(tower);
    this.stampsLeft -= 1;
    this.selected = tower.id;
    this.rebuildGrid();
    this.spawnFx("build_spark", towerCenter(col, row).x, towerCenter(col, row).y);
    this.assets.playSound("../assets/audio/sfx/stamp.wav", this.muted);
    this.held = this.stampsLeft > 0 ? { active: true, col, row, legal: false } : null;
    this.updateHeldPreview();
  }

  private commitHarvest() {
    for (const tower of this.towers) {
      if (tower.kind === "candidate") tower.kind = "blocker";
    }
    this.wave += 1;
    this.phase = "wave";
    this.stampsLeft = 0;
    this.selected = null;
    this.combineSet = [];
    this.held = null;
    this.wavePlan = this.composeWave(this.wave);
    this.liveWaveTime = 0;
    this.nextSpawnIndex = 0;
    this.assets.playSound("../assets/audio/sfx/settle.wav", this.muted);
    this.rebuildGrid();
  }

  private keep(id: string) {
    if (this.phase !== "build") return;
    const tower = this.findTower(id);
    if (!tower || tower.kind !== "candidate") return;
    tower.kind = "component";
    tower.targeting = tower.type === "regulator" ? null : "first";
    this.commitHarvest();
  }

  private downgrade(id: string) {
    if (this.phase !== "build") return;
    const tower = this.findTower(id);
    if (!tower || tower.kind !== "candidate" || !tower.quality || tower.quality <= 1) return;
    tower.kind = "component";
    tower.quality -= 1;
    tower.targeting = tower.type === "regulator" ? null : "first";
    this.commitHarvest();
  }

  private findTower(id: string) {
    return this.towers.find((tower) => tower.id === id) ?? null;
  }

  private findQualityPartner(initiator: Tower, explicit: Tower[]) {
    const pool = explicit.length ? explicit.filter((tower) => tower.id !== initiator.id) : this.towers.filter((tower) => tower.id !== initiator.id);
    return pool.find((tower) => tower.kind !== "blocker" && tower.kind !== "combo" && tower.type === initiator.type && tower.quality === initiator.quality) ?? null;
  }

  private findRecipe(initiator: Tower, explicit: Tower[]) {
    if (initiator.kind === "blocker" || initiator.kind === "combo" || !initiator.type || !initiator.quality) return null;
    const pool = explicit.length ? explicit : this.towers.filter((tower) => tower.kind !== "blocker" && tower.kind !== "combo" && tower.type && tower.quality);
    for (const combo of COMBOS) {
      const remaining = combo.recipe.map((piece) => ({ ...piece }));
      const picked: Tower[] = [];
      for (const tower of pool) {
        const index = remaining.findIndex((item) => item.type === tower.type && item.quality === tower.quality);
        if (index >= 0) {
          picked.push(tower);
          remaining.splice(index, 1);
        }
      }
      if (!remaining.length && picked.some((tower) => tower.id === initiator.id)) return { combo, ingredients: picked.slice(0, combo.recipe.length) };
    }
    return null;
  }

  private combine(id: string) {
    const initiator = this.findTower(id);
    if (!initiator || initiator.kind === "blocker" || initiator.kind === "combo") return;
    const explicit = this.combineSet.map((towerId) => this.findTower(towerId)).filter(Boolean) as Tower[];
    const recipe = this.findRecipe(initiator, explicit);
    if (recipe) {
      const fresh = recipe.ingredients.some((tower) => tower.kind === "candidate");
      this.towers = this.towers.filter((tower) => !recipe.ingredients.some((ingredient) => ingredient.id === tower.id));
      this.towers.push({
        id: this.nextId("combo"),
        kind: "combo",
        type: recipe.combo.id,
        quality: null,
        level: 0,
        col: initiator.col,
        row: initiator.row,
        heading: 0,
        targeting: "first",
        cooldown: 0,
        kills: 0,
        damageDealt: 0,
        fireAnim: 0,
      });
      for (const ingredient of recipe.ingredients) {
        if (ingredient.col === initiator.col && ingredient.row === initiator.row) continue;
        this.towers.push({ id: this.nextId("blocker"), kind: "blocker", type: null, quality: null, level: null, col: ingredient.col, row: ingredient.row, heading: 0, targeting: null, cooldown: 0, kills: 0, damageDealt: 0, fireAnim: 0 });
      }
      this.spawnFx("combine_flash", towerCenter(initiator.col, initiator.row).x, towerCenter(initiator.col, initiator.row).y);
      this.assets.playSound("../assets/audio/sfx/combine.wav", this.muted);
      this.rebuildGrid();
      this.combineSet = [];
      if (fresh && this.phase === "build") this.commitHarvest();
      return;
    }

    if (!initiator.quality || !initiator.type || initiator.quality >= 5) return;
    const partner = this.findQualityPartner(initiator, explicit);
    if (!partner) return;
    const fresh = initiator.kind === "candidate" || partner.kind === "candidate";
    this.towers = this.towers.filter((tower) => tower.id !== initiator.id && tower.id !== partner.id);
    this.towers.push({
      ...initiator,
      id: this.nextId("tower"),
      kind: "component",
      quality: initiator.quality + 1,
      targeting: initiator.type === "regulator" ? null : initiator.targeting ?? "first",
    });
    this.towers.push({ id: this.nextId("blocker"), kind: "blocker", type: null, quality: null, level: null, col: partner.col, row: partner.row, heading: 0, targeting: null, cooldown: 0, kills: 0, damageDealt: 0, fireAnim: 0 });
    this.spawnFx("combine_flash", towerCenter(initiator.col, initiator.row).x, towerCenter(initiator.col, initiator.row).y);
    this.assets.playSound("../assets/audio/sfx/combine.wav", this.muted);
    this.rebuildGrid();
    this.combineSet = [];
    if (fresh && this.phase === "build") this.commitHarvest();
  }

  private dismantle(id: string) {
    if (this.phase !== "build") return;
    this.towers = this.towers.filter((tower) => tower.id !== id);
    this.selected = null;
    this.combineSet = [];
    this.rebuildGrid();
  }

  private upgradeQuality() {
    if (this.refinement >= 8) return;
    const cost = REFINEMENT_COSTS[this.refinement];
    if (this.charge < cost) return;
    this.charge -= cost;
    this.refinement += 1;
  }

  private upgradeCombo(id: string) {
    const tower = this.findTower(id);
    if (!tower || tower.kind !== "combo" || tower.level === null || tower.level >= 3) return;
    const combo = COMBOS.find((item) => item.id === tower.type);
    if (!combo) return;
    const cost = comboUpgradeCost(combo, tower.level + 1);
    if (this.charge < cost) return;
    this.charge -= cost;
    tower.level += 1;
  }

  private cycleTargeting() {
    if (!this.selected) return;
    const tower = this.findTower(this.selected);
    if (!tower || tower.kind === "candidate" || tower.kind === "blocker" || tower.type === "regulator") return;
    const index = TARGETS.indexOf((tower.targeting ?? "first") as Targeting);
    tower.targeting = TARGETS[(index + 1) % TARGETS.length];
  }

  private composeWave(wave: number): WavePlan {
    const units: WaveSpawn[] = [];
    const preview = new Set<EnemyType>();
    let at = 0;
    const add = (type: EnemyType, count: number, spacing: number) => {
      preview.add(type);
      for (let i = 0; i < count; i += 1) {
        units.push({ type, at });
        at += spacing;
      }
      at += spacing * 0.5;
    };
    add("mote", 4 + Math.floor(wave * 0.6), 0.5);
    if (wave > 1) add("spark", 3 + Math.floor(wave * 0.35), 0.35);
    if (wave > 7) add("cluster", 5 + Math.floor(wave * 0.5), 0.16);
    if (wave > 10) add("slug", 2 + Math.floor(wave / 8), 0.9);
    if (wave % 4 === 0) add("filament", 2 + Math.floor(wave / 10), 0.45);
    if (this.difficulty && (wave === Math.round(this.difficulty.waves / 2) || wave === this.difficulty.waves)) add("dynamo", 1, 1.5);
    return { units, total: units.length, preview: [...preview] };
  }

  private spawnDebugUnit(type: EnemyType, count: number, wave?: number) {
    if (!this.map || !this.difficulty) return;
    this.phase = type === "overload" ? "finale" : "wave";
    for (let i = 0; i < count; i += 1) this.spawnUnitInternal(type, wave ?? Math.max(1, this.wave || 1));
  }

  private spawnUnitInternal(type: EnemyType, wave: number) {
    if (!this.map || !this.difficulty) return;
    const spec = ENEMIES[type];
    const hp = type === "overload" ? spec.hp : waveHp(spec.hp, Math.max(1, wave), this.difficulty);
    const route = spec.flying ? this.buildFlightRoute() : this.buildGroundRoute();
    const start = route[0];
    this.units.push({
      id: this.nextId("unit"),
      type,
      x: start.x,
      y: start.y,
      hp,
      maxHp: hp,
      baseSpeed: spec.speed,
      speed: spec.speed,
      flying: spec.flying,
      route,
      routeIndex: 1,
      waypointIndex: 1,
      progress: 0,
      slowFactor: 1,
      slowUntil: 0,
      burnDps: 0,
      burnUntil: 0,
      invincible: type === "overload",
    });
  }

  private buildGroundRoute() {
    if (!this.map) return [];
    return [
      { ...tileCenter(this.map.entry.col, this.map.entry.row), col: this.map.entry.col, row: this.map.entry.row },
      ...this.pathTiles.map((tile) => ({ ...tileCenter(tile.col, tile.row), col: tile.col, row: tile.row })),
      { ...tileCenter(this.map.collector.col, this.map.collector.row), col: this.map.collector.col, row: this.map.collector.row },
    ];
  }

  private buildFlightRoute() {
    if (!this.map) return [];
    return [this.map.entry, ...this.map.waypoints.map((wp) => ({ col: wp.col, row: wp.row })), this.map.collector].map((tile) => ({ ...tileCenter(tile.col, tile.row), col: tile.col, row: tile.row }));
  }

  private updateUnits() {
    for (const unit of this.units) {
      unit.speed = unit.slowUntil > this.simTime ? unit.baseSpeed * unit.slowFactor : unit.baseSpeed;
      if (unit.slowUntil <= this.simTime) unit.slowFactor = 1;
      if (unit.burnUntil > this.simTime && !unit.invincible) this.damageUnit(unit, unit.burnDps * TICK, null);
      const target = unit.route[unit.routeIndex];
      if (!target) continue;
      const d = distance(unit.x, unit.y, target.x, target.y);
      const step = unit.speed * TICK;
      if (d <= step) {
        unit.x = target.x;
        unit.y = target.y;
        unit.routeIndex += 1;
        unit.waypointIndex = Math.min((this.map?.waypoints.length ?? 0) + 1, unit.routeIndex);
        if (unit.routeIndex >= unit.route.length) this.leak(unit);
      } else {
        unit.x += ((target.x - unit.x) / d) * step;
        unit.y += ((target.y - unit.y) / d) * step;
      }
      unit.progress += step;
    }
  }

  private getAura(tower: Tower) {
    if (tower.kind === "combo") {
      const combo = COMBOS.find((entry) => entry.id === tower.type);
      return combo?.aura ?? null;
    }
    if (tower.type === "regulator" && tower.quality) return { radius: BASE_TOWERS.regulator.auraRadius![tower.quality - 1], bonus: BASE_TOWERS.regulator.auraBonus![tower.quality - 1] };
    return null;
  }

  private getTowerStats(tower: Tower, auraBonus = 0) {
    if (tower.kind === "blocker" || tower.kind === "candidate") return null;
    if (tower.kind === "combo") {
      const combo = COMBOS.find((entry) => entry.id === tower.type);
      if (!combo) return null;
      return {
        damage: comboDamage(tower.level ?? 0, combo.damage) * (1 + auraBonus),
        range: comboRange(tower.level ?? 0, combo.range),
        fireRate: combo.fireRate,
        splash: combo.splash,
        chain: combo.chain,
        slow: combo.slow,
        burn: combo.burn,
        crit: combo.crit,
        multishot: combo.multishot,
        aura: combo.aura,
        abilities: combo.abilities,
      };
    }
    if (!tower.type || !tower.quality) return null;
    const spec = BASE_TOWERS[tower.type];
    if (tower.type === "regulator") {
      return {
        damage: 0,
        range: 0,
        fireRate: 0,
        auraRadius: spec.auraRadius![tower.quality - 1],
        auraBonus: spec.auraBonus![tower.quality - 1],
        abilities: ["aura"],
      };
    }
    return {
      damage: Math.round(spec.baseDamage * QUALITY_MULTS[tower.quality - 1] * (1 + auraBonus)),
      range: spec.range + 8 * (tower.quality - 1),
      fireRate: spec.fireRate,
      splash: spec.splashRadius?.[tower.quality - 1],
      chain: spec.chainLeaps ? { leaps: spec.chainLeaps[tower.quality - 1], range: 70, falloff: 0.7 } : undefined,
      slow: spec.slowAmounts ? { amount: spec.slowAmounts[tower.quality - 1], duration: 1.2 } : undefined,
      burn: spec.burnFrac ? { frac: spec.burnFrac, duration: spec.burnDuration ?? 2 } : undefined,
      abilities: [],
    };
  }

  private acquireTargets(tower: Tower, range: number, count: number) {
    const center = towerCenter(tower.col, tower.row);
    const valid = this.units.filter((unit) => distance(center.x, center.y, unit.x, unit.y) <= range);
    valid.sort((a, b) => this.targetScore(tower.targeting ?? "first", tower, a) - this.targetScore(tower.targeting ?? "first", tower, b));
    return valid.slice(0, count);
  }

  private targetScore(priority: Targeting, tower: Tower, unit: Unit) {
    const center = towerCenter(tower.col, tower.row);
    switch (priority) {
      case "first": return -unit.progress;
      case "last": return unit.progress;
      case "nearest": return distance(center.x, center.y, unit.x, unit.y);
      case "strongest": return -unit.hp;
      case "weakest": return unit.hp;
    }
  }

  private updateTowers() {
    const auraMap = new Map<string, number>();
    for (const auraSource of this.towers) {
      const aura = this.getAura(auraSource);
      if (!aura) continue;
      const center = towerCenter(auraSource.col, auraSource.row);
      for (const tower of this.towers) {
        if (tower.id === auraSource.id || tower.kind === "blocker" || tower.kind === "candidate") continue;
        if (tower.type === "regulator" && tower.kind !== "combo") continue;
        const tc = towerCenter(tower.col, tower.row);
        if (distance(center.x, center.y, tc.x, tc.y) <= aura.radius) auraMap.set(tower.id, Math.min(1, (auraMap.get(tower.id) ?? 0) + aura.bonus));
      }
    }

    for (const tower of this.towers) {
      tower.fireAnim = Math.max(0, tower.fireAnim - TICK);
      const stats = this.getTowerStats(tower, auraMap.get(tower.id) ?? 0);
      if (!stats || !stats.fireRate) continue;
      tower.cooldown -= TICK;
      if (tower.cooldown > 0) continue;
      const shots = stats.multishot ?? 1;
      const targets = this.acquireTargets(tower, stats.range, shots);
      if (!targets.length) continue;
      tower.cooldown = 1 / stats.fireRate;
      tower.fireAnim = 0.18;
      const center = towerCenter(tower.col, tower.row);
      tower.heading = Math.atan2(targets[0].y - center.y, targets[0].x - center.x);
      for (const target of targets) this.fireTower(tower, stats, target);
    }
  }

  private fireTower(tower: Tower, stats: NonNullable<ReturnType<Game["getTowerStats"]>>, target: Unit) {
    const center = towerCenter(tower.col, tower.row);
    const crit = !!stats.crit && this.rng.next() < stats.crit.chance;
    const damage = crit ? stats.damage * stats.crit!.mult : stats.damage;
    const payload: HitPayload = { damage, splash: stats.splash, slow: stats.slow, burn: stats.burn, crit };
    if (stats.chain) payload.chain = { ...stats.chain, slow: stats.slow, burn: stats.burn };

    if (tower.type === "coil" || (tower.kind === "combo" && stats.chain)) {
      this.resolveChain(tower.id, target, payload, payload.chain!);
      this.spawnFx("chain", target.x, target.y);
      this.assets.playSound("../assets/audio/sfx/chain.wav", this.muted);
      return;
    }

    const projectileType = tower.kind === "combo" ? "combo" : tower.type!;
    const speed = 700;
    const angle = Math.atan2(target.y - center.y, target.x - center.x);
    this.projectiles.push({
      id: this.nextId("proj"),
      sourceId: tower.id,
      targetId: target.id,
      x: center.x,
      y: center.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      type: projectileType,
      heading: angle,
      damage,
      ttl: 0.35,
      payload,
    });
    if (tower.type === "arcnode" || tower.type === "discharge" || (tower.kind === "combo" && stats.splash)) this.assets.playSound("../assets/audio/sfx/discharge.wav", this.muted);
    else if (tower.type === "emitter") this.assets.playSound("../assets/audio/sfx/zap_fast.wav", this.muted);
    else this.assets.playSound("../assets/audio/sfx/zap.wav", this.muted);
  }

  private resolveChain(sourceId: string, target: Unit, payload: HitPayload, chain: NonNullable<HitPayload["chain"]>) {
    let current: Unit | undefined = target;
    let damage = payload.damage;
    const hit = new Set<string>();
    for (let hop = 0; hop <= chain.leaps; hop += 1) {
      if (!current || hit.has(current.id)) break;
      hit.add(current.id);
      this.applyPayload(current, { ...payload, damage, chain: undefined }, sourceId);
      current = this.units
        .filter((unit) => !hit.has(unit.id) && distance(current!.x, current!.y, unit.x, unit.y) <= chain.range)
        .sort((a, b) => distance(current!.x, current!.y, a.x, a.y) - distance(current!.x, current!.y, b.x, b.y))[0];
      damage *= chain.falloff;
    }
  }

  private updateProjectiles() {
    for (const projectile of this.projectiles) {
      projectile.ttl -= TICK;
      projectile.x += projectile.vx * TICK;
      projectile.y += projectile.vy * TICK;
      const target = projectile.targetId ? this.units.find((unit) => unit.id === projectile.targetId) : null;
      if (!target) {
        projectile.ttl = -1;
        continue;
      }
      if (distance(projectile.x, projectile.y, target.x, target.y) <= 10 || projectile.ttl <= 0) {
        if (projectile.payload.splash) {
          this.spawnFx("discharge_ring", target.x, target.y);
          for (const unit of this.units.filter((candidate) => distance(candidate.x, candidate.y, target.x, target.y) <= projectile.payload.splash!)) this.applyPayload(unit, projectile.payload, projectile.sourceId);
        } else {
          this.applyPayload(target, projectile.payload, projectile.sourceId);
        }
        this.spawnFx("impact", target.x, target.y);
        projectile.ttl = -1;
      }
    }
  }

  private applyPayload(unit: Unit, payload: HitPayload, sourceId: string) {
    this.damageUnit(unit, payload.damage, sourceId);
    if (payload.slow) {
      unit.slowFactor = Math.min(unit.slowFactor, 1 - payload.slow.amount);
      unit.slowUntil = this.simTime + payload.slow.duration;
      this.spawnFx("slow", unit.x, unit.y);
    }
    if (payload.burn) {
      unit.burnDps = Math.max(unit.burnDps, payload.damage * payload.burn.frac);
      unit.burnUntil = this.simTime + payload.burn.duration;
      this.spawnFx("burn", unit.x, unit.y);
    }
  }

  private damageUnit(unit: Unit, amount: number, sourceId: string | null) {
    if (unit.invincible) {
      this.mazeRating += amount;
      return;
    }
    unit.hp -= amount;
    if (sourceId) {
      const tower = this.findTower(sourceId);
      if (tower) tower.damageDealt += amount;
    }
    if (unit.hp <= 0) {
      this.charge += ENEMIES[unit.type].bounty;
      if (sourceId) {
        const tower = this.findTower(sourceId);
        if (tower) tower.kills += 1;
      }
      this.spawnFx(unit.type === "dynamo" ? "death_big" : "death", unit.x, unit.y);
      this.assets.playSound("../assets/audio/sfx/kill.wav", this.muted);
      unit.hp = -1;
    }
  }

  private leak(unit: Unit) {
    if (unit.type === "overload") {
      unit.hp = -1;
      return;
    }
    this.integrity -= ENEMIES[unit.type].leak;
    this.spawnFx("leak", tileCenter(this.map!.collector.col, this.map!.collector.row).x, tileCenter(this.map!.collector.col, this.map!.collector.row).y);
    this.assets.playSound("../assets/audio/sfx/alarm.wav", this.muted);
    unit.hp = -1;
    if (this.integrity <= 0) {
      this.screen = "overload";
      this.phase = null;
      this.units = [];
      this.projectiles = [];
    }
  }

  private cleanup() {
    this.units = this.units.filter((unit) => unit.hp > 0);
    this.projectiles = this.projectiles.filter((projectile) => projectile.ttl > 0);
  }

  private spawnFx(name: string, x: number, y: number) {
    const system = this.assets.getParticle(`../assets/fx/${name}.json`);
    if (!system) return;
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const player = new ParticleCanvasPlayer(system, ctx, { clear: true, composite: "lighter" });
    this.fx.push({ id: this.nextId("fx"), systemId: name, canvas, player, x, y, life: 0, duration: system.durationMs / 1000 });
  }

  private updateFx() {
    for (const effect of this.fx) {
      effect.life += TICK;
      effect.player.update(TICK);
    }
    this.fx = this.fx.filter((effect) => effect.life <= effect.duration);
  }

  private setUnitHp(id: string, hp: number) {
    const unit = this.units.find((entry) => entry.id === id);
    if (!unit || unit.invincible) return;
    unit.hp = clamp(hp, 1, unit.maxHp);
  }

  private render() {
    this.ctx.clearRect(0, 0, STAGE_W, STAGE_H);
    if (this.screen === "title" || this.screen === "mapselect" || this.screen === "difficultyselect" || this.screen === "howto") {
      this.renderMenu();
      return;
    }
    this.renderBoard();
    this.renderHud();
    if (this.overlays.combos) this.renderComboOverlay();
    if (this.overlays.dmgBoard) this.renderDamageOverlay();
    if (this.screen === "paused") this.renderPauseMenu();
    if (this.screen === "victory" || this.screen === "overload") this.renderEndScreen(this.screen === "victory");
    if (this.debugOverlay) this.renderDebugOverlay();
  }

  private renderMenu() {
    const gradient = this.ctx.createLinearGradient(0, 0, STAGE_W, STAGE_H);
    gradient.addColorStop(0, "#0d161d");
    gradient.addColorStop(1, "#173443");
    this.ctx.fillStyle = gradient;
    this.ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    this.ctx.fillStyle = "#ffe9a8";
    this.ctx.font = "64px Courier New";
    this.ctx.fillText("ARC FOUNDRY", 100, 120);
    this.ctx.font = "20px Courier New";
    this.ctx.fillStyle = "#9ab2c2";
    this.ctx.fillText("Electro-industrial maze defense built from salvage and lightning.", 104, 156);

    if (this.screen === "title") {
      this.drawButton(100, 240, 300, 54, "SALVAGE", this.titleIndex === 0);
      this.drawButton(100, 310, 300, 54, "HOW TO PLAY", this.titleIndex === 1);
      return;
    }

    if (this.screen === "howto") {
      this.ctx.fillStyle = "#dce8ef";
      this.ctx.font = "18px Courier New";
      [
        "Goal: stop the Load before it reaches the Collector.",
        "STAMP drops a free 2x2 rock that rolls a component on placement.",
        "You get 5 stamps per build phase and keep exactly one new tower.",
        "Every unkept roll hardens into a blocker and lengthens the maze.",
        "Combine matching type+quality pairs to climb the quality ladder.",
        "UPGRADE QUALITY improves future roll odds. Combo upgrades cost Charge.",
        "Ground units follow ordered waypoint platforms through the shortest legal maze path.",
        "Filaments fly straight through the waypoint chain every fourth wave.",
        "Controls: B stamp, K keep, C combine, G downgrade, U upgrade, F speed, M mute.",
      ].forEach((line, index) => this.ctx.fillText(line, 100, 240 + index * 34));
      this.drawButton(100, 600, 220, 48, "BACK", this.titleIndex === 0);
      return;
    }

    if (this.screen === "mapselect") {
      this.ctx.fillStyle = "#dce8ef";
      this.ctx.font = "28px Courier New";
      this.ctx.fillText("MAP SELECT", 100, 210);
      (["substation", "switchyard", "transformer"] as MapId[]).forEach((id, index) => {
        const map = MAPS[id];
        this.drawCard(100, 240 + index * 120, 760, 94, map.name, map.blurb, this.titleIndex === index);
      });
      this.drawButton(100, 620, 220, 44, "BACK", this.titleIndex === 3);
      return;
    }

    this.ctx.fillStyle = "#dce8ef";
    this.ctx.font = "28px Courier New";
    this.ctx.fillText("DIFFICULTY SELECT", 100, 210);
    ([DIFFICULTIES.easy, DIFFICULTIES.medium, DIFFICULTIES.hard] as DifficultySpec[]).forEach((difficulty, index) => {
      this.drawCard(100, 240 + index * 120, 760, 94, difficulty.name, `${difficulty.waves} waves  |  HP scale ${difficulty.baseMult}/${difficulty.k}/${difficulty.c}/${difficulty.r}`, this.titleIndex === index);
    });
    this.drawButton(100, 620, 220, 44, "BACK", this.titleIndex === 3);
  }

  private drawCard(x: number, y: number, w: number, h: number, title: string, subtitle: string, selected: boolean) {
    this.ctx.fillStyle = selected ? "#214657" : "#12212c";
    this.ctx.strokeStyle = selected ? "#ffe9a8" : "#385668";
    this.ctx.fillRect(x, y, w, h);
    this.ctx.strokeRect(x, y, w, h);
    this.ctx.fillStyle = "#ffe9a8";
    this.ctx.font = "24px Courier New";
    this.ctx.fillText(title, x + 18, y + 34);
    this.ctx.fillStyle = "#dce8ef";
    this.ctx.font = "16px Courier New";
    this.ctx.fillText(subtitle, x + 18, y + 62);
  }

  private drawButton(x: number, y: number, w: number, h: number, label: string, active: boolean, disabled = false) {
    this.ctx.fillStyle = disabled ? "#1b2329" : active ? "#ffe9a8" : "#17303d";
    this.ctx.strokeStyle = active ? "#ffffff" : "#527084";
    this.ctx.fillRect(x, y, w, h);
    this.ctx.strokeRect(x, y, w, h);
    this.ctx.fillStyle = disabled ? "#607480" : active ? "#081015" : "#dce8ef";
    this.ctx.font = "20px Courier New";
    this.ctx.fillText(label, x + 14, y + h / 2 + 7);
  }

  private renderBoard() {
    this.ctx.fillStyle = "#0b1319";
    this.ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    const yard = this.assets.getImage("../assets/board/yard_tile.png");
    if (yard) {
      const pattern = this.ctx.createPattern(yard, "repeat");
      if (pattern) {
        this.ctx.fillStyle = pattern;
        this.ctx.fillRect(0, BOARD_Y, BOARD_W, 660);
      }
    } else {
      this.ctx.fillStyle = "#11181e";
      this.ctx.fillRect(0, BOARD_Y, BOARD_W, 660);
    }
    for (let row = 0; row < GRID_ROWS; row += 1) {
      for (let col = 0; col < GRID_COLS; col += 1) {
        this.ctx.strokeStyle = "rgba(170,210,225,0.08)";
        this.ctx.strokeRect(col * TILE, BOARD_Y + row * TILE, TILE, TILE);
      }
    }
    if (this.hoverMaze && this.pathTiles.length) {
      this.ctx.strokeStyle = "rgba(255,233,168,0.7)";
      this.ctx.lineWidth = 3;
      this.ctx.beginPath();
      this.pathTiles.forEach((tile, index) => {
        const point = tileCenter(tile.col, tile.row);
        if (index === 0) this.ctx.moveTo(point.x, point.y);
        else this.ctx.lineTo(point.x, point.y);
      });
      this.ctx.stroke();
      this.ctx.lineWidth = 1;
    }
    this.drawMapProps();
    this.drawTowers();
    this.drawProjectiles();
    this.drawUnits();
    this.drawFx();
    if (this.held?.active) this.drawHeldGhost();
  }

  private drawMapProps() {
    if (!this.map) return;
    const entry = this.assets.getImage("../assets/board/entry.png");
    const collector = this.assets.getImage("../assets/board/collector.png");
    const waypoint = this.assets.getImage("../assets/board/waypoint.png");
    const housing = this.assets.getImage("../assets/board/housing.png");

    if (entry) this.ctx.drawImage(entry, this.map.entry.col * TILE - 10, BOARD_Y + this.map.entry.row * TILE - 10, 40, 40);
    if (collector) this.ctx.drawImage(collector, this.map.collector.col * TILE - 10, BOARD_Y + this.map.collector.row * TILE - 10, 40, 40);

    for (const box of this.map.housings) {
      if (housing) this.ctx.drawImage(housing, box.c0 * TILE, BOARD_Y + box.r0 * TILE, (box.c1 - box.c0 + 1) * TILE, (box.r1 - box.r0 + 1) * TILE);
      else {
        this.ctx.fillStyle = "#353f48";
        this.ctx.fillRect(box.c0 * TILE, BOARD_Y + box.r0 * TILE, (box.c1 - box.c0 + 1) * TILE, (box.r1 - box.r0 + 1) * TILE);
      }
    }

    for (const wp of this.map.waypoints) {
      for (const tile of waypointTiles(wp.col, wp.row)) {
        this.ctx.fillStyle = "rgba(50,70,90,0.35)";
        this.ctx.fillRect(tile.col * TILE, BOARD_Y + tile.row * TILE, TILE, TILE);
        if (waypoint) this.ctx.drawImage(waypoint, tile.col * TILE, BOARD_Y + tile.row * TILE, TILE, TILE);
      }
      const center = tileCenter(wp.col, wp.row);
      this.ctx.fillStyle = "#ffe9a8";
      this.ctx.font = "16px Courier New";
      this.ctx.fillText(String(wp.index), center.x - 5, center.y + 6);
    }
  }

  private towerSpritePath(tower: Tower) {
    if (tower.kind === "blocker") return "../assets/components/blocker.png";
    if (tower.kind === "combo") return `../assets/components/combos/${tower.type}.png`;
    if (!tower.type || !tower.quality) return null;
    return `../assets/components/${tower.type}_${tower.quality}.png`;
  }

  private drawTowers() {
    for (const tower of this.towers) {
      const sprite = this.towerSpritePath(tower);
      const image = sprite ? this.assets.getImage(sprite) : null;
      const x = tower.col * TILE;
      const y = BOARD_Y + tower.row * TILE;
      if (image) this.ctx.drawImage(image, x, y, 40, 40);
      else {
        this.ctx.fillStyle = tower.kind === "blocker" ? "#45484a" : "#35525e";
        this.ctx.fillRect(x, y, 40, 40);
      }
      if (tower.kind !== "blocker") {
        this.ctx.fillStyle = "#f0f5f8";
        this.ctx.font = "10px Courier New";
        const tag = tower.kind === "combo" ? `L${tower.level}` : `T${tower.quality}`;
        this.ctx.fillText(tag, x + 2, y + 11);
      }
      if (tower.kind === "candidate") {
        this.ctx.strokeStyle = "#ffe9a8";
        this.ctx.strokeRect(x + 2, y + 2, 36, 36);
      }
      if (this.canCombine(tower)) {
        this.ctx.strokeStyle = this.selected === tower.id || this.combineSet.includes(tower.id) ? "#ffe9a8" : "rgba(120,210,255,0.55)";
        this.ctx.strokeRect(x + 1, y + 1, 38, 38);
      }
      if (this.selected === tower.id && tower.kind !== "blocker") {
        const stats = this.getTowerStats(tower);
        if (stats?.range) {
          const center = towerCenter(tower.col, tower.row);
          this.ctx.strokeStyle = "rgba(255,233,168,0.35)";
          this.ctx.beginPath();
          this.ctx.arc(center.x, center.y, stats.range, 0, Math.PI * 2);
          this.ctx.stroke();
        }
      }
    }
  }

  private canCombine(tower: Tower) {
    if (tower.kind === "blocker" || tower.kind === "combo") return false;
    return !!this.findRecipe(tower, []) || !!this.findQualityPartner(tower, []);
  }

  private drawProjectiles() {
    for (const projectile of this.projectiles) {
      const image = this.assets.getImage(`../assets/projectiles/${projectile.type}.png`);
      this.ctx.save();
      this.ctx.translate(projectile.x, projectile.y);
      this.ctx.rotate(projectile.heading);
      if (image) this.ctx.drawImage(image, -18, -8, 36, 16);
      else {
        this.ctx.fillStyle = "#bfe7ff";
        this.ctx.fillRect(-14, -3, 28, 6);
      }
      this.ctx.restore();
    }
  }

  private drawUnits() {
    for (const unit of this.units) {
      const image = this.assets.getImage(`../assets/load/${unit.type}.png`);
      const size = unit.type === "dynamo" || unit.type === "overload" ? 34 : 22;
      if (image) this.ctx.drawImage(image, unit.x - size / 2, unit.y - size / 2, size, size);
      else {
        this.ctx.fillStyle = unit.flying ? "#7fd0ff" : "#ffcb73";
        this.ctx.beginPath();
        this.ctx.arc(unit.x, unit.y, size / 2, 0, Math.PI * 2);
        this.ctx.fill();
      }
      this.ctx.fillStyle = "#0a1014";
      this.ctx.fillRect(unit.x - 14, unit.y - size / 2 - 8, 28, 4);
      if (!unit.invincible) {
        this.ctx.fillStyle = "#ff7f7f";
        this.ctx.fillRect(unit.x - 14, unit.y - size / 2 - 8, 28 * (unit.hp / unit.maxHp), 4);
      }
    }
  }

  private drawFx() {
    for (const effect of this.fx) this.ctx.drawImage(effect.canvas, effect.x - 48, effect.y - 48, 96, 96);
  }

  private drawHeldGhost() {
    if (!this.held) return;
    this.ctx.fillStyle = this.held.legal ? "rgba(70,208,122,0.24)" : "rgba(255,77,77,0.24)";
    this.ctx.strokeStyle = this.held.legal ? "#46d07a" : "#ff4d4d";
    this.ctx.fillRect(this.held.col * TILE, BOARD_Y + this.held.row * TILE, 40, 40);
    this.ctx.strokeRect(this.held.col * TILE, BOARD_Y + this.held.row * TILE, 40, 40);
  }

  private renderHud() {
    this.ctx.fillStyle = "#0c131a";
    this.ctx.fillRect(0, 0, STAGE_W, 56);
    this.ctx.fillRect(1000, 56, 280, 664);
    this.ctx.strokeStyle = "#284152";
    this.ctx.strokeRect(0, 0, STAGE_W, 56);
    this.ctx.strokeRect(1000, 56, 280, 664);

    this.ctx.fillStyle = "#dce8ef";
    this.ctx.font = "18px Courier New";
    this.ctx.fillText(`CHARGE ${this.charge}`, 18, 25);
    this.ctx.fillStyle = this.integrity <= 6 ? "#ff6b6b" : "#dce8ef";
    this.ctx.fillText(`GRID ${this.integrity}`, 18, 46);
    this.ctx.fillStyle = "#dce8ef";
    const waveText = this.phase === "build" ? "BUILD" : this.phase === "finale" ? "OVERLOAD" : `WAVE ${this.wave} / ${this.totalWaves}`;
    this.ctx.fillText(waveText, 180, 25);
    this.ctx.fillText(this.paused ? "PAUSED" : `MAZE ${this.mazeLength.toFixed(1)}t`, 320, 25);
    if (this.phase === "finale") this.ctx.fillText(`RATING ${Math.round(this.mazeRating)}`, 320, 46);
    this.drawButton(450, 8, 90, 36, "COMBOS", this.overlays.combos);
    this.drawButton(548, 8, 118, 36, "DMG BOARD", this.overlays.dmgBoard);

    for (const control of this.statusControls()) {
      this.drawButton(control.x, control.y, control.w, Math.max(36, control.h), control.label, control.action === "pause" ? !!control.state : false);
      if (control.action === "speed") {
        this.ctx.fillStyle = "#dce8ef";
        this.ctx.font = "14px Courier New";
        this.ctx.fillText(`${control.state}x`, control.x + 78, control.y + 23);
      }
    }

    this.ctx.fillStyle = "#ffe9a8";
    this.ctx.font = "18px Courier New";
    this.ctx.fillText(`R${this.refinement} QUALITY`, 1018, 84);
    this.ctx.fillStyle = "#dce8ef";
    this.ctx.font = "14px Courier New";
    REFINEMENT_ODDS[this.refinement].forEach((odds, index) => this.ctx.fillText(`T${index + 1} ${Math.round(odds * 100)}%`, 1020, 106 + index * 18));

    const upgradeLabel = this.refinement < 8 ? `UPGRADE QUALITY ${REFINEMENT_COSTS[this.refinement]}` : "UPGRADE QUALITY MAX";
    this.drawButton(1020, 175, 220, 42, upgradeLabel, false, this.refinement >= 8 || this.charge < (REFINEMENT_COSTS[this.refinement] ?? 0));
    this.drawButton(1020, 230, 220, 46, `STAMP FREE ${this.stampsLeft}/5`, !!this.held?.active, this.phase !== "build" || this.stampsLeft <= 0);

    if (this.selected) this.drawInspector();
    else this.drawNextWave();
  }

  private drawInspector() {
    const tower = this.findTower(this.selected!);
    if (!tower) return;
    const stats = this.getTowerStats(tower);
    this.ctx.fillStyle = "#ffe9a8";
    this.ctx.font = "18px Courier New";
    this.ctx.fillText("INSPECTOR", 1020, 320);
    this.ctx.fillStyle = "#dce8ef";
    this.ctx.font = "15px Courier New";
    const title = tower.kind === "combo"
      ? COMBOS.find((combo) => combo.id === tower.type)?.name ?? "Combo"
      : tower.kind === "blocker"
      ? "Blocker"
      : `${BASE_TOWERS[tower.type as ComponentType].name} ${tower.quality ? QUALITY_NAMES[tower.quality - 1] : ""}`;
    this.ctx.fillText(title, 1020, 346);
    if (tower.kind === "blocker") this.ctx.fillText("Inert wall. No fire, no refund.", 1020, 370);
    else if (tower.type === "regulator" && tower.kind !== "combo") this.ctx.fillText(`Aura ${Math.round((stats?.auraBonus ?? 0) * 100)}% / ${stats?.auraRadius ?? 0}px`, 1020, 370);
    else this.ctx.fillText(`DMG ${Math.round(stats?.damage ?? 0)}  RNG ${Math.round(stats?.range ?? 0)}  ROF ${(stats?.fireRate ?? 0).toFixed(2)}`, 1020, 370);
    if (tower.kind !== "blocker") this.ctx.fillText(`Kills ${tower.kills}  Dealt ${Math.round(tower.damageDealt)}`, 1020, 394);
    if (tower.targeting) this.ctx.fillText(`Target ${tower.targeting}`, 1020, 418);
    this.panelButtons().forEach((button) => this.drawButton(button.x, button.y, button.w, button.h, button.label, false, button.disabled));
  }

  private drawNextWave() {
    this.ctx.fillStyle = "#ffe9a8";
    this.ctx.font = "18px Courier New";
    this.ctx.fillText("NEXT WAVE", 1020, 320);
    this.ctx.fillStyle = "#dce8ef";
    this.ctx.font = "15px Courier New";
    (this.wavePlan?.preview ?? []).forEach((type, index) => this.ctx.fillText(ENEMIES[type].name, 1020, 350 + index * 20));
  }

  private renderComboOverlay() {
    this.ctx.fillStyle = "rgba(7,11,16,0.92)";
    this.ctx.fillRect(130, 90, 1010, 540);
    this.ctx.strokeStyle = "#426378";
    this.ctx.strokeRect(130, 90, 1010, 540);
    this.ctx.fillStyle = "#ffe9a8";
    this.ctx.font = "24px Courier New";
    this.ctx.fillText("COMBINATION TOWERS", 150, 120);
    this.ctx.font = "14px Courier New";
    COMBOS.forEach((combo, index) => {
      const y = 150 + index * 36;
      this.ctx.fillStyle = "#dce8ef";
      this.ctx.fillText(`${combo.name}  ${combo.recipe.map((piece) => `${BASE_TOWERS[piece.type].name}@${piece.quality}`).join(" + ")}`, 150, y);
      this.ctx.fillStyle = "#98c2d6";
      this.ctx.fillText(combo.desc, 730, y);
    });
  }

  private renderDamageOverlay() {
    this.ctx.fillStyle = "rgba(8,13,20,0.92)";
    this.ctx.fillRect(760, 100, 360, 420);
    this.ctx.strokeStyle = "#426378";
    this.ctx.strokeRect(760, 100, 360, 420);
    this.ctx.fillStyle = "#ffe9a8";
    this.ctx.font = "22px Courier New";
    this.ctx.fillText("DMG BOARD", 780, 128);
    this.ctx.font = "14px Courier New";
    this.towers
      .filter((tower) => tower.kind !== "blocker")
      .sort((a, b) => b.damageDealt - a.damageDealt)
      .slice(0, 12)
      .forEach((tower, index) => {
        this.ctx.fillStyle = "#dce8ef";
        this.ctx.fillText(`${index + 1}. ${tower.type ?? "blocker"}  ${Math.round(tower.damageDealt)} / ${tower.kills}`, 780, 160 + index * 24);
      });
  }

  private renderPauseMenu() {
    this.ctx.fillStyle = "rgba(4,6,10,0.74)";
    this.ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    this.ctx.fillStyle = "#ffe9a8";
    this.ctx.font = "40px Courier New";
    this.ctx.fillText("PAUSED", 520, 210);
    this.drawButton(500, 280, 280, 52, "Resume", this.titleIndex === 0);
    this.drawButton(500, 350, 280, 52, "Restart", this.titleIndex === 1);
    this.drawButton(500, 420, 280, 52, "Quit to menu", this.titleIndex === 2);
  }

  private renderEndScreen(victory: boolean) {
    this.ctx.fillStyle = "rgba(4,6,10,0.8)";
    this.ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    this.ctx.fillStyle = victory ? "#ffe9a8" : "#ff8b74";
    this.ctx.font = "42px Courier New";
    this.ctx.fillText(victory ? "VICTORY" : "OVERLOAD", 500, 190);
    this.ctx.fillStyle = "#dce8ef";
    this.ctx.font = "20px Courier New";
    if (victory) this.ctx.fillText(`Maze Rating ${Math.round(this.mazeRating)}`, 470, 250);
    this.ctx.fillText(`Wave ${this.wave} / ${this.totalWaves}`, 470, 286);
    this.ctx.fillText(`Grid Integrity ${this.integrity}`, 470, 322);
    this.drawButton(450, 390, 300, 54, victory ? "PLAY AGAIN" : "TRY AGAIN", this.titleIndex === 0);
    this.drawButton(450, 462, 300, 54, "MENU", this.titleIndex === 1);
  }

  private renderDebugOverlay() {
    const snap = this.snapshot();
    this.ctx.fillStyle = "rgba(0,0,0,0.78)";
    this.ctx.fillRect(16, 74, 320, 184);
    this.ctx.fillStyle = "#bdefff";
    this.ctx.font = "14px Courier New";
    [
      `screen ${snap.screen}`,
      `phase ${snap.phase}`,
      `paused ${snap.paused}`,
      `wave ${snap.wave}/${snap.totalWaves}`,
      `charge ${snap.charge}`,
      `integrity ${snap.integrity}`,
      `refinement ${snap.refinement}`,
      `stamps ${snap.stampsLeft}`,
      `speed ${snap.speed}`,
      `units ${snap.units.length}`,
      `selected ${snap.selected ?? "none"}`,
    ].forEach((line, index) => this.ctx.fillText(line, 28, 96 + index * 15));
  }

  private snapshot() {
    return {
      version: 2,
      screen: this.screen,
      phase: this.phase,
      paused: this.paused,
      map: this.map?.id ?? null,
      difficulty: this.difficulty?.id ?? null,
      wave: this.wave,
      totalWaves: this.totalWaves,
      waveActive: this.phase === "wave" || this.phase === "finale",
      charge: this.charge,
      integrity: this.integrity,
      refinement: this.refinement,
      qualityOdds: [...REFINEMENT_ODDS[this.refinement]],
      stampsLeft: this.stampsLeft,
      speed: SPEEDS[this.speedIndex],
      muted: this.muted,
      mazeLength: this.mazeLength,
      mazeRating: this.mazeRating,
      selected: this.selected,
      combineSet: [...this.combineSet],
      overlays: { ...this.overlays },
      held: this.held ? { ...this.held } : null,
      entry: this.map ? { ...this.map.entry } : { col: 0, row: 0 },
      collector: this.map ? { ...this.map.collector } : { col: 0, row: 0 },
      waypoints: this.map ? this.map.waypoints.map((wp) => ({ index: wp.index, col: wp.col, row: wp.row })) : [],
      units: this.units.map((unit) => ({
        id: unit.id,
        type: unit.type,
        x: unit.x,
        y: unit.y,
        hp: unit.hp,
        maxHp: unit.maxHp,
        speed: unit.speed,
        baseSpeed: unit.baseSpeed,
        flying: unit.flying,
        waypointIndex: unit.waypointIndex,
        progress: unit.progress,
        slowFactor: unit.slowFactor,
        slowUntil: unit.slowUntil,
        burnDps: unit.burnDps,
        burnUntil: unit.burnUntil,
        invincible: unit.invincible,
      })),
      towers: this.towers.map((tower) => {
        const stats = this.getTowerStats(tower);
        const aura = this.getAura(tower);
        return {
          id: tower.id,
          kind: tower.kind,
          type: tower.type,
          quality: tower.quality,
          level: tower.level,
          col: tower.col,
          row: tower.row,
          cx: towerCenter(tower.col, tower.row).x,
          cy: towerCenter(tower.col, tower.row).y,
          range: stats?.range ?? 0,
          damage: stats?.damage ?? 0,
          fireRate: stats?.fireRate ?? 0,
          targeting: tower.targeting,
          heading: tower.heading,
          firing: tower.fireAnim > 0,
          kills: tower.kills,
          damageDealt: tower.damageDealt,
          auraRadius: aura?.radius ?? 0,
          auraBonus: aura?.bonus ?? 0,
          abilities: stats?.abilities ?? [],
        };
      }),
      projectiles: this.projectiles.map((projectile) => ({
        id: projectile.id,
        x: projectile.x,
        y: projectile.y,
        vx: projectile.vx,
        vy: projectile.vy,
        type: projectile.type,
        heading: projectile.heading,
        damage: projectile.damage,
        targetId: projectile.targetId,
      })),
      simTime: this.simTime,
    };
  }

  private panelButtons(): MenuButton[] {
    const tower = this.selected ? this.findTower(this.selected) : null;
    if (!tower) return [];
    const buttons: MenuButton[] = [];
    const fixed = [
      { action: "keep", label: "KEEP", y: 448 },
      { action: "downgrade", label: tower.kind === "candidate" && tower.quality && tower.quality > 1 ? `DOWNGRADE T${tower.quality - 1}` : "DOWNGRADE", y: 488 },
      { action: "combine", label: "COMBINE", y: 528 },
      { action: "comborecipe", label: "COMBINE SPECIAL", y: 568 },
      { action: "comboupgrade", label: "UPGRADE", y: 608 },
      { action: "targeting", label: tower.targeting ? `TARGET ${tower.targeting}` : "TARGET", y: 648 },
      { action: "remove", label: "DISMANTLE", y: 688 },
    ];
    for (const slot of fixed) {
      if (slot.action === "targeting" && (tower.kind === "candidate" || tower.kind === "blocker" || tower.type === "regulator")) continue;
      buttons.push({ action: slot.action, label: slot.label, x: 1020, y: slot.y, w: 220, h: 32, disabled: this.panelActionDisabled(slot.action, tower) });
    }
    return buttons;
  }

  private panelActionDisabled(action: string, tower: Tower) {
    switch (action) {
      case "keep": return !(this.phase === "build" && tower.kind === "candidate");
      case "downgrade": return !(this.phase === "build" && tower.kind === "candidate" && !!tower.quality && tower.quality > 1);
      case "combine": return !(tower.kind !== "blocker" && tower.kind !== "combo" && !!this.findQualityPartner(tower, []));
      case "comborecipe": return !(tower.kind !== "blocker" && tower.kind !== "combo" && !!this.findRecipe(tower, []));
      case "comboupgrade": return !(tower.kind === "combo" && (tower.level ?? 0) < 3);
      case "targeting": return tower.kind === "candidate" || tower.kind === "blocker" || tower.type === "regulator";
      case "remove": return this.phase !== "build";
    }
    return true;
  }

  private menuButtons(): MenuButton[] {
    if (this.screen === "title") return [
      { action: "salvage", label: "SALVAGE", x: 100, y: 240, w: 300, h: 54, disabled: false },
      { action: "howto", label: "HOW TO PLAY", x: 100, y: 310, w: 300, h: 54, disabled: false },
    ];
    if (this.screen === "mapselect") return [
      { action: "map-substation", label: "The Substation", x: 100, y: 240, w: 760, h: 94, disabled: false },
      { action: "map-switchyard", label: "The Switchyard", x: 100, y: 360, w: 760, h: 94, disabled: false },
      { action: "map-transformer", label: "The Transformer Yard", x: 100, y: 480, w: 760, h: 94, disabled: false },
      { action: "back", label: "BACK", x: 100, y: 620, w: 220, h: 44, disabled: false },
    ];
    if (this.screen === "difficultyselect") return [
      { action: "difficulty-easy", label: "Easy", x: 100, y: 240, w: 760, h: 94, disabled: false },
      { action: "difficulty-medium", label: "Medium", x: 100, y: 360, w: 760, h: 94, disabled: false },
      { action: "difficulty-hard", label: "Hard", x: 100, y: 480, w: 760, h: 94, disabled: false },
      { action: "back", label: "BACK", x: 100, y: 620, w: 220, h: 44, disabled: false },
    ];
    if (this.screen === "howto") return [{ action: "back", label: "BACK", x: 100, y: 600, w: 220, h: 48, disabled: false }];
    if (this.screen === "paused") return [
      { action: "resume", label: "Resume", x: 500, y: 280, w: 280, h: 52, disabled: false },
      { action: "restart", label: "Restart", x: 500, y: 350, w: 280, h: 52, disabled: false },
      { action: "quit", label: "Quit to menu", x: 500, y: 420, w: 280, h: 52, disabled: false },
    ];
    if (this.screen === "victory" || this.screen === "overload") return [
      { action: "again", label: this.screen === "victory" ? "PLAY AGAIN" : "TRY AGAIN", x: 450, y: 390, w: 300, h: 54, disabled: false },
      { action: "menu", label: "MENU", x: 450, y: 462, w: 300, h: 54, disabled: false },
    ];
    return [];
  }

  private statusControls(): StatusControl[] {
    if (this.screen !== "playing") return [];
    return [
      { action: "speed", label: "SPEED", x: 1008, y: 8, w: 82, h: 36, state: SPEEDS[this.speedIndex] },
      { action: "pause", label: this.paused ? "RESUME" : "PAUSE", x: 1098, y: 8, w: 82, h: 36, state: this.paused },
      { action: "mute", label: this.muted ? "MUTED" : "AUDIO", x: 1188, y: 8, w: 82, h: 36, state: this.muted },
    ];
  }

  private toStage(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / STAGE_W, rect.height / STAGE_H);
    const drawWidth = STAGE_W * scale;
    const drawHeight = STAGE_H * scale;
    const offsetX = (rect.width - drawWidth) / 2;
    const offsetY = (rect.height - drawHeight) / 2;
    return {
      x: clamp((clientX - rect.left - offsetX) / scale, 0, STAGE_W),
      y: clamp((clientY - rect.top - offsetY) / scale, 0, STAGE_H),
    };
  }
}

const canvas = document.getElementById("game") as HTMLCanvasElement;
const game = new Game(canvas);
game.init();
