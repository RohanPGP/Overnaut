/* ==========================================================================
   OVERNAUT  -  game.js
   Sections: 1 helpers  2 game data  3 save/profile  4 audio  5 progression
             6 UI (lobby)  7 ship + enemy art  8 engine  9 boot
   ========================================================================== */
(() => {
'use strict';

/* ---------------------------------------------------------------- 1. helpers */
const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;

function fmt(n) {
  n = Math.floor(n);
  const a = Math.abs(n);
  const units = [[1e15, 'Qa'], [1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
  for (const [v, s] of units) {
    if (a >= v) {
      const x = n / v;
      let t = x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2);
      if (t.includes('.')) t = t.replace(/\.?0+$/, '');
      return t + s;
    }
  }
  return String(n);
}
const fmtFull = (n) => Math.floor(n).toLocaleString('en-US');
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function roundSig(x, d = 2) {
  const p = Math.pow(10, Math.floor(Math.log10(x)) - d + 1);
  return Math.round(x / p) * p;
}
const ladder = (base, g, n) => Array.from({ length: n }, (_, i) => roundSig(base * Math.pow(g, i), 2));

function hexToRgb(h) {
  h = h.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const rgba = (h, a) => { const [r, g, b] = hexToRgb(h); return `rgba(${r},${g},${b},${a})`; };
function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
const lighten = (h, t) => mix(h, '#ffffff', t);
const darken = (h, t) => mix(h, '#000000', t);

function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function seeded(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const todayStr = () => new Date().toDateString();
const yesterdayStr = () => { const d = new Date(); d.setDate(d.getDate() - 1); return d.toDateString(); };

const ic = (name, cls = '') => `<svg class="ic ${cls}"><use href="#i-${name}"/></svg>`;
const shardTag = (n) => `<span class="cur">${ic('shard', 'fill c-shard')}${fmt(n)}</span>`;
const keyTag = (n) => `<span class="cur">${ic('key', 'c-key')}${n}</span>`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------------------------------------------------------------- 2. game data */
const RARITY = {
  common:    { name: 'Common',    color: '#8d93a1' },
  rare:      { name: 'Rare',      color: '#4aa3ff' },
  epic:      { name: 'Epic',      color: '#a77bff' },
  legendary: { name: 'Legendary', color: '#f2a43a' },
  mythic:    { name: 'Mythic',    color: '#ff5b6e' },
  celestial: { name: 'Celestial', color: '#ffe9a8' }
};

const MODES = [
  {
    id: 'endless', name: 'Endless Overdrive', short: 'Endless', shard: 1, best: 'score',
    desc: 'The standard sortie. Waves keep climbing and bosses arrive on a timer. Last as long as you can.',
    rules: ['No time limit', 'Juggernaut every 26 seconds', 'Shard yield x1']
  },
  {
    id: 'blitz', name: 'Time Blitz', short: 'Blitz', shard: 1.5, best: 'score',
    desc: 'Ninety seconds on the clock. Orbs spawn fast, enemies hunt harder. Pure score attack.',
    rules: ['90 second timer', 'Double orb density', 'Shard yield x1.5']
  },
  {
    id: 'bossrush', name: 'Boss Rush', short: 'Boss Rush', shard: 2.5, best: 'score',
    desc: 'Only Juggernauts. Each wave brings more of them with more armor. Smaller escorts keep you moving.',
    rules: ['Bosses only, no drone waves', 'Boss count grows every clear', 'Shard yield x2.5']
  },
  {
    id: 'hardcore', name: 'Sudden Death', short: 'Sudden Death', shard: 3, best: 'score',
    desc: 'One hull point. No shields, no repairs. One mistake ends the run, and everything pays triple.',
    rules: ['1 hull, no shield, no repair', 'Score and shards x3', 'Not recommended for your first run']
  }
];

const DIFFS = [
  { id: 'cadet',     name: 'Cadet',     tag: 'Forgiving',  speed: 0.86, hp: 0.85, spawn: 0.8,  ramp: 0.8,  bullet: 0.8,  fire: 0.7,  boss: 0.85, shard: 0.6, score: 0.8, orb: 1.15,
    desc: 'Slower enemies, fewer shooters, softer bosses. Shard rewards are reduced.' },
  { id: 'pilot',     name: 'Pilot',     tag: 'Standard',   speed: 1,    hp: 1,    spawn: 1,    ramp: 1,    bullet: 1,    fire: 1,    boss: 1,    shard: 1,   score: 1,   orb: 1,
    desc: 'The intended challenge. Enemies shoot back and the swarm keeps growing.' },
  { id: 'veteran',   name: 'Veteran',   tag: 'Hard',       speed: 1.16, hp: 1.3,  spawn: 1.25, ramp: 1.3,  bullet: 1.15, fire: 1.3,  boss: 1.35, shard: 2,   score: 1.5, orb: 0.9,
    desc: 'Faster enemies, denser bullet patterns, tougher bosses. Twice the shards.' },
  { id: 'nightmare', name: 'Nightmare', tag: 'Brutal',     speed: 1.34, hp: 1.7,  spawn: 1.5,  ramp: 1.75, bullet: 1.3,  fire: 1.6,  boss: 1.8,  shard: 4.5, score: 2.5, orb: 0.8,
    desc: 'Enemy types arrive early and everything hits harder. 4.5x shards for those who can survive it.' }
];

/* Ship models are drawn from these shapes (see section 7).
   hull / wings are HALF outlines (y >= 0) that get mirrored. eng = engine nozzles. */
const SHIPS = [
  { id: 'vanguard', name: 'Vanguard MK-I', role: 'All-rounder', rarity: 'common', color: '#4cc9f0', accent: '#e9e6de',
    cost: 0, mult: 1, speed: 1.0, hull: 0, combo: 1.1,
    perks: ['Balanced frame', 'Combo timer +10%'], start: {},
    model: { hull: [[20, 0], [9, 3.4], [-9, 5], [-13, 2.6], [-13, 0]], wings: [[7, 3], [-5, 14], [-12, 14], [-9, 4]], cock: [5, 0, 4, 2.2], eng: [[-13, 2.4]] } },

  { id: 'interceptor', name: 'Phantom Striker', role: 'Speedster', rarity: 'rare', color: '#3ddc97', accent: '#d8fff0',
    cost: 12000, mult: 3, speed: 1.22, hull: 0, combo: 1.0, dashMult: 0.75,
    perks: ['+22% top speed', 'Phase Dash cooldown -25%'], start: {},
    model: { hull: [[27, 0], [4, 3], [-12, 4.2], [-17, 0]], wings: [[1, 3], [-10, 11], [-16, 11], [-11, 3.5]], cock: [9, 0, 5, 1.7], eng: [[-16, 1.6]] } },

  { id: 'titan', name: 'Aegis Dreadnought', role: 'Juggernaut', rarity: 'rare', color: '#f5b84a', accent: '#fff0cf',
    cost: 90000, mult: 10, speed: 0.95, hull: 2, combo: 1.05,
    perks: ['+2 max hull', 'Starts with an Aegis shield'], start: { shield: true },
    model: { hull: [[18, 0], [13, 6], [-6, 10], [-14, 8.5], [-14, 0]], wings: [[10, 8], [3, 17], [-12, 17], [-12, 9]], cock: [6, 0, 4.5, 3], eng: [[-14, 4]] } },

  { id: 'valkyrie', name: 'Solar Valkyrie', role: 'Blade dancer', rarity: 'epic', color: '#ff5d73', accent: '#ffe1e5',
    cost: 650000, mult: 35, speed: 1.1, hull: 1, combo: 1.15,
    perks: ['Starts with 2 plasma orbitals', '+1 max hull'], start: { orbitals: 2 },
    model: { hull: [[19, 0], [6, 3], [-8, 4], [-12, 0]], wings: [[8, 3], [-1, 20], [-8, 20], [-15, 11], [-8, 4]], cock: [5, 0, 3.5, 2], eng: [[-12, 1.8]] } },

  { id: 'tempest', name: 'Tempest Arc-Wing', role: 'Storm caller', rarity: 'epic', color: '#2fd6ee', accent: '#d7fbff',
    cost: 4800000, mult: 120, speed: 1.14, hull: 1, combo: 1.2,
    perks: ['Starts with Arc Tesla Coil lv 2', '+90px orb magnet'], start: { tesla: 2, magnet: 90 },
    model: { hull: [[22, 0], [5, 3.5], [-12, 5], [-14, 0]], wings: [[14, 5], [7, 16], [-14, 18], [-8, 6]], cock: [8, 0, 4, 1.8], eng: [[-14, 2.5], [-12, 8]] } },

  { id: 'spectre', name: 'Void Spectre', role: 'Phase assassin', rarity: 'legendary', color: '#b98cff', accent: '#efe3ff',
    cost: 38000000, mult: 400, speed: 1.28, hull: 1, combo: 1.25, dashMult: 0.6,
    perks: ['Shockwave Dash unlocked', 'Dash cooldown -40%', 'Fast frame'], start: { dashBlast: 1 },
    model: { hull: [[23, 0], [2, 4], [-16, 3], [-17, 0]], wings: [[5, 3], [-15, 19], [-9, 5]], cock: [7, 0, 4, 1.5], eng: [[-17, 1.4]] } },

  { id: 'helios', name: 'Helios Gunship', role: 'Artillery', rarity: 'legendary', color: '#ff8c42', accent: '#ffe6cf',
    cost: 280000000, mult: 1400, speed: 1.05, hull: 2, combo: 1.2,
    perks: ['Starts with Auto-Cannon lv 3', 'Tri-Spread installed', '+2 max hull'], start: { blaster: 3, spread: true },
    model: { hull: [[16, 0], [14, 7], [-8, 11], [-16, 7], [-16, 0]], wings: [[4, 9], [-2, 17], [-12, 17], [-14, 9]], cock: [5, 0, 4, 3], eng: [[-16, 3.5]], guns: [[14, 5.5, 8, 2.4]] } },

  { id: 'chronos', name: 'Chronos Harbinger', role: 'Time weaver', rarity: 'mythic', color: '#8c93ff', accent: '#e4e6ff',
    cost: 2100000000, mult: 5000, speed: 1.22, hull: 2, combo: 1.45,
    perks: ['Combo timer +45%', '+2 combo per orb', '+4s Overdrive'], start: { overdrive: 4, comboGain: 2 },
    model: { hull: [[21, 0], [3, 5], [-12, 6.5], [-13, 0]], wings: [[2, 5], [-10, 15], [-14, 12], [-12, 6]], cock: [6, 0, 4, 2.4], eng: [[-13, 3]], ring: 14 } },

  { id: 'leviathan', name: 'Abyssal Leviathan', role: 'Behemoth', rarity: 'mythic', color: '#2ec99a', accent: '#d8fff0',
    cost: 14000000000, mult: 17000, speed: 1.08, hull: 4, combo: 1.35,
    perks: ['+4 max hull', 'Aegis shield, 3 orbitals', 'Vampiric nanites installed'], start: { shield: true, orbitals: 3, vampiric: 1 },
    model: { hull: [[24, 0], [15, 8], [-4, 12], [-19, 10], [-19, 0]], wings: [[8, 10], [-4, 20], [-18, 18], [-18, 10]], cock: [8, 0, 5, 3.2], eng: [[-19, 4.5], [-17, 9]], plates: true } },

  { id: 'sovereign', name: 'Celestial Sovereign', role: 'Apex star-god', rarity: 'celestial', color: '#ffd95e', accent: '#fffbe8',
    cost: 50000000000, mult: 60000, speed: 1.32, hull: 3, combo: 1.6,
    perks: ['4 orbitals, Cannon lv 3, Tesla lv 3', 'Shockwave Dash, Aegis shield', 'Top shard yield in the game'],
    start: { shield: true, orbitals: 4, blaster: 3, tesla: 3, dashBlast: 1, comboGain: 2 },
    model: { hull: [[27, 0], [8, 5], [-12, 7], [-19, 0]], wings: [[10, 5], [1, 25], [-8, 21], [-21, 10], [-12, 6]], cock: [7, 0, 4.5, 2.6], eng: [[-19, 2.4], [-14, 8]], ring: 12, halo: true } }
];

/* Permanent tech. Costs climb with tier AND with rarity. Last tier of the dearest tech is 40B. */
const UPGRADES = [
  { key: 'magnet',    name: 'Graviton Core',      rarity: 'rare',      max: 6, costs: ladder(5000, 3.6, 6),
    eff: (l) => `Orb pickup radius +${l * 28}px` },
  { key: 'thrusters', name: 'Kinetic Thrusters',  rarity: 'rare',      max: 6, costs: ladder(8000, 3.8, 6),
    eff: (l) => `Flight speed +${l * 5}%` },
  { key: 'dash',      name: 'Phase Capacitor',    rarity: 'epic',      max: 6, costs: ladder(60000, 4.4, 6),
    eff: (l) => `Dash cooldown -${l * 9}%` },
  { key: 'chrono',    name: 'Chrono Stabilizer',  rarity: 'epic',      max: 6, costs: ladder(90000, 4.6, 6),
    eff: (l) => `Combo decays ${l * 10}% slower` },
  { key: 'hull',      name: 'Reinforced Armor',   rarity: 'legendary', max: 5, costs: ladder(400000, 6, 5),
    eff: (l) => `+${l} starting max hull` },
  { key: 'weapons',   name: 'Plasma Core',        rarity: 'legendary', max: 6, costs: ladder(1500000, 5.5, 6),
    eff: (l) => `All weapon damage +${l * 12}%` },
  { key: 'nova',      name: 'Nova Reactor',       rarity: 'mythic',    max: 5, costs: ladder(20000000, 6, 5),
    eff: (l) => `Nova charge +${l * 18}%, Overdrive +${(l * 0.7).toFixed(1)}s` },
  { key: 'shield',    name: 'Shield Matrix',      rarity: 'mythic',    max: 4, costs: ladder(50000000, 5.8, 4),
    eff: (l) => l === 0 ? 'None' : `Start with a shield, regrows every ${[0, 75, 60, 45, 30][l]}s` },
  { key: 'xp',        name: 'Neural Harvester',   rarity: 'celestial', max: 4, costs: ladder(120000000, 6.2, 4),
    eff: (l) => `Shards and run XP +${l * 60}%` },
  { key: 'bay',       name: 'Hardlight Bay',      rarity: 'celestial', max: 3, costs: [2000000000, 9000000000, 40000000000],
    eff: (l) => l === 0 ? 'None' : `Each run starts with ${l} free weapon augment${l > 1 ? 's' : ''}` }
];

/* Crates. Each one has its own silhouette (see crateSVG). Shard prices are a sink: the average
   drop from a purchased crate is below its price, keys are the profitable way to open them. */
const CRATES = [
  { id: 'scrap', name: 'Scrap Cache', rarity: 'common', keys: 1, shards: 4000,
    blurb: 'Salvaged plating bolted around a few loose parts.',
    contains: ['1.5K to 5K shards', 'Small pilot XP', '10% a key'] },
  { id: 'ion', name: 'Ion Strongbox', rarity: 'rare', keys: 2, shards: 90000,
    blurb: 'A pressurized hex case with its own power cell.',
    contains: ['30K to 120K shards', 'Pilot XP', '20% a key'] },
  { id: 'voidglass', name: 'Voidglass Reliquary', rarity: 'epic', keys: 5, shards: 4000000,
    blurb: 'Crystal faces that never quite hold still.',
    contains: ['1.2M to 5.5M shards', 'Up to 2 keys', '8% Shard Surge booster'] },
  { id: 'forge', name: 'Solar Forge Vault', rarity: 'legendary', keys: 12, shards: 200000000,
    blurb: 'A round bulkhead door that is warm to the touch.',
    contains: ['60M to 260M shards', '2 to 4 keys', '12% Shard Surge booster', '1.5% a ship unlock'] },
  { id: 'monolith', name: 'Eventide Monolith', rarity: 'mythic', keys: 25, shards: 6000000000,
    blurb: 'A black slab that hums at a pitch you feel in your teeth.',
    contains: ['1.6B to 8B shards', '3 to 6 keys', '15% Shard Surge booster', '3% a ship unlock'] },
  { id: 'ark', name: 'Genesis Ark', rarity: 'celestial', keys: 60, shards: 45000000000,
    blurb: 'Nested rings around something nobody has opened yet.',
    contains: ['14B to 62B shards', '6 to 12 keys', '20% Shard Surge booster', '5% a ship unlock'] }
];
const PITY_AT = 10;

/* In-run augments. lvl passed to apply() is the NEW level (1-based). */
const AUGMENTS = [
  { id: 'orbitals', code: 'ORB', kind: 'weapon', name: 'Plasma Orbitals', max: 6,
    desc: (l) => l === 1 ? 'An energy blade circles your ship, cutting enemies and shooting down bullets.' : 'One more orbiting blade.',
    apply: (g) => { g.mods.orbitals++; } },
  { id: 'blaster', code: 'CAN', kind: 'weapon', name: 'Pulse Auto-Cannon', max: 6,
    desc: (l) => l === 1 ? 'Fires bolts at the nearest enemy automatically.' : 'More damage and a faster fire rate.',
    apply: (g) => { g.mods.blaster++; } },
  { id: 'spread', code: 'TRI', kind: 'weapon', name: 'Tri-Spread Cannon', max: 1, req: (g) => g.mods.blaster > 0,
    desc: () => 'The Auto-Cannon fires three bolts in a fan.', apply: (g) => { g.mods.spread = true; } },
  { id: 'pierce', code: 'RAL', kind: 'weapon', name: 'Rail Rounds', max: 3, req: (g) => g.mods.blaster > 0,
    desc: (l) => `Cannon bolts punch through ${l} more enem${l > 1 ? 'ies' : 'y'}.`, apply: (g) => { g.mods.pierce++; } },
  { id: 'tesla', code: 'TSL', kind: 'weapon', name: 'Arc Tesla Coil', max: 5,
    desc: (l) => l === 1 ? 'Collecting an orb zaps nearby enemies with chain lightning.' : 'Longer chains and harder zaps.',
    apply: (g) => { g.mods.tesla++; } },
  { id: 'cryo', code: 'CRY', kind: 'system', name: 'Cryo Field', max: 3,
    desc: (l) => l === 1 ? 'A cold aura slows enemies that get close.' : 'Wider and colder aura.',
    apply: (g) => { g.mods.cryo++; } },
  { id: 'magnet', code: 'MAG', kind: 'system', name: 'Singularity Pull', max: 4,
    desc: () => 'Orb magnet radius +60px and faster pull.', apply: (g) => { g.mods.magnet += 60; } },
  { id: 'thrusters', code: 'AFT', kind: 'system', name: 'Afterburners', max: 5,
    desc: () => 'Ship speed +9% and dash cooldown -10%.', apply: (g) => { g.mods.speed *= 1.09; g.mods.dashCd *= 0.9; } },
  { id: 'dashblast', code: 'SHK', kind: 'system', name: 'Shockwave Dash', max: 3,
    desc: (l) => l === 1 ? 'Phase Dash releases a damaging blast.' : 'Bigger, harder blast and a shorter cooldown.',
    apply: (g) => { g.mods.dashBlast++; g.mods.dashCd *= 0.92; } },
  { id: 'combo', code: 'CMB', kind: 'system', name: 'Combo Overclock', max: 4,
    desc: () => '+1 combo per orb and slower combo decay.', apply: (g) => { g.mods.comboGain++; g.mods.comboDecay *= 0.86; } },
  { id: 'vampiric', code: 'VMP', kind: 'system', name: 'Vampiric Nanites', max: 3, hardcoreOff: true,
    desc: (l) => `Every ${[0, 35, 28, 22][l]} kills repair 1 hull, or grant a shield when full.`, apply: (g) => { g.mods.vampiric++; } },
  { id: 'alchemy', code: 'ALC', kind: 'utility', name: 'Shard Alchemy', max: 3,
    desc: () => 'Shard income for the rest of this run +60%.', apply: (g) => { g.mods.shardRun += 0.6; } },
  { id: 'plating', code: 'PLT', kind: 'utility', name: 'Hull Plating', max: 3, hardcoreOff: true,
    desc: () => '+1 max hull and repairs 1.', apply: (g) => { g.maxHull++; g.hull = Math.min(g.maxHull, g.hull + 1); } },
  { id: 'nova', code: 'NVS', kind: 'system', name: 'Nova Siphon', max: 3,
    desc: () => 'Kills charge Pulse Nova twice as fast. Overdrive +1.5s.', apply: (g) => { g.mods.novaGain += 1; g.mods.overdrive += 1.5; } },
  { id: 'repair', code: 'REP', kind: 'consumable', name: 'Nanite Repair', max: 99, hardcoreOff: true,
    desc: () => 'Repairs 1 hull, or grants a shield if you are at full hull. Can be taken repeatedly.',
    apply: (g) => { if (g.hull < g.maxHull) g.hull++; else g.shield = true; } },
  { id: 'overdrive', code: 'OVD', kind: 'consumable', name: 'Instant Overdrive', max: 99,
    desc: () => '6 seconds of Overdrive right now, and weapon damage +10% for the run.',
    apply: (g) => { g.overdriveT = Math.max(g.overdriveT, 6 + g.mods.overdrive); g.mods.dmg *= 1.1; } }
];

const TROPHIES = [
  { id: 't1',  name: 'First Contact',     desc: 'Destroy 50 enemies in total.',        reward: 8000,        check: (p) => p.stats.kills >= 50 },
  { id: 't2',  name: 'Orb Hoarder',       desc: 'Collect 500 pulse orbs.',             reward: 25000,       check: (p) => p.stats.orbs >= 500 },
  { id: 't3',  name: 'Juggernaut Slayer', desc: 'Defeat 5 Juggernauts.',               reward: 120000,      check: (p) => p.stats.bossKills >= 5 },
  { id: 't4',  name: 'Chain Reaction',    desc: 'Reach a x40 combo in one run.',       reward: 600000,      check: (p) => p.stats.maxCombo >= 40 },
  { id: 't5',  name: 'Seasoned',          desc: 'Complete 25 runs.',                   reward: 2500000,     check: (p) => p.stats.runs >= 25 },
  { id: 't6',  name: 'Ace Commander',     desc: 'Score 60,000 in a single run.',       reward: 10000000,    check: (p) => p.bestScore >= 60000 },
  { id: 't7',  name: 'Deep Space',        desc: 'Reach wave 10.',                      reward: 40000000,    check: (p) => p.stats.bestWave >= 10 },
  { id: 't8',  name: 'Overlord Breaker',  desc: 'Defeat 40 Juggernauts.',              reward: 150000000,   check: (p) => p.stats.bossKills >= 40 },
  { id: 't9',  name: 'Fleet Collector',   desc: 'Own 5 different ships.',              reward: 600000000,   check: (p) => p.ownedShips.length >= 5 },
  { id: 't10', name: 'Centurion',         desc: 'Complete 100 runs.',                  reward: 3000000000,  check: (p) => p.stats.runs >= 100 },
  { id: 't11', name: 'Star-God Ascent',   desc: 'Score 750,000 in a single run.',      reward: 12000000000, check: (p) => p.bestScore >= 750000 },
  { id: 't12', name: 'Grand Admiral',     desc: 'Own all 10 ships at once.',           reward: 25000000000, check: (p) => p.ownedShips.length >= 10 }
];

const MISSION_DEFS = {
  kills:  { label: (n) => `Destroy ${n} enemies`,              t: [50, 90, 140] },
  orbs:   { label: (n) => `Collect ${n} pulse orbs`,           t: [50, 90, 140] },
  bosses: { label: (n) => `Defeat ${n} Juggernaut${n > 1 ? 's' : ''}`, t: [1, 2, 3] },
  score:  { label: (n) => `Score ${fmt(n)} in one run`,        t: [8000, 20000, 45000], abs: true },
  wave:   { label: (n) => `Reach wave ${n} in one run`,        t: [4, 6, 8], abs: true },
  combo:  { label: (n) => `Hit a x${n} combo`,                 t: [15, 25, 35], abs: true }
};

const RANKS = [
  [1, 'Recruit'], [3, 'Ensign'], [6, 'Lieutenant'], [10, 'Wing Commander'], [15, 'Star Marshal'],
  [22, 'Grand Admiral'], [32, 'Fleet Sovereign'], [45, 'Celestial Overlord']
];
const rankName = (lvl) => { let n = RANKS[0][1]; for (const [l, name] of RANKS) if (lvl >= l) n = name; return n; };

const TIPS = [
  'Orbs are the engine of your score. Chain them before the combo bar empties.',
  'Phase Dash makes you invulnerable for a moment. Use it to cut through bullets, not just to run.',
  'Pulse Nova charges from kills and orbs. Save it for a boss wave or when you are surrounded.',
  'First augment of a run should usually be a weapon. Your ship has no gun until you install one.',
  'Higher difficulties pay far more shards. Cadet pays 0.6x, Nightmare pays 4.5x.',
  'Keys open crates with a better return than shards do. Pilot level-ups and daily rewards give keys.',
  'A Shard Surge booster doubles your next few runs. Pair it with a Veteran or Nightmare sortie.',
  'Ascension resets your shards, ships and tech but gives a permanent shard bonus. It gets stronger the further you push before resetting.',
  'Gunners keep their distance and fire in bursts. Orbitals shoot enemy bullets down.',
  'Dashers wind up before they charge. Step sideways when the red line appears.'
];

/* ---------------------------------------------------------------- 3. save / profile */
const SAVE_KEY = 'overnaut_save_v5';

const defaultProfile = () => ({
  v: 5,
  shards: 3000, keys: 3,
  bestScore: 0, modeBest: {},
  pilotLevel: 1, pilotXp: 0,
  selectedMode: 'endless', selectedDiff: 'pilot', selectedShip: 'vanguard',
  ownedShips: ['vanguard'], upgrades: {},
  claimedTrophies: [],
  stats: { runs: 0, kills: 0, bossKills: 0, maxCombo: 1, bestWave: 1, orbs: 0, playSec: 0 },
  daily: { day: '', missions: [] },
  streak: { count: 0, last: '' },
  pity: {},
  cores: 0, ascensions: 0, earnedCycle: 0, lifetime: 0,
  booster: { runs: 0, mult: 2 },
  avgRun: 3000,
  hints: {}, tutorialDone: false, guideSeen: false,
  settings: { sfx: true, vol: 0.6, shake: true, quality: 'high' }
});

function mergeDeep(base, src) {
  for (const k in src) {
    if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) mergeDeep(base[k], src[k]);
    else base[k] = src[k];
  }
  return base;
}

function loadProfile() {
  const base = defaultProfile();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const p = mergeDeep(base, JSON.parse(raw));
      p.ownedShips = p.ownedShips.filter((id) => SHIPS.some((s) => s.id === id));
      if (!p.ownedShips.includes('vanguard')) p.ownedShips.unshift('vanguard');
      if (!p.ownedShips.includes(p.selectedShip)) p.selectedShip = 'vanguard';
      return p;
    }
    // Carry the pilot over from the old build. The economy changed, so shards and ships start fresh.
    const old = localStorage.getItem('pulse_runner_overdrive_v4') || localStorage.getItem('pulse_runner_overdrive_v3');
    if (old) {
      const o = JSON.parse(old);
      base.pilotLevel = o.pilotLevel || 1; base.pilotXp = o.pilotXp || 0; base.bestScore = o.bestScore || 0;
      Object.assign(base.stats, o.stats || {});
      base.tutorialDone = true;
    }
  } catch (e) { /* storage blocked or corrupt: start clean */ }
  return base;
}

let profile = loadProfile();
let dirty = false;
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(profile)); } catch (e) { /* ignore */ } dirty = false; }
function saveSoon() { dirty = true; }
setInterval(() => { if (dirty) save(); }, 1500);
window.addEventListener('beforeunload', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); autoPause(); } });

const shipById = (id) => SHIPS.find((s) => s.id === id) || SHIPS[0];
const modeById = (id) => MODES.find((m) => m.id === id) || MODES[0];
const diffById = (id) => DIFFS.find((d) => d.id === id) || DIFFS[1];
const techLvl = (k) => profile.upgrades[k] || 0;
const ascMult = () => 1 + 0.25 * profile.cores;
const ascensionGain = () => Math.floor(Math.sqrt(profile.earnedCycle / 5e7));

function earn(n) {
  profile.shards += n; profile.earnedCycle += n; profile.lifetime += n;
  saveSoon();
}

/* ---------------------------------------------------------------- 4. audio */
let actx = null;
function tone(freq, type = 'sine', dur = 0.1, vol = 0.08, end = null, delay = 0) {
  if (!profile.settings.sfx) return;
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const t0 = actx.currentTime + delay;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (end) o.frequency.exponentialRampToValueAtTime(Math.max(20, end), t0 + dur);
    const v = vol * profile.settings.vol * 1.8;
    g.gain.setValueAtTime(v, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g); g.connect(actx.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  } catch (e) { /* audio unavailable */ }
}
const sfx = {
  click: () => tone(520, 'sine', 0.05, 0.05),
  ok: () => { tone(520, 'triangle', 0.1, 0.07, 700); tone(780, 'triangle', 0.14, 0.06, 1040, 0.07); },
  buy: () => { tone(440, 'triangle', 0.12, 0.08, 660); tone(660, 'triangle', 0.16, 0.08, 990, 0.08); },
  deny: () => tone(170, 'square', 0.12, 0.04, 110),
  orb: (c) => { const p = Math.min(1150, 480 + c * 14); tone(p, 'sine', 0.07, 0.05, p + 220); },
  shard: () => tone(700, 'triangle', 0.08, 0.05, 1050),
  hit: () => tone(150, 'sawtooth', 0.22, 0.1, 70),
  kill: (boss) => tone(boss ? 130 : 220, 'square', 0.1, 0.05, boss ? 60 : 420),
  nova: () => { tone(180, 'sawtooth', 0.34, 0.1, 640); tone(90, 'sine', 0.4, 0.1, 40); },
  dash: () => tone(420, 'sine', 0.12, 0.07, 900),
  level: () => { tone(520, 'triangle', 0.12, 0.08, 780); tone(780, 'triangle', 0.14, 0.08, 1170, 0.09); },
  boss: () => { tone(110, 'sawtooth', 0.45, 0.1, 50); tone(165, 'sawtooth', 0.45, 0.07, 70, 0.08); },
  power: () => tone(500, 'triangle', 0.18, 0.08, 940),
  shoot: () => tone(880, 'square', 0.035, 0.012, 640),
  crate: () => { tone(200, 'sawtooth', 0.5, 0.07, 420); tone(400, 'triangle', 0.5, 0.06, 1200, 0.25); }
};

/* ---------------------------------------------------------------- 5. progression */
function addPilotXp(amount) {
  profile.pilotXp += amount;
  let needed = profile.pilotLevel * 160;
  let ups = 0;
  while (profile.pilotXp >= needed) {
    profile.pilotXp -= needed;
    profile.pilotLevel++;
    const k = profile.pilotLevel % 5 === 0 ? 5 : 2;
    profile.keys += k;
    ups++;
    toast(`Rank ${profile.pilotLevel}: ${rankName(profile.pilotLevel)}`, `+${k} keys`, 'good');
    needed = profile.pilotLevel * 160;
  }
  saveSoon();
  return ups;
}

/* Daily streak ------------------------------------------------------ */
const STREAK_MULT = [1, 1.3, 1.7, 2.2, 3, 4, 6];
function nextStreakCount() { return profile.streak.last === yesterdayStr() ? profile.streak.count + 1 : (profile.streak.last === todayStr() ? profile.streak.count : 1); }
function streakReward(count) {
  const i = (count - 1) % 7;
  const base = 2000 + profile.avgRun * 1.8;
  return { shards: Math.round(base * STREAK_MULT[i]), keys: i === 6 ? 4 : i >= 3 ? 2 : 1 };
}
const dailyClaimed = () => profile.streak.last === todayStr();
function claimDaily() {
  if (dailyClaimed()) return;
  profile.streak.count = nextStreakCount();
  profile.streak.last = todayStr();
  const r = streakReward(profile.streak.count);
  earn(r.shards); profile.keys += r.keys;
  save(); sfx.buy();
  toast('Daily supply drop claimed', `+${fmt(r.shards)} shards, +${r.keys} key${r.keys > 1 ? 's' : ''}`, 'good');
  refreshAll();
}

/* Daily missions ---------------------------------------------------- */
function ensureDaily() {
  const t = todayStr();
  if (profile.daily.day === t && profile.daily.missions.length) return;
  const rnd = seeded(hashStr(t + ':ovn'));
  const pool = Object.keys(MISSION_DEFS).map((k) => [rnd(), k]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  profile.daily = {
    day: t,
    missions: [0, 1, 2].map((i) => ({ type: pool[i], target: MISSION_DEFS[pool[i]].t[i], progress: 0, claimed: false, tier: i }))
  };
  saveSoon();
}
function trackMission(type, amt = 1, absolute = false) {
  ensureDaily();
  for (const m of profile.daily.missions) {
    if (m.type !== type || m.claimed) continue;
    m.progress = Math.min(m.target, absolute ? Math.max(m.progress, amt) : m.progress + amt);
  }
  saveSoon();
}
const missionReward = (m) => ({ shards: Math.round(Math.max(2500, profile.avgRun * (0.5 + 0.4 * m.tier))), keys: m.tier === 2 ? 2 : 1 });
function claimMission(i) {
  const m = profile.daily.missions[i];
  if (!m || m.claimed || m.progress < m.target) return;
  const r = missionReward(m);
  m.claimed = true; earn(r.shards); profile.keys += r.keys;
  addPilotXp(60 + m.tier * 40);
  save(); sfx.buy();
  toast('Mission complete', `+${fmt(r.shards)} shards, +${r.keys} key${r.keys > 1 ? 's' : ''}`, 'good');
  refreshAll();
}

/* Trophies ---------------------------------------------------------- */
function claimTrophy(id) {
  const t = TROPHIES.find((x) => x.id === id);
  if (!t || profile.claimedTrophies.includes(id) || !t.check(profile)) return;
  profile.claimedTrophies.push(id);
  earn(t.reward); save(); sfx.buy();
  toast(`Trophy: ${t.name}`, `+${fmt(t.reward)} shards`, 'good');
  refreshAll();
}
const trophiesReady = () => TROPHIES.filter((t) => t.check(profile) && !profile.claimedTrophies.includes(t.id)).length;

/* Hangar ------------------------------------------------------------ */
function buyShip(id) {
  const s = shipById(id);
  if (profile.ownedShips.includes(id)) { profile.selectedShip = id; sfx.click(); save(); refreshAll(); return; }
  if (profile.shards < s.cost) { sfx.deny(); return; }
  profile.shards -= s.cost; profile.ownedShips.push(id); profile.selectedShip = id;
  save(); sfx.buy();
  toast(`${s.name} acquired`, 'Equipped and ready to launch', 'good');
  refreshAll();
}
function buyUpgrade(key) {
  const u = UPGRADES.find((x) => x.key === key);
  const lvl = techLvl(key);
  if (!u || lvl >= u.max) return;
  const cost = u.costs[lvl];
  if (profile.shards < cost) { sfx.deny(); return; }
  profile.shards -= cost; profile.upgrades[key] = lvl + 1;
  save(); sfx.buy();
  refreshAll();
}
function cheapestGoal() {
  const ship = SHIPS.filter((s) => !profile.ownedShips.includes(s.id)).sort((a, b) => a.cost - b.cost)[0];
  return ship || null;
}

/* Crates ------------------------------------------------------------ */
const CRATE_TABLE = {
  scrap:     { lo: 1500,        hi: 5000,        xp: 40,   keyP: 0.1, k: [1, 1],  boostP: 0,    shipP: 0,     shipCap: 0 },
  ion:       { lo: 30000,       hi: 120000,      xp: 120,  keyP: 0.2, k: [1, 1],  boostP: 0,    shipP: 0,     shipCap: 0 },
  voidglass: { lo: 1200000,     hi: 5500000,     xp: 300,  keyP: 0.6, k: [1, 2],  boostP: 0.08, shipP: 0,     shipCap: 0 },
  forge:     { lo: 60000000,    hi: 260000000,   xp: 700,  keyP: 1,   k: [2, 4],  boostP: 0.12, shipP: 0.015, shipCap: 280000000 },
  monolith:  { lo: 1600000000,  hi: 8000000000,  xp: 1500, keyP: 1,   k: [3, 6],  boostP: 0.15, shipP: 0.03,  shipCap: 14000000000 },
  ark:       { lo: 14000000000, hi: 62000000000, xp: 3000, keyP: 1,   k: [6, 12], boostP: 0.2,  shipP: 0.05,  shipCap: 50000000000 }
};

function rollCrate(c) {
  const T = CRATE_TABLE[c.id];
  const pity = profile.pity[c.id] || 0;
  const jackpot = pity >= PITY_AT - 1 || Math.random() < 0.05;
  profile.pity[c.id] = jackpot ? 0 : pity + 1;

  const res = { shards: Math.round(rand(T.lo, T.hi)), xp: T.xp, keys: 0, booster: false, ship: null, jackpot };
  if (Math.random() < T.keyP) res.keys = randInt(T.k[0], T.k[1]);
  if (Math.random() < T.boostP) res.booster = true;
  if (jackpot) { res.shards = Math.round(T.hi * 2); res.keys += 2; res.xp *= 2; res.booster = res.booster || T.boostP > 0; }

  if (T.shipP && (jackpot ? Math.random() < T.shipP * 3 : Math.random() < T.shipP)) {
    const pool = SHIPS.filter((s) => !profile.ownedShips.includes(s.id) && s.cost <= T.shipCap && s.cost > 0);
    if (pool.length) res.ship = pick(pool);
  }
  return res;
}

function openCrate(id, pay) {
  const c = CRATES.find((x) => x.id === id);
  if (!c) return;
  if (pay === 'key') { if (profile.keys < c.keys) { sfx.deny(); return; } profile.keys -= c.keys; }
  else { if (profile.shards < c.shards) { sfx.deny(); return; } profile.shards -= c.shards; }
  const res = rollCrate(c);
  earn(res.shards); profile.keys += res.keys; addPilotXp(res.xp);
  if (res.booster) { profile.booster.runs += 3; profile.booster.mult = 2; }
  if (res.ship) profile.ownedShips.push(res.ship.id);
  save();
  showCrateReveal(c, res);
  refreshAll(true);
}

/* Ascension --------------------------------------------------------- */
function doAscend() {
  const gain = ascensionGain();
  if (gain < 1) return;
  profile.cores += gain; profile.ascensions++;
  profile.shards = 3000; profile.earnedCycle = 0;
  profile.ownedShips = ['vanguard']; profile.selectedShip = 'vanguard';
  profile.upgrades = {}; profile.booster = { runs: 0, mult: 2 }; profile.avgRun = 3000;
  save(); sfx.crate();
  closeModal();
  toast('Ascended', `+${gain} core${gain > 1 ? 's' : ''}. Shard income is now x${ascMult().toFixed(2)}`, 'good');
  refreshAll();
}

/* ---------------------------------------------------------------- 6. UI (lobby) */
const UI = { tab: 'deploy', tutStep: 0, tipIdx: Math.floor(Math.random() * 100) };

function toast(title, sub = '', kind = '') {
  const root = $('#toastRoot');
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.innerHTML = `<b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}`;
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => { el.classList.remove('in'); setTimeout(() => el.remove(), 300); }, 3400);
  while (root.children.length > 4) root.firstChild.remove();
}

function openModal(html, cls = '', sticky = false) {
  $('#modalRoot').innerHTML = `<div class="modal-back" data-act="backdrop" ${sticky ? 'data-sticky="1"' : ''}><div class="modal-card ${cls}" role="dialog" aria-modal="true">${html}</div></div>`;
}
function closeModal() { $('#modalRoot').innerHTML = ''; }

/* --- header / tabs ------------------------------------------------------ */
function renderHeader() {
  $('#topShards').textContent = fmt(profile.shards);
  $('#chipShards').title = `Shards: ${fmtFull(profile.shards)}`;
  $('#topKeys').textContent = profile.keys;
  $('#chipCores').classList.toggle('hidden', profile.cores <= 0);
  $('#topCores').textContent = profile.cores;
  $('#rankMark').textContent = profile.pilotLevel;
  $('#pilotRank').textContent = rankName(profile.pilotLevel);
  $('#pilotXpFill').style.width = Math.min(100, (profile.pilotXp / (profile.pilotLevel * 160)) * 100) + '%';
}

function badgeState() {
  ensureDaily();
  return {
    deploy: !dailyClaimed() || profile.daily.missions.some((m) => !m.claimed && m.progress >= m.target),
    missions: false,
    hangar: SHIPS.some((s) => !profile.ownedShips.includes(s.id) && profile.shards >= s.cost),
    crates: profile.keys >= 2,
    career: trophiesReady() > 0 || ascensionGain() >= 1,
    guide: !profile.guideSeen
  };
}
function renderTabs() {
  const b = badgeState();
  $$('.tab').forEach((t) => {
    const id = t.dataset.tab;
    t.classList.toggle('is-active', id === UI.tab);
    t.classList.toggle('has-dot', !!b[id] && id !== UI.tab);
  });
}

function refreshAll() {
  renderHeader(); renderTabs();
  if ($('#lobby').classList.contains('hidden')) return;
  const wrap = $('#pageWrap'), st = wrap.scrollTop;
  $('#pageBody').innerHTML = PAGES[UI.tab]();
  wrap.scrollTop = st;
  afterRender();
}

function afterRender() {
  $$('canvas.ship-cv').forEach((c) => paintShipCanvas(c, shipById(c.dataset.ship)));
  $$('canvas.legend-cv').forEach((c) => paintEnemyCanvas(c, c.dataset.enemy));
  UI.deployCv = $('#deployShip');
}

/* --- small builders ------------------------------------------------------ */
const badge = (r) => `<span class="badge r-${r}">${RARITY[r].name}</span>`;
const bar = (pct, cls = '') => `<div class="bar ${cls}"><i style="width:${clamp(pct, 0, 100)}%"></i></div>`;
const meter = (label, pct) => `<div class="meter"><span>${label}</span>${bar(pct, 'thin')}</div>`;

/* --- pages --------------------------------------------------------------- */
const PAGES = {
  deploy() {
    ensureDaily();
    const mode = modeById(profile.selectedMode), D = diffById(profile.selectedDiff), ship = shipById(profile.selectedShip);
    const claimed = dailyClaimed();
    const sc = claimed ? profile.streak.count : nextStreakCount();
    const dayIdx = (sc - 1) % 7;
    const yieldNow = mode.shard * D.shard * ascMult();

    const days = STREAK_MULT.map((m, i) => {
      const r = streakReward(i + 1);
      const done = claimed ? i <= dayIdx : i < dayIdx;
      const today = !claimed && i === dayIdx;
      return `<div class="day ${done ? 'done' : ''} ${today ? 'today' : ''}"><span>Day ${i + 1}</span><b>${fmt(r.shards)}</b>${i === 6 ? '<em>+4 keys</em>' : ''}</div>`;
    }).join('');

    const ms = profile.daily.missions.map((m, i) => {
      const def = MISSION_DEFS[m.type], r = missionReward(m), ready = m.progress >= m.target && !m.claimed;
      return `<div class="mission ${m.claimed ? 'is-done' : ''} ${ready ? 'is-ready' : ''}">
        <div class="m-main"><div class="m-label">${def.label(m.target)}</div>${bar((m.progress / m.target) * 100, 'thin')}</div>
        <div class="m-prog">${fmt(m.progress)}/${fmt(m.target)}</div>
        <div class="m-reward">${shardTag(r.shards)}${keyTag(r.keys)}</div>
        <button class="btn sm ${ready ? 'primary' : 'ghost'}" data-act="claimMission" data-i="${i}" ${ready ? '' : 'disabled'}>${m.claimed ? 'Claimed' : 'Claim'}</button>
      </div>`;
    }).join('');

    const goal = cheapestGoal();
    let goalHtml;
    if (goal) {
      const pct = (profile.shards / goal.cost) * 100;
      const runs = Math.max(0, Math.ceil((goal.cost - profile.shards) / Math.max(1, profile.avgRun)));
      goalHtml = `<div class="panel pad goal">
        <div class="eyebrow">Next goal</div>
        <div class="goal-name"><span style="color:${goal.color}">${goal.name}</span> ${badge(goal.rarity)}</div>
        ${bar(pct)}
        <div class="goal-meta"><span>${fmt(profile.shards)} / ${fmt(goal.cost)}</span>
        <span>${profile.shards >= goal.cost ? 'You can afford it. Visit the Hangar.' : `About ${fmt(runs)} run${runs === 1 ? '' : 's'} at your recent pace`}</span></div>
      </div>`;
    } else goalHtml = `<div class="panel pad goal"><div class="eyebrow">Fleet</div><div class="goal-name">Every ship owned</div><p class="muted">Push your tech to the top, or Ascend for a permanent bonus.</p></div>`;

    const boost = profile.booster.runs > 0 ? `<div class="pill hot">Shard Surge x${profile.booster.mult}: ${profile.booster.runs} run${profile.booster.runs > 1 ? 's' : ''} left</div>` : '';
    const tip = TIPS[UI.tipIdx % TIPS.length];

    return `<section class="deploy">
      <div class="col-main">
        <div class="panel pad briefing">
          <div class="eyebrow">Next sortie</div>
          <h1 class="title">${mode.name}</h1>
          <p class="lead">${mode.desc}</p>
          <div class="chips">
            <span class="pill">${D.name}</span>
            <span class="pill gold">Shards x${yieldNow < 10 ? yieldNow.toFixed(2).replace(/\.?0+$/, '') : fmt(yieldNow)}</span>
            ${profile.cores ? `<span class="pill">Ascension x${ascMult().toFixed(2)}</span>` : ''}
            ${boost}
          </div>
          <div class="deploy-actions">
            <button class="btn primary xl" data-act="launch">${ic('play', 'fill')}<span>Launch sortie</span></button>
            <button class="btn ghost" data-act="tab" data-tab="missions">Change mode or difficulty</button>
          </div>
          <div class="tip"><b>Tip</b><span>${tip}</span></div>
        </div>

        <div class="panel pad">
          <div class="panel-head"><h3>Daily supply drop</h3><span class="muted">${claimed ? `Streak: ${profile.streak.count} day${profile.streak.count > 1 ? 's' : ''}. Back tomorrow.` : `Claim now to ${sc > 1 ? 'extend your streak to ' + sc + ' days' : 'start a streak'}`}</span></div>
          <div class="streak">${days}</div>
          <button class="btn ${claimed ? 'ghost' : 'primary'}" data-act="claimDaily" ${claimed ? 'disabled' : ''}>${claimed ? 'Claimed today' : 'Claim today\'s drop'}</button>
        </div>

        <div class="panel pad">
          <div class="panel-head"><h3>Daily missions</h3><span class="muted">Reset at midnight. Progress carries across runs.</span></div>
          <div class="missions">${ms}</div>
        </div>
      </div>

      <aside class="col-side">
        <div class="panel pad ship-panel r-${ship.rarity}">
          <div class="eyebrow">Active ship</div>
          <canvas id="deployShip" width="440" height="260"></canvas>
          <div class="ship-name" style="color:${ship.color}">${ship.name}</div>
          <div class="muted">${ship.role} ${badge(ship.rarity)}</div>
          <ul class="perks">${ship.perks.map((p) => `<li>${p}</li>`).join('')}</ul>
          <div class="ship-foot"><span class="muted">Shard yield</span><b>x${fmt(ship.mult)}</b></div>
          <button class="btn ghost block" data-act="tab" data-tab="hangar">Open hangar</button>
        </div>
        ${goalHtml}
      </aside>
    </section>`;
  },

  missions() {
    const modes = MODES.map((m) => {
      const active = profile.selectedMode === m.id;
      const best = profile.modeBest[m.id];
      return `<button class="panel pad mode-card ${active ? 'is-active' : ''}" data-act="selectMode" data-id="${m.id}">
        <div class="card-top"><h3>${m.name}</h3><span class="pill gold">x${m.shard} shards</span></div>
        <p>${m.desc}</p>
        <ul class="rules">${m.rules.map((r) => `<li>${r}</li>`).join('')}</ul>
        <div class="card-foot"><span class="muted">${best ? 'Best: ' + fmtFull(best) : 'No score yet'}</span><b>${active ? 'Selected' : 'Select'}</b></div>
      </button>`;
    }).join('');
    const diffs = DIFFS.map((d) => `<button class="diff ${profile.selectedDiff === d.id ? 'is-active' : ''}" data-act="selectDiff" data-id="${d.id}">
        <b>${d.name}</b><span class="tag-line">${d.tag}</span>
        <span class="muted">${d.desc}</span>
        <span class="pill gold">x${d.shard} shards</span>
      </button>`).join('');
    return `<section>
      <div class="page-head"><h2>Mission setup</h2><p class="muted">Mode changes the rules of the sortie. Difficulty changes how hard the enemies hit and how much each run pays.</p></div>
      <h3 class="sub">Mode</h3><div class="grid g2">${modes}</div>
      <h3 class="sub">Difficulty</h3><div class="diff-row">${diffs}</div>
      <div class="actions-row"><button class="btn primary xl" data-act="launch">${ic('play', 'fill')}<span>Launch sortie</span></button></div>
    </section>`;
  },

  hangar() {
    const ships = SHIPS.map((s) => {
      const owned = profile.ownedShips.includes(s.id), eq = profile.selectedShip === s.id;
      const can = profile.shards >= s.cost;
      const yieldPct = Math.max(6, (Math.log10(s.mult) / Math.log10(60000)) * 100);
      return `<article class="card ship r-${s.rarity} ${eq ? 'is-active' : ''} ${owned ? '' : 'locked'}">
        <canvas class="ship-cv" data-ship="${s.id}" width="440" height="240"></canvas>
        <div class="card-top"><h4 style="color:${s.color}">${s.name}</h4>${badge(s.rarity)}</div>
        <div class="muted">${s.role}</div>
        <ul class="perks">${s.perks.map((p) => `<li>${p}</li>`).join('')}</ul>
        <div class="meters">
          ${meter('Speed', ((s.speed - 0.9) / 0.45) * 100)}
          ${meter('Hull', ((3 + s.hull) / 7) * 100)}
          ${meter('Yield x' + fmt(s.mult), yieldPct)}
        </div>
        ${owned ? '' : (can ? '' : bar((profile.shards / s.cost) * 100, 'thin'))}
        <button class="btn ${eq ? 'ghost' : owned ? '' : can ? 'primary' : 'ghost'} block" data-act="buyShip" data-id="${s.id}" ${eq || (!owned && !can) ? 'disabled' : ''}>
          ${eq ? 'Equipped' : owned ? 'Equip' : `${ic('shard', 'fill c-shard')}${fmt(s.cost)}`}
        </button>
      </article>`;
    }).join('');

    const tech = UPGRADES.map((u) => {
      const l = techLvl(u.key), maxed = l >= u.max, cost = maxed ? 0 : u.costs[l];
      const can = !maxed && profile.shards >= cost;
      const pips = Array.from({ length: u.max }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('');
      return `<article class="card tech r-${u.rarity}">
        <div class="card-top"><h4>${u.name}</h4>${badge(u.rarity)}</div>
        <div class="pips-row">${pips}</div>
        <div class="eff"><span class="muted">Now</span><b>${u.eff(l)}</b></div>
        ${maxed ? '' : `<div class="eff"><span class="muted">Next</span><b>${u.eff(l + 1)}</b></div>`}
        ${!maxed && !can ? bar((profile.shards / cost) * 100, 'thin') : ''}
        <button class="btn ${can ? 'primary' : 'ghost'} block" data-act="buyUpgrade" data-key="${u.key}" ${can ? '' : 'disabled'}>
          ${maxed ? 'Maxed' : `${ic('shard', 'fill c-shard')}${fmt(cost)}`}
        </button>
      </article>`;
    }).join('');

    return `<section>
      <div class="page-head"><h2>Hangar</h2><p class="muted">Ships set your starting loadout and shard yield. Prices follow quality: from free up to ${fmt(SHIPS[9].cost)}.</p></div>
      <h3 class="sub">Ships</h3><div class="grid g3">${ships}</div>
      <h3 class="sub">Tech lab <span class="muted">permanent upgrades</span></h3><div class="grid g3">${tech}</div>
    </section>`;
  },

  crates() {
    const cards = CRATES.map((c) => {
      const pity = profile.pity[c.id] || 0;
      const canK = profile.keys >= c.keys, canS = profile.shards >= c.shards;
      return `<article class="card crate r-${c.rarity}">
        <div class="crate-art">${crateSVG(c.id, RARITY[c.rarity].color, 'c' + c.id)}</div>
        <div class="card-top"><h4>${c.name}</h4>${badge(c.rarity)}</div>
        <p class="muted">${c.blurb}</p>
        <ul class="perks">${c.contains.map((x) => `<li>${x}</li>`).join('')}</ul>
        <div class="pity"><span class="muted">Jackpot guaranteed in ${PITY_AT - pity} open${PITY_AT - pity === 1 ? '' : 's'}</span>${bar((pity / (PITY_AT - 1)) * 100, 'thin')}</div>
        <div class="two">
          <button class="btn ${canK ? 'primary' : 'ghost'}" data-act="openCrate" data-id="${c.id}" data-pay="key" ${canK ? '' : 'disabled'}>${ic('key', 'c-key')}${c.keys}</button>
          <button class="btn ghost" data-act="openCrate" data-id="${c.id}" data-pay="shard" ${canS ? '' : 'disabled'}>${ic('shard', 'fill c-shard')}${fmt(c.shards)}</button>
        </div>
      </article>`;
    }).join('');

    const codex = AUGMENTS.map((a) => `<div class="codex kind-${a.kind}"><b class="code">${a.code}</b><div><h5>${a.name}</h5><p class="muted">${a.desc(1)}</p></div></div>`).join('');

    return `<section>
      <div class="page-head"><h2>Crates</h2><p class="muted">Open with keys for the best return. Buying with shards costs more than the average drop, so it works as a shard sink and a gamble. Keys come from rank-ups, daily rewards, missions and chests.</p></div>
      <div class="grid g3">${cards}</div>
      <h3 class="sub">Run augment codex <span class="muted">${AUGMENTS.length} systems you can find while leveling in a run</span></h3>
      <div class="grid g3 codex-grid">${codex}</div>
    </section>`;
  },

  career() {
    const st = profile.stats;
    const tiles = [
      ['Runs', fmtFull(st.runs)], ['Enemies destroyed', fmtFull(st.kills)], ['Juggernauts', fmtFull(st.bossKills)],
      ['Best score', fmtFull(profile.bestScore)], ['Best combo', 'x' + st.maxCombo], ['Furthest wave', st.bestWave],
      ['Time flown', fmtTime(st.playSec)], ['Lifetime shards', fmt(profile.lifetime)]
    ].map(([k, v]) => `<div class="tile"><span class="muted">${k}</span><b>${v}</b></div>`).join('');

    const trophies = TROPHIES.map((t) => {
      const ok = t.check(profile), cl = profile.claimedTrophies.includes(t.id);
      return `<article class="card trophy ${ok && !cl ? 'is-ready' : ''} ${cl ? 'is-done' : ''}">
        <div class="card-top"><h4>${t.name}</h4>${cl ? ic('check', 'ok') : ok ? '' : ic('lock', 'dim')}</div>
        <p class="muted">${t.desc}</p>
        <button class="btn sm ${ok && !cl ? 'primary' : 'ghost'} block" data-act="claimTrophy" data-id="${t.id}" ${ok && !cl ? '' : 'disabled'}>${cl ? 'Claimed' : ok ? `Claim ${fmt(t.reward)}` : fmt(t.reward) + ' reward'}</button>
      </article>`;
    }).join('');

    const gain = ascensionGain();
    const nextNeeded = Math.pow(gain + 1, 2) * 5e7;
    return `<section>
      <div class="page-head"><h2>Career</h2><p class="muted">${rankName(profile.pilotLevel)}, rank ${profile.pilotLevel}</p></div>
      <div class="tiles">${tiles}</div>

      <div class="panel pad asc">
        <div class="asc-main">
          <div class="eyebrow">Ascension</div>
          <h3>Reset for a permanent shard bonus</h3>
          <p class="muted">Ascending resets shards, ships and tech. You keep keys, trophies, rank and stats, and gain cores. Each core adds +25% to all shard income, forever. This is how the top of the Hangar becomes reachable.</p>
        </div>
        <div class="asc-side">
          <div class="asc-line"><span class="muted">Cores now</span><b>${profile.cores} (x${ascMult().toFixed(2)})</b></div>
          <div class="asc-line"><span class="muted">Earned this cycle</span><b>${fmt(profile.earnedCycle)}</b></div>
          <div class="asc-line"><span class="muted">Cores on ascend</span><b>${gain}</b></div>
          ${bar((profile.earnedCycle / nextNeeded) * 100, 'thin')}
          <div class="muted small">${fmt(nextNeeded)} earned for ${gain + 1} core${gain ? 's' : ''}</div>
          <button class="btn ${gain >= 1 ? 'primary' : 'ghost'} block" data-act="ascendPrompt" ${gain >= 1 ? '' : 'disabled'}>Ascend</button>
        </div>
      </div>

      <h3 class="sub">Trophies</h3><div class="grid g4">${trophies}</div>
    </section>`;
  },

  guide() {
    const enemies = [
      ['drone', 'Drone', 'Chases you in a straight line. Die in one hit early on, tougher later.'],
      ['dasher', 'Dasher', 'Stops, aims with a red line, then charges. Sidestep when the line appears.'],
      ['gunner', 'Gunner', 'Keeps its distance and fires aimed bursts. Kill it or dash through its shots.'],
      ['tank', 'Tank', 'Slow and heavily armored. Sprays a ring of bullets every few seconds.'],
      ['splitter', 'Splitter', 'Breaks into two fast drones when destroyed.'],
      ['mine', 'Mine', 'Arms when you get close, then blows up after a short fuse. Leave the blast circle.'],
      ['boss', 'Juggernaut', 'Boss. Aimed volleys, radial bursts, summons, and a spiral phase under half health.']
    ].map(([id, n, d]) => `<div class="legend"><canvas class="legend-cv" data-enemy="${id}" width="120" height="120"></canvas><div><h5>${n}</h5><p class="muted">${d}</p></div></div>`).join('');

    const pickups = PICKUPS.map((p) => `<div class="legend small"><i class="swatch" style="background:${p.color}"></i><div><h5>${p.name}</h5><p class="muted">${p.desc}</p></div></div>`).join('');

    return `<section class="guide">
      <div class="page-head"><h2>Field guide</h2><p class="muted">Everything the game does, in one place.</p></div>

      <div class="grid g2">
        <div class="panel pad">
          <h3>Controls</h3>
          <table class="keys">
            <tr><td>Move</td><td><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows. Or hold the mouse / finger to fly toward it.</td></tr>
            <tr><td>Phase Dash</td><td><kbd>Shift</kbd> or <kbd>Z</kbd>. Short burst, brief invulnerability.</td></tr>
            <tr><td>Pulse Nova</td><td><kbd>Space</kbd> or <kbd>E</kbd>. Needs a full charge.</td></tr>
            <tr><td>Augments</td><td><kbd>U</kbd> opens the pick screen. <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> choose a card.</td></tr>
            <tr><td>Pause</td><td><kbd>P</kbd> or <kbd>Esc</kbd></td></tr>
          </table>
          <p class="muted">On a phone the Dash and Nova buttons sit at the bottom corners of the screen.</p>
        </div>
        <div class="panel pad">
          <h3>How a run works</h3>
          <ol class="steps">
            <li><b>Collect gold orbs.</b> Each one raises your combo, and the combo multiplies score. The bar drains, so keep chaining.</li>
            <li><b>Your ship starts unarmed.</b> Fill the XP bar at the top, then pick weapons and systems when the augment card appears.</li>
            <li><b>Charge Pulse Nova</b> with kills and orbs. It clears bullets and hits everything on screen.</li>
            <li><b>Complete the bounty</b> shown top center to spawn a chest. Chests and purple shards are your income.</li>
            <li><b>Juggernauts arrive on a timer.</b> Killing one drops a chest and a pile of shards.</li>
          </ol>
        </div>
      </div>

      <h3 class="sub">Enemies</h3>
      <div class="grid g2">${enemies}</div>

      <h3 class="sub">Pickups</h3>
      <div class="grid g3">${pickups}</div>

      <h3 class="sub">Progression</h3>
      <div class="grid g3">
        <div class="panel pad"><h4>Shards</h4><p class="muted">Earned in runs. Spend them in the Hangar on ships and permanent tech. Better ships multiply shard income.</p></div>
        <div class="panel pad"><h4>Keys</h4><p class="muted">Earned from rank-ups, daily rewards, missions and chests. Use them to open Crates.</p></div>
        <div class="panel pad"><h4>Ascension</h4><p class="muted">Late game reset in Career. Gives permanent shard income so the top ships stay reachable.</p></div>
      </div>

      <div class="actions-row"><button class="btn ghost" data-act="replayTutorial">Replay the intro tutorial</button></div>
    </section>`;
  }
};

/* --- crate art: one silhouette per tier --------------------------------- */
function crateSVG(id, color, uid) {
  const g = `url(#cg${uid})`, hi = lighten(color, 0.45), lo = darken(color, 0.55), mid = darken(color, 0.25);
  const defs = `<defs>
    <linearGradient id="cg${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${lighten(color, 0.2)}"/><stop offset="1" stop-color="${lo}"/></linearGradient>
    <radialGradient id="cr${uid}"><stop offset="0" stop-color="${color}" stop-opacity=".45"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>
    <radialGradient id="cc${uid}"><stop offset="0" stop-color="#fff"/><stop offset=".4" stop-color="${hi}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>
  </defs><circle cx="60" cy="62" r="58" fill="url(#cr${uid})"/>`;
  let art = '';
  switch (id) {
    case 'scrap':
      art = `<rect x="22" y="36" width="76" height="56" rx="3" fill="${g}" stroke="${hi}" stroke-width="1.5"/>
        <path d="M22 36l76 56M98 36L22 92" stroke="${lo}" stroke-width="5" opacity=".55"/>
        <rect x="22" y="36" width="76" height="9" fill="${lo}" opacity=".6"/><rect x="22" y="83" width="76" height="9" fill="${lo}" opacity=".6"/>
        ${[[28, 40], [92, 40], [28, 88], [92, 88]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.2" fill="${hi}"/>`).join('')}`;
      break;
    case 'ion':
      art = `<polygon points="60,16 96,37 96,81 60,102 24,81 24,37" fill="${g}" stroke="${hi}" stroke-width="1.6"/>
        <path d="M60 16v43M24 37l36 22M96 37L60 59M60 59v43" stroke="${lo}" stroke-width="2" opacity=".7" fill="none"/>
        <polygon points="60,40 78,50 78,70 60,80 42,70 42,50" fill="${lo}" stroke="${hi}" stroke-width="1"/>
        <circle cx="60" cy="60" r="13" fill="url(#cc${uid})"/>`;
      break;
    case 'voidglass':
      art = `<polygon points="60,8 92,50 60,112 28,50" fill="${g}" stroke="${hi}" stroke-width="1.6"/>
        <path d="M60 8v104M28 50h64M60 8L44 50l16 62M60 8l16 42-16 62" stroke="${hi}" stroke-width="1" opacity=".55" fill="none"/>
        <polygon points="44,50 60,8 76,50" fill="${hi}" opacity=".28"/>
        <polygon points="14,70 20,60 26,70 20,80" fill="${mid}" stroke="${hi}" stroke-width=".8"/><polygon points="96,34 101,27 106,34 101,41" fill="${mid}" stroke="${hi}" stroke-width=".8"/>`;
      break;
    case 'forge':
      art = `${Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * TAU; return `<path d="M${(60 + Math.cos(a) * 46).toFixed(1)} ${(62 + Math.sin(a) * 46).toFixed(1)}L${(60 + Math.cos(a) * 56).toFixed(1)} ${(62 + Math.sin(a) * 56).toFixed(1)}" stroke="${color}" stroke-width="3" stroke-linecap="round"/>`; }).join('')}
        <circle cx="60" cy="62" r="42" fill="${g}" stroke="${hi}" stroke-width="2"/>
        <circle cx="60" cy="62" r="31" fill="none" stroke="${lo}" stroke-width="5"/>
        ${Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * TAU + 0.3; return `<path d="M60 62L${(60 + Math.cos(a) * 31).toFixed(1)} ${(62 + Math.sin(a) * 31).toFixed(1)}" stroke="${hi}" stroke-width="3"/>`; }).join('')}
        <circle cx="60" cy="62" r="11" fill="${lo}" stroke="${hi}" stroke-width="2"/><circle cx="60" cy="62" r="5" fill="url(#cc${uid})"/>`;
      break;
    case 'monolith':
      art = `<polygon points="42,10 80,16 82,106 40,112" fill="${g}" stroke="${hi}" stroke-width="1.6"/>
        <polygon points="42,10 80,16 82,22 44,17" fill="${hi}" opacity=".4"/>
        ${[30, 44, 58, 72, 86].map((y, i) => `<path d="M${i % 2 ? 54 : 50} ${y}h${i % 2 ? 12 : 18}" stroke="${hi}" stroke-width="2.2" stroke-linecap="round" opacity="${0.5 + i * 0.1}"/>`).join('')}
        <circle cx="61" cy="62" r="20" fill="url(#cc${uid})" opacity=".55"/>
        <rect x="16" y="40" width="9" height="18" fill="${mid}" stroke="${hi}" stroke-width=".8" transform="rotate(-12 20 49)"/><rect x="96" y="70" width="8" height="15" fill="${mid}" stroke="${hi}" stroke-width=".8" transform="rotate(14 100 77)"/>`;
      break;
    default: // ark
      art = `<ellipse cx="60" cy="62" rx="52" ry="19" fill="none" stroke="${color}" stroke-width="3" transform="rotate(-24 60 62)" opacity=".9"/>
        <ellipse cx="60" cy="62" rx="52" ry="19" fill="none" stroke="${hi}" stroke-width="2" transform="rotate(36 60 62)" opacity=".8"/>
        <ellipse cx="60" cy="62" rx="52" ry="19" fill="none" stroke="${mid}" stroke-width="3" transform="rotate(96 60 62)" opacity=".9"/>
        <circle cx="60" cy="62" r="22" fill="${g}" stroke="${hi}" stroke-width="1.6"/>
        <circle cx="60" cy="62" r="13" fill="url(#cc${uid})"/>
        <path d="M60 4v8M60 112v8M8 62h8M104 62h8" stroke="${hi}" stroke-width="2" stroke-linecap="round"/>`;
  }
  return `<svg viewBox="0 0 120 124" xmlns="http://www.w3.org/2000/svg">${defs}${art}</svg>`;
}

function showCrateReveal(c, res) {
  const rar = RARITY[c.rarity];
  const rows = [`<div class="reward big">${ic('shard', 'fill c-shard')}<b>+${fmtFull(res.shards)}</b><span>shards</span></div>`];
  if (res.keys) rows.push(`<div class="reward">${ic('key', 'c-key')}<b>+${res.keys}</b><span>key${res.keys > 1 ? 's' : ''}</span></div>`);
  rows.push(`<div class="reward">${ic('career')}<b>+${fmt(res.xp)}</b><span>pilot XP</span></div>`);
  if (res.booster) rows.push(`<div class="reward hot">${ic('deploy')}<b>Shard Surge</b><span>x2 shards for your next 3 runs</span></div>`);
  if (res.ship) rows.push(`<div class="reward hot ship-unlock">${ic('hangar')}<b>${res.ship.name}</b><span>unlocked for free</span></div>`);
  openModal(`<div class="reveal r-${c.rarity}">
    <div class="reveal-art" id="revealArt">${crateSVG(c.id, rar.color, 'rv')}</div>
    <div class="reveal-body hidden" id="revealBody">
      ${res.jackpot ? '<div class="jackpot">Jackpot</div>' : ''}
      <h3>${c.name}</h3>
      <div class="rewards">${rows.join('')}</div>
      <button class="btn primary" data-act="closeModal">Collect</button>
    </div></div>`, 'reveal-card');
  sfx.crate();
  setTimeout(() => { const a = $('#revealArt'); if (a) a.classList.add('burst'); }, 700);
  setTimeout(() => { const b = $('#revealBody'), a = $('#revealArt'); if (b) { b.classList.remove('hidden'); b.classList.add('in'); } if (a) a.classList.add('done'); sfx.ok(); }, 1250);
}

/* --- tutorial, settings, confirms ---------------------------------------- */
const TUTORIAL = [
  { h: 'Welcome to Overnaut', p: 'You fly one starfighter inside a single arena. Survive, collect, and spend what you earn between sorties to build a stronger fleet.', hint: 'Takes about a minute.' },
  { h: 'Move and collect', p: 'Fly with WASD or the arrow keys, or hold the mouse or your finger to steer toward it. Gold orbs raise your combo, and the combo multiplies your score. The bar above it drains, so keep chaining orbs.', hint: 'Mouse / touch: hold to fly toward the pointer.' },
  { h: 'Two abilities', p: 'Phase Dash (Shift or Z) is a short burst with brief invulnerability, perfect for going through bullets. Pulse Nova (Space or E) clears bullets and hits everything on screen once its meter is full.', hint: 'Meters for both are at the bottom of the screen.' },
  { h: 'Level up during a run', p: 'Your ship starts without a gun. Kills and orbs fill the XP bar. When it fills, a glowing Augment button appears (or press U) and you choose weapons or systems for that run only.', hint: 'The first pick is guaranteed to include a weapon.' },
  { h: 'Spend between runs', p: 'Shards buy ships and permanent tech in the Hangar. Keys open Crates. The daily drop and missions on the Deploy tab are the quickest early income, and harder difficulties pay far more.', hint: 'Open the Guide tab any time for the full rundown.' }
];
function showTutorial() {
  const i = UI.tutStep, t = TUTORIAL[i], last = i === TUTORIAL.length - 1;
  openModal(`<div class="tutorial">
    <div class="eyebrow">Step ${i + 1} of ${TUTORIAL.length}</div>
    <h2>${t.h}</h2><p>${t.p}</p><p class="muted">${t.hint}</p>
    <div class="dots">${TUTORIAL.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
    <div class="modal-actions"><button class="btn ghost" data-act="tutSkip">${last ? 'Close' : 'Skip'}</button><button class="btn primary" data-act="tutNext">${last ? 'Start playing' : 'Next'}</button></div>
  </div>`, 'tut', true);
}

function showSettings() {
  const s = profile.settings;
  openModal(`<div class="settings">
    <div class="modal-title"><h2>Settings</h2><button class="icon-btn small" data-act="closeModal" aria-label="Close">${ic('close')}</button></div>
    <div class="row"><span>Sound effects</span><button class="btn sm ${s.sfx ? 'primary' : 'ghost'}" data-act="toggleSfx">${s.sfx ? 'On' : 'Off'}</button></div>
    <div class="row"><span>Volume</span><input id="volRange" type="range" min="0" max="1" step="0.05" value="${s.vol}"></div>
    <div class="row"><span>Screen shake</span><button class="btn sm ${s.shake ? 'primary' : 'ghost'}" data-act="toggleShake">${s.shake ? 'On' : 'Off'}</button></div>
    <div class="row"><span>Effects quality</span><button class="btn sm ghost" data-act="toggleQuality">${s.quality === 'high' ? 'High' : 'Low (faster)'}</button></div>
    <div class="row"><span>Intro tutorial</span><button class="btn sm ghost" data-act="replayTutorial">Replay</button></div>
    <div class="row danger"><span>Erase all progress</span><button class="btn sm danger" data-act="resetPrompt">Erase</button></div>
  </div>`);
}

function confirmModal(title, body, confirmAct, confirmLabel) {
  openModal(`<div class="confirm"><h2>${title}</h2><p>${body}</p>
    <div class="modal-actions"><button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn primary" data-act="${confirmAct}">${confirmLabel}</button></div></div>`);
}

/* --- action dispatcher --------------------------------------------------- */
const ACT = {
  backdrop: (d, t) => { if (!t.dataset.sticky) closeModal(); },
  closeModal: () => { closeModal(); sfx.click(); },
  tab: (d) => { UI.tab = d.tab; if (d.tab === 'guide') profile.guideSeen = true; if (d.tab === 'deploy') UI.tipIdx++; sfx.click(); $('#pageWrap').scrollTop = 0; refreshAll(); $('#pageWrap').scrollTop = 0; },
  launch: () => startRun(),
  selectMode: (d) => { profile.selectedMode = d.id; save(); sfx.click(); refreshAll(); },
  selectDiff: (d) => { profile.selectedDiff = d.id; save(); sfx.click(); refreshAll(); },
  buyShip: (d) => buyShip(d.id),
  buyUpgrade: (d) => buyUpgrade(d.key),
  claimDaily: () => claimDaily(),
  claimMission: (d) => claimMission(+d.i),
  claimTrophy: (d) => claimTrophy(d.id),
  openCrate: (d) => openCrate(d.id, d.pay),
  openSettings: () => { sfx.click(); showSettings(); },
  toggleSfx: () => { profile.settings.sfx = !profile.settings.sfx; save(); showSettings(); sfx.click(); },
  toggleShake: () => { profile.settings.shake = !profile.settings.shake; save(); showSettings(); },
  toggleQuality: () => { profile.settings.quality = profile.settings.quality === 'high' ? 'low' : 'high'; save(); showSettings(); },
  replayTutorial: () => { UI.tutStep = 0; showTutorial(); },
  tutNext: () => { sfx.click(); if (UI.tutStep >= TUTORIAL.length - 1) { profile.tutorialDone = true; save(); closeModal(); } else { UI.tutStep++; showTutorial(); } },
  tutSkip: () => { profile.tutorialDone = true; save(); closeModal(); },
  ascendPrompt: () => confirmModal('Ascend?', `You will gain <b>${ascensionGain()} core${ascensionGain() > 1 ? 's' : ''}</b> (shard income x${(1 + 0.25 * (profile.cores + ascensionGain())).toFixed(2)}). Shards, ships and tech reset. Keys, trophies, rank and stats stay.`, 'ascendConfirm', 'Ascend'),
  ascendConfirm: () => doAscend(),
  resetPrompt: () => confirmModal('Erase everything?', 'This deletes your pilot, ships, tech and progress on this device. It cannot be undone.', 'resetConfirm', 'Erase'),
  resetConfirm: () => { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } window.removeEventListener('beforeunload', save); location.reload(); },
  /* in-run */
  pause: () => pauseGame(true), resume: () => pauseGame(false), quit: () => quitRun(), retry: () => startRun(), lobby: () => returnToLobby(),
  openDraft: () => openDraft(), pickAug: (d) => pickAugment(d.id), reroll: () => rerollDraft(), deferDraft: () => closeDraft(),
  dash: () => triggerDash(), nova: () => triggerNova()
};

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const a = t.dataset.act;
  if (a === 'backdrop' && e.target !== t) return;
  if (t.disabled) return;
  const fn = ACT[a];
  if (fn) fn(t.dataset, t, e);
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'volRange') { profile.settings.vol = +e.target.value; saveSoon(); sfx.click(); }
});

/* ---------------------------------------------------------------- 7. ship + enemy art */
const PICKUPS = [
  { id: 'overdrive', name: 'Overdrive Core', color: '#c084fc', desc: 'Pulls orbs in and lets you smash through enemies for a few seconds.' },
  { id: 'freeze',    name: 'Chrono Freeze',  color: '#4cc9f0', desc: 'Slows every enemy and bullet to a crawl.' },
  { id: 'shield',    name: 'Aegis Shield',   color: '#3ddc97', desc: 'Absorbs the next hit you would take.' },
  { id: 'vortex',    name: 'Vortex Pulse',   color: '#f5b84a', desc: 'Drags every orb on screen to your ship.' },
  { id: 'repair',    name: 'Nano Repair',    color: '#ff5d73', desc: 'Repairs one hull point. Uncommon.' },
  { id: 'cell',      name: 'Nova Cell',      color: '#e9e6de', desc: 'Adds a large chunk of Pulse Nova charge.' }
];

const ENEMY = {
  drone:    { r: 12, hp: 1, speed: 100, score: 100, color: '#ef4b5f' },
  dasher:   { r: 10, hp: 1, speed: 110, score: 140, color: '#ff8a3d' },
  gunner:   { r: 13, hp: 2, speed: 82,  score: 180, color: '#b58cff' },
  tank:     { r: 19, hp: 5, speed: 60,  score: 260, color: '#8fa0c4' },
  splitter: { r: 16, hp: 3, speed: 88,  score: 200, color: '#7ed957' },
  mine:     { r: 11, hp: 2, speed: 46,  score: 160, color: '#f2c94c' },
  splitlet: { r: 8,  hp: 1, speed: 150, score: 60,  color: '#7ed957' },
  boss:     { r: 28, hp: 100, speed: 70, score: 1200, color: '#ff4458' }
};

/* Pre-rendered soft glows. Drawing a cached sprite additively is far cheaper than shadowBlur. */
const glowCache = new Map();
function glowSprite(color, r) {
  const rr = Math.max(6, Math.round(r / 6) * 6);
  const key = color + rr;
  let c = glowCache.get(key);
  if (!c) {
    c = document.createElement('canvas'); c.width = c.height = rr * 2;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(rr, rr, 0, rr, rr, rr);
    gr.addColorStop(0, rgba(color, 0.95)); gr.addColorStop(0.22, rgba(color, 0.4)); gr.addColorStop(0.6, rgba(color, 0.1)); gr.addColorStop(1, rgba(color, 0));
    g.fillStyle = gr; g.fillRect(0, 0, rr * 2, rr * 2);
    glowCache.set(key, c);
  }
  return c;
}
function drawGlow(c, x, y, r, color, a = 1) {
  const prevOp = c.globalCompositeOperation, prevA = c.globalAlpha;
  c.globalCompositeOperation = 'lighter'; c.globalAlpha = prevA * a;
  c.drawImage(glowSprite(color, r), x - r, y - r, r * 2, r * 2);
  c.globalCompositeOperation = prevOp; c.globalAlpha = prevA;
}

function mirrorPoly(c, pts) {
  c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
  for (let i = pts.length - 1; i >= 0; i--) c.lineTo(pts[i][0], -pts[i][1]);
  c.closePath();
}
function polyPath(c, n, r, rot = 0) {
  c.beginPath();
  for (let i = 0; i < n; i++) { const a = rot + (i / n) * TAU; const x = Math.cos(a) * r, y = Math.sin(a) * r; i ? c.lineTo(x, y) : c.moveTo(x, y); }
  c.closePath();
}
function starPath(c, ro, ri, n, rot = 0) {
  c.beginPath();
  for (let i = 0; i < n * 2; i++) { const a = rot + (i / (n * 2)) * TAU; const r = i % 2 ? ri : ro; const x = Math.cos(a) * r, y = Math.sin(a) * r; i ? c.lineTo(x, y) : c.moveTo(x, y); }
  c.closePath();
}

/* Ship faces +x. o: { scale, thrust 0..1, t, tint } */
function drawShip(c, ship, o = {}) {
  const m = ship.model, col = o.tint || ship.color, acc = ship.accent, t = o.t || 0;
  const thrust = o.thrust === undefined ? 1 : o.thrust;
  c.save();
  if (o.scale) c.scale(o.scale, o.scale);

  if (thrust > 0.02) {
    c.save(); c.globalCompositeOperation = 'lighter';
    for (const [ex, ey] of m.eng) {
      for (const sy of (ey === 0 ? [1] : [1, -1])) {
        const len = (8 + thrust * 14) * (0.82 + 0.18 * Math.sin(t * 38 + ey * 3 + sy));
        const g = c.createLinearGradient(ex, 0, ex - len, 0);
        g.addColorStop(0, rgba('#ffffff', 0.95)); g.addColorStop(0.28, rgba(lighten(col, 0.3), 0.8)); g.addColorStop(1, rgba(col, 0));
        c.fillStyle = g;
        c.beginPath(); c.moveTo(ex + 1, ey * sy - 2.3); c.lineTo(ex - len, ey * sy); c.lineTo(ex + 1, ey * sy + 2.3); c.closePath(); c.fill();
      }
    }
    c.restore();
  }

  const wg = c.createLinearGradient(-20, 0, 24, 0);
  wg.addColorStop(0, darken(col, 0.6)); wg.addColorStop(1, darken(col, 0.18));
  c.fillStyle = wg; mirrorPoly(c, m.wings); c.fill();
  c.strokeStyle = rgba(lighten(col, 0.45), 0.55); c.lineWidth = 0.8; c.stroke();

  if (m.guns) for (const [x, y, w, h] of m.guns) { c.fillStyle = darken(col, 0.5); c.strokeStyle = rgba(acc, 0.5); c.lineWidth = 0.6; for (const sy of [1, -1]) { c.fillRect(x, sy * y - h / 2, w, h); c.strokeRect(x, sy * y - h / 2, w, h); } }

  const hg = c.createLinearGradient(-16, 0, 28, 0);
  hg.addColorStop(0, darken(col, 0.4)); hg.addColorStop(0.55, col); hg.addColorStop(1, lighten(col, 0.4));
  mirrorPoly(c, m.hull); c.fillStyle = hg; c.fill();
  c.strokeStyle = rgba(acc, 0.75); c.lineWidth = 0.9; c.stroke();

  const tail = m.hull[m.hull.length - 1][0];
  c.strokeStyle = rgba(acc, 0.45); c.lineWidth = 0.8;
  c.beginPath(); c.moveTo(m.hull[0][0] - 3, 0); c.lineTo(tail + 3, 0); c.stroke();
  if (m.plates) { c.strokeStyle = rgba(acc, 0.35); for (const x of [8, 0, -8]) { c.beginPath(); c.moveTo(x, -9); c.lineTo(x - 2, 9); c.stroke(); } }

  if (m.ring) {
    c.strokeStyle = rgba(acc, 0.65); c.lineWidth = 1.1; c.beginPath(); c.arc(-2, 0, m.ring, 0, TAU); c.stroke();
    c.fillStyle = lighten(col, 0.7);
    for (let i = 0; i < 3; i++) { const a = t * 1.6 + (i / 3) * TAU; c.beginPath(); c.arc(-2 + Math.cos(a) * m.ring, Math.sin(a) * m.ring, 1.5, 0, TAU); c.fill(); }
  }
  if (m.halo) {
    c.save(); c.globalCompositeOperation = 'lighter';
    c.strokeStyle = rgba('#fff2b0', 0.35 + 0.15 * Math.sin(t * 3)); c.lineWidth = 1.4;
    c.beginPath(); c.arc(-2, 0, m.ring + 9, 0, TAU); c.stroke();
    c.restore();
  }

  const [cx0, cy0, rx, ry] = m.cock;
  const cg = c.createRadialGradient(cx0 - 1, cy0 - 0.6, 0.4, cx0, cy0, rx);
  cg.addColorStop(0, '#ffffff'); cg.addColorStop(0.5, lighten(col, 0.65)); cg.addColorStop(1, darken(col, 0.35));
  c.fillStyle = cg; c.beginPath(); c.ellipse(cx0, cy0, rx, ry, 0, 0, TAU); c.fill();
  c.restore();
}

function paintShipCanvas(cv, ship, t = 0) {
  const c = cv.getContext('2d'), W = cv.width, H = cv.height;
  c.clearRect(0, 0, W, H);
  const g = c.createRadialGradient(W / 2, H / 2, 4, W / 2, H / 2, W * 0.5);
  g.addColorStop(0, rgba(ship.color, 0.2)); g.addColorStop(1, rgba(ship.color, 0));
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.strokeStyle = 'rgba(255,255,255,0.05)'; c.lineWidth = 1;
  for (let x = 0; x <= W; x += 44) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
  for (let y = 0; y <= H; y += 44) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  const s = H / 72;
  c.save();
  c.translate(W / 2, H / 2 + Math.sin(t * 2) * 3);
  c.scale(s, s);
  c.rotate(-Math.PI / 2);
  drawShip(c, ship, { t, thrust: t ? 0.9 : 0.5 });
  const orbs = ship.start.orbitals || 0;
  for (let i = 0; i < orbs; i++) {
    const a = t * 2.4 + (i / orbs) * TAU;
    const ox = Math.cos(a) * 28, oy = Math.sin(a) * 28;
    drawGlow(c, ox, oy, 9, '#7dd3fc', 0.9);
    c.fillStyle = '#d6f3ff'; c.beginPath(); c.arc(ox, oy, 2.4, 0, TAU); c.fill();
  }
  c.restore();
}

/* Enemy art. e needs x,y,r,type,spin and optionally hp,maxHp,flash,tele,face,st,ang,armed,elite. */
function drawEnemy(c, e, t = 0, frozen = false) {
  const type = e.type, base = (ENEMY[type] || ENEMY.drone).color;
  const f = clamp((e.flash || 0) / 0.12, 0, 1);
  let col = f > 0 ? mix(base, '#ffffff', f * 0.85) : frozen ? mix(base, '#a6dcff', 0.55) : base;
  const r = e.r;
  c.save(); c.translate(e.x, e.y);

  if (e.tele > 0) {
    const k = clamp(e.tele / (e.tele0 || 0.5), 0, 1);
    c.globalAlpha = 0.45;
    c.strokeStyle = rgba(base, 0.9); c.lineWidth = 2;
    c.beginPath(); c.arc(0, 0, r + k * 30, 0, TAU); c.stroke();
    c.globalAlpha = 0.25 + (1 - k) * 0.4;
  }
  drawGlow(c, 0, 0, r * 2.4, base, 0.35);

  switch (type) {
    case 'drone': case 'splitlet': {
      c.rotate(e.spin);
      c.fillStyle = darken(col, 0.4); starPath(c, r * 1.1, r * 0.5, 4); c.fill();
      c.strokeStyle = lighten(col, 0.35); c.lineWidth = 1.4; c.stroke();
      c.fillStyle = lighten(col, 0.75); c.beginPath(); c.arc(0, 0, r * 0.26, 0, TAU); c.fill();
      break;
    }
    case 'dasher': {
      if (e.st === 'wind') {
        c.save(); c.rotate(e.ang || 0);
        const lg = c.createLinearGradient(0, 0, 520, 0);
        lg.addColorStop(0, 'rgba(255,90,70,0.8)'); lg.addColorStop(1, 'rgba(255,90,70,0)');
        c.strokeStyle = lg; c.lineWidth = 2; c.setLineDash([10, 8]); c.beginPath(); c.moveTo(r, 0); c.lineTo(520, 0); c.stroke(); c.setLineDash([]);
        c.restore();
      }
      c.rotate(e.face || 0);
      c.fillStyle = darken(col, 0.35);
      c.beginPath(); c.moveTo(r * 1.5, 0); c.lineTo(-r, r * 0.95); c.lineTo(-r * 0.4, 0); c.lineTo(-r, -r * 0.95); c.closePath(); c.fill();
      c.strokeStyle = lighten(col, 0.4); c.lineWidth = 1.4; c.stroke();
      c.fillStyle = lighten(col, 0.7); c.beginPath(); c.arc(r * 0.2, 0, r * 0.22, 0, TAU); c.fill();
      break;
    }
    case 'gunner': {
      c.rotate(e.face || 0);
      c.fillStyle = darken(col, 0.5); c.fillRect(r * 0.3, -2.5, r * 1.1, 5);
      c.strokeStyle = lighten(col, 0.3); c.lineWidth = 1; c.strokeRect(r * 0.3, -2.5, r * 1.1, 5);
      for (const sy of [1, -1]) { c.fillStyle = darken(col, 0.3); c.beginPath(); c.ellipse(-r * 0.1, sy * r * 0.95, r * 0.45, r * 0.28, 0, 0, TAU); c.fill(); }
      c.fillStyle = darken(col, 0.4); polyPath(c, 6, r, 0); c.fill();
      c.strokeStyle = lighten(col, 0.35); c.lineWidth = 1.5; c.stroke();
      const charge = e.fire !== undefined && e.fire < 0.45 ? 1 : 0;
      c.fillStyle = charge ? '#ffffff' : lighten(col, 0.6); c.beginPath(); c.arc(0, 0, r * (0.28 + charge * 0.1), 0, TAU); c.fill();
      break;
    }
    case 'tank': {
      c.rotate(e.spin * 0.25);
      c.fillStyle = darken(col, 0.55); polyPath(c, 8, r * 1.05, 0.39); c.fill();
      c.strokeStyle = col; c.lineWidth = 2.4; c.stroke();
      c.fillStyle = darken(col, 0.25); polyPath(c, 8, r * 0.68, 0); c.fill();
      c.strokeStyle = lighten(col, 0.3); c.lineWidth = 1; c.stroke();
      const p = 0.75 + 0.25 * Math.sin(t * 6 + e.spin);
      c.fillStyle = f > 0 ? '#fff' : '#ff6272'; c.beginPath(); c.arc(0, 0, r * 0.26 * p, 0, TAU); c.fill();
      break;
    }
    case 'splitter': {
      c.rotate(e.spin * 0.6);
      c.fillStyle = darken(col, 0.45);
      c.beginPath(); c.arc(-r * 0.5, 0, r * 0.62, 0, TAU); c.arc(r * 0.5, 0, r * 0.62, 0, TAU); c.rect(-r * 0.5, -r * 0.3, r, r * 0.6); c.fill();
      c.strokeStyle = lighten(col, 0.3); c.lineWidth = 1.4;
      c.beginPath(); c.arc(-r * 0.5, 0, r * 0.62, 0, TAU); c.stroke(); c.beginPath(); c.arc(r * 0.5, 0, r * 0.62, 0, TAU); c.stroke();
      c.fillStyle = lighten(col, 0.7); for (const sx of [-1, 1]) { c.beginPath(); c.arc(sx * r * 0.5, 0, r * 0.2, 0, TAU); c.fill(); }
      break;
    }
    case 'mine': {
      if (e.armed) {
        const k = 1 - clamp(e.fuse / 0.9, 0, 1);
        c.save();
        c.fillStyle = rgba('#ff3b3b', 0.1 + k * 0.2); c.strokeStyle = rgba('#ff3b3b', 0.5 + k * 0.4); c.lineWidth = 2;
        c.setLineDash([6, 5]); c.beginPath(); c.arc(0, 0, 88, 0, TAU); c.fill(); c.stroke(); c.setLineDash([]);
        c.restore();
      }
      c.rotate(e.spin * 0.5);
      c.fillStyle = '#23262e';
      starPath(c, r * 1.35, r * 0.85, 8); c.fill();
      c.strokeStyle = col; c.lineWidth = 1.5; c.stroke();
      const on = e.armed ? Math.sin(t * 28) > 0 : Math.sin(t * 5) > 0.6;
      c.fillStyle = on ? '#ff4040' : mix(col, '#000', 0.35); c.beginPath(); c.arc(0, 0, r * 0.4, 0, TAU); c.fill();
      break;
    }
    case 'boss': {
      c.rotate(e.spin * 0.35);
      const p2 = e.phase === 2;
      const acol = f > 0 ? '#fff' : p2 ? '#ff7a45' : col;
      c.lineWidth = 7; c.lineCap = 'butt';
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; c.strokeStyle = i % 2 ? darken(acol, 0.35) : acol; c.beginPath(); c.arc(0, 0, r, a + 0.08, a + TAU / 6 - 0.08); c.stroke(); }
      c.fillStyle = darken(col, 0.62); polyPath(c, 6, r * 0.78, 0.52); c.fill();
      c.strokeStyle = lighten(col, 0.3); c.lineWidth = 1.6; c.stroke();
      c.save(); c.rotate(-e.spin * 0.9);
      c.strokeStyle = rgba(acol, 0.6); c.lineWidth = 1.4;
      for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; c.beginPath(); c.moveTo(Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2); c.lineTo(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7); c.stroke(); }
      c.restore();
      const pulse = 0.8 + 0.2 * Math.sin(t * (p2 ? 11 : 5));
      drawGlow(c, 0, 0, r * 1.2 * pulse, p2 ? '#ff7a45' : '#ff4458', 0.8);
      c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, r * 0.18 * pulse, 0, TAU); c.fill();
      break;
    }
    default: break;
  }
  c.restore();

  if (e.elite) {
    c.save(); c.translate(e.x, e.y); c.strokeStyle = '#ffd95e'; c.lineWidth = 1.6; c.setLineDash([4, 4]);
    c.beginPath(); c.arc(0, 0, r + 6, 0, TAU); c.stroke(); c.restore();
  }
  if (e.maxHp > 1 && type !== 'boss' && !(e.tele > 0)) {
    const w = r * 2, y = e.y + r + 8;
    c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(e.x - w / 2, y, w, 3);
    c.fillStyle = e.elite ? '#ffd95e' : '#ff6a78'; c.fillRect(e.x - w / 2, y, w * clamp(e.hp / e.maxHp, 0, 1), 3);
  }
}

function paintEnemyCanvas(cv, type) {
  const c = cv.getContext('2d'), W = cv.width, H = cv.height;
  c.clearRect(0, 0, W, H);
  const def = ENEMY[type];
  const k = (type === 'boss' ? 40 : 36) / def.r;
  c.save(); c.translate(W / 2, H / 2); c.scale(k, k);
  const e = { x: 0, y: 0, r: def.r, type, spin: 0.7, hp: 3, maxHp: 1, face: -0.4, ang: -0.4, st: type === 'dasher' ? '' : undefined, armed: type === 'mine', fuse: 0.5, phase: 1 };
  drawEnemy(c, e, 0.4, false);
  c.restore();
}

/* Lobby backdrop: slow drifting stars on a fixed canvas behind the UI. */
const bgCv = $('#bgCanvas'), bgCx = bgCv.getContext('2d');
let bgStars = [];
function resizeBg() {
  bgCv.width = Math.min(1600, window.innerWidth); bgCv.height = Math.min(1000, window.innerHeight);
  bgStars = Array.from({ length: Math.round(bgCv.width * bgCv.height / 9000) }, () => ({ x: Math.random() * bgCv.width, y: Math.random() * bgCv.height, r: 0.4 + Math.random() * 1.3, v: 3 + Math.random() * 14, a: 0.15 + Math.random() * 0.5 }));
}
window.addEventListener('resize', resizeBg);
function drawLobbyBg(dt) {
  bgCx.clearRect(0, 0, bgCv.width, bgCv.height);
  for (const s of bgStars) {
    s.y += s.v * dt; if (s.y > bgCv.height) { s.y = -2; s.x = Math.random() * bgCv.width; }
    bgCx.globalAlpha = s.a; bgCx.fillStyle = s.r > 1.2 ? '#f6e7c8' : '#b9c6e8';
    bgCx.fillRect(s.x, s.y, s.r, s.r);
  }
  bgCx.globalAlpha = 1;
}

/* ---------------------------------------------------------------- 8. engine */
const GW = 960, GH = 600;
const cv = $('#gameCanvas'), cx = cv.getContext('2d');
const DPR = Math.min(2, window.devicePixelRatio || 1);
cv.width = GW * DPR; cv.height = GH * DPR;
const gameEl = $('#game'), lobbyEl = $('#lobby'), layerEl = $('#gameModal');
const isTouch = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
if (isTouch) document.body.classList.add('touch');

let G = null;
const keys = {};
const ptr = { down: false, x: GW / 2, y: GH / 2 };

function lerpAngle(a, b, t) { const d = (((b - a + Math.PI) % TAU) + TAU) % TAU - Math.PI; return a + d * t; }

/* ---- input ---- */
window.addEventListener('keydown', (e) => {
  const inRun = G && G.active;
  if (inRun && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (!inRun || e.repeat) return;
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (G.draftOpen) closeDraft(); else pauseGame(!G.paused);
    return;
  }
  if (G.draftOpen) {
    if (['Digit1', 'Digit2', 'Digit3'].includes(e.code)) { const c = G.draft[+e.code.slice(-1) - 1]; if (c) pickAugment(c.id); }
    if (e.code === 'KeyU') closeDraft();
    return;
  }
  if (G.paused) return;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyZ') triggerDash();
  if (e.code === 'Space' || e.code === 'KeyE') triggerNova();
  if (e.code === 'KeyU') openDraft();
}, { passive: false });
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; autoPause(); });

function setPtr(e) { const r = cv.getBoundingClientRect(); ptr.x = ((e.clientX - r.left) / r.width) * GW; ptr.y = ((e.clientY - r.top) / r.height) * GH; }
cv.addEventListener('pointerdown', (e) => { try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } ptr.down = true; setPtr(e); });
cv.addEventListener('pointermove', (e) => { if (ptr.down) setPtr(e); });
window.addEventListener('pointerup', () => { ptr.down = false; });
window.addEventListener('pointercancel', () => { ptr.down = false; });

/* ---- background layers ---- */
const starLayers = [
  { n: 70, size: 0.8, par: 0.012, a: 0.4, drift: 6 },
  { n: 40, size: 1.3, par: 0.03, a: 0.6, drift: 14 },
  { n: 18, size: 2.0, par: 0.06, a: 0.9, drift: 30 }
].map((L) => ({ ...L, pts: Array.from({ length: L.n }, () => ({ x: Math.random() * GW, y: Math.random() * GH, tw: Math.random() * TAU })) }));

function makeNebula(mode) {
  const c = document.createElement('canvas'); c.width = GW; c.height = GH;
  const x = c.getContext('2d');
  const pal = { endless: ['#2a4fff', '#7a3cff', '#10b5ad'], blitz: ['#ff6a3d', '#ffb347', '#7a3cff'], bossrush: ['#ff2e4d', '#8a1a3a', '#ff8a3d'], hardcore: ['#ff2020', '#4a1030', '#9b30ff'] }[mode] || ['#2a4fff', '#7a3cff', '#10b5ad'];
  x.fillStyle = '#04060c'; x.fillRect(0, 0, GW, GH);
  for (let i = 0; i < 7; i++) {
    const px = rand(0, GW), py = rand(0, GH), r = rand(190, 400), col = pal[i % 3];
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, rgba(col, 0.17)); g.addColorStop(0.5, rgba(col, 0.06)); g.addColorStop(1, rgba(col, 0));
    x.fillStyle = g; x.fillRect(0, 0, GW, GH);
  }
  for (let i = 0; i < 240; i++) { x.fillStyle = `rgba(255,255,255,${rand(0.02, 0.08).toFixed(3)})`; x.fillRect(rand(0, GW), rand(0, GH), rand(1, 2.4), rand(1, 2.4)); }
  return c;
}
const vignette = (() => {
  const c = document.createElement('canvas'); c.width = GW; c.height = GH;
  const x = c.getContext('2d');
  const v = x.createRadialGradient(GW / 2, GH / 2, GH * 0.38, GW / 2, GH / 2, GH * 0.98);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.6)');
  x.fillStyle = v; x.fillRect(0, 0, GW, GH);
  return c;
})();

/* ---- run setup ---- */
function startRun() {
  closeModal();
  ensureDaily();
  const ship = shipById(profile.selectedShip), mode = modeById(profile.selectedMode), D = diffById(profile.selectedDiff);
  const hardcore = mode.id === 'hardcore';
  const S = ship.start;
  let boost = 1;
  if (profile.booster.runs > 0) { boost = profile.booster.mult; profile.booster.runs--; }

  G = {
    mode: mode.id, modeName: mode.name, D, ship, hardcore, boost,
    yieldBase: ship.mult * (1 + techLvl('xp') * 0.6) * mode.shard * D.shard * ascMult() * boost,
    scoreMult: (hardcore ? 3 : 1) * D.score,
    t: 0, active: true, paused: false, draftOpen: false,
    score: 0, runShards: 0, kills: 0, orbsGot: 0, bossKills: 0, maxCombo: 1,
    maxHull: hardcore ? 1 : 3 + techLvl('hull') + ship.hull, hull: 0, shield: false,
    combo: 1, comboT: 0, level: 1, xp: 0, xpNext: 140, pending: 0, wave: 1, bossWaves: 0,
    timeLeft: 90, nextBoss: mode.id === 'bossrush' ? 2.5 : 26,
    overdriveT: 0, freezeT: 0, invuln: 1.4, dashT: 0, dashCd: 0, dashMax: 2.4, nova: 20, shake: 0,
    spawnT: 0.6, escortT: 3, orbT: 0, powerT: 10, chestT: 20, shootT: 0, orbitA: 0, shieldRegen: 0, novaFlash: 0,
    rerolls: 1, aug: {}, draft: [], firstDraft: true, autoDraft: false,
    quest: null, hintQ: [], hintT: 0, hintTxt: '', lastHullKey: '',
    trophiesAtStart: new Set(TROPHIES.filter((t) => t.check(profile)).map((t) => t.id)),
    player: { x: GW / 2, y: GH / 2 + 90, vx: 0, vy: 0, r: 11, trail: [], face: -Math.PI / 2 },
    orbs: [], powerups: [], chests: [], enemies: [], bullets: [], ebullets: [], parts: [], rings: [], pops: [], bolts: [],
    bg: makeNebula(mode.id),
    mods: {
      orbitals: S.orbitals || 0, blaster: S.blaster || 0, spread: !!S.spread, pierce: 0, tesla: S.tesla || 0, cryo: 0,
      magnet: (S.magnet || 0) + techLvl('magnet') * 28,
      speed: ship.speed * (1 + techLvl('thrusters') * 0.05),
      dashCd: (ship.dashMult || 1) * Math.pow(0.91, techLvl('dash')),
      dashBlast: S.dashBlast || 0,
      comboGain: S.comboGain || 1,
      comboDecay: (1 / ship.combo) / (1 + techLvl('chrono') * 0.1),
      vampiric: S.vampiric || 0, shardRun: 1,
      dmg: 1 + techLvl('weapons') * 0.12,
      novaGain: 1 + techLvl('nova') * 0.18,
      overdrive: (S.overdrive || 0) + techLvl('nova') * 0.7
    }
  };
  G.hull = G.maxHull;
  G.shield = !hardcore && (!!S.shield || techLvl('shield') > 0);
  G.shieldInterval = [0, 75, 60, 45, 30][techLvl('shield')] || 0;
  // ship starts also count as augment levels so drafts continue from there
  const A = G.aug;
  if (S.orbitals) A.orbitals = S.orbitals; if (S.blaster) A.blaster = S.blaster; if (S.tesla) A.tesla = S.tesla;
  if (S.spread) A.spread = 1; if (S.dashBlast) A.dashblast = S.dashBlast; if (S.vampiric) A.vampiric = S.vampiric;
  for (let i = 0; i < techLvl('bay'); i++) applyAug(pick(['orbitals', 'blaster', 'tesla']));

  for (let i = 0; i < 7; i++) spawnOrb(false);
  if (mode.id !== 'bossrush') for (let i = 0; i < 3; i++) spawnEnemy('drone', undefined, undefined, { tele: 0.8 + i * 0.3, noElite: true });
  assignBounty();

  lobbyEl.classList.add('hidden'); $('#bgCanvas').classList.add('hidden');
  gameEl.classList.remove('hidden');
  hideLayer();
  $$('.hud button, .hud').forEach((b) => b.blur && b.blur());
  document.activeElement && document.activeElement.blur && document.activeElement.blur();
  cv.focus();
  hint('move', isTouch ? 'Hold a finger on the screen to fly toward it. Collect gold orbs.' : 'Move with WASD or the arrow keys, or hold the mouse to fly toward it. Collect gold orbs.');
  G.hullKey = ''; syncHud(true);
  sfx.dash();
}

function returnToLobby() {
  if (G) G.active = false;
  gameEl.classList.add('hidden'); lobbyEl.classList.remove('hidden'); $('#bgCanvas').classList.remove('hidden');
  hideLayer(); closeModal();
  UI.tab = 'deploy'; UI.tipIdx++;
  refreshAll(); $('#pageWrap').scrollTop = 0;
}
function quitRun() { if (G && G.active) endRun('SORTIE ABORTED', true); else returnToLobby(); }

function showLayer(html) { layerEl.innerHTML = html; layerEl.classList.remove('hidden'); }
function hideLayer() { layerEl.classList.add('hidden'); layerEl.innerHTML = ''; }

/* ---- hints (shown once each, unless forced) ---- */
function hint(id, text, force = false) {
  if (!G) return;
  if (!force) { if (profile.hints[id]) return; profile.hints[id] = true; saveSoon(); }
  G.hintQ.push(text);
}

/* ---- pause ---- */
function autoPause() { if (G && G.active && !G.paused && !G.draftOpen && !gameEl.classList.contains('hidden')) pauseGame(true); }
function pauseGame(on) {
  if (!G || !G.active || G.draftOpen) return;
  G.paused = on;
  if (on) {
    showLayer(`<div class="modal-card pause">
      <div class="eyebrow">Paused</div><h2>Systems on standby</h2>
      <table class="keys compact">
        <tr><td>Move</td><td><kbd>WASD</kbd> / arrows / hold pointer</td></tr>
        <tr><td>Phase Dash</td><td><kbd>Shift</kbd> or <kbd>Z</kbd></td></tr>
        <tr><td>Pulse Nova</td><td><kbd>Space</kbd> or <kbd>E</kbd></td></tr>
        <tr><td>Augments</td><td><kbd>U</kbd>, then <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd></td></tr>
      </table>
      <div class="modal-actions"><button class="btn ghost" data-act="quit">Abort sortie</button><button class="btn primary" data-act="resume">Resume</button></div>
    </div>`);
  } else hideLayer();
}

/* ---- augments / drafts ---- */
function applyAug(id) {
  const a = AUGMENTS.find((x) => x.id === id);
  if (!a) return;
  const lvl = (G.aug[id] || 0) + 1;
  G.aug[id] = lvl;
  a.apply(G, lvl);
}

function rollDraft() {
  const g = G;
  let pool = AUGMENTS.filter((a) => (g.aug[a.id] || 0) < a.max && (!a.req || a.req(g)) && !(g.hardcore && a.hardcoreOff));
  const weight = (a) => {
    if (a.kind === 'consumable') return a.id === 'repair' && g.hull >= g.maxHull && g.shield ? 0.15 : 0.5;
    if (a.id === 'spread' || a.id === 'pierce') return 1.8;
    if (a.kind === 'weapon') return 1.4;
    return 1;
  };
  const picks = [];
  if (g.firstDraft) {
    const w = pool.filter((a) => a.kind === 'weapon' && !a.req);
    if (w.length) { const a = pick(w); picks.push(a); pool = pool.filter((x) => x !== a); }
  }
  while (picks.length < 3 && pool.length) {
    const total = pool.reduce((s, a) => s + weight(a), 0);
    let r = Math.random() * total, chosen = pool[0];
    for (const a of pool) { r -= weight(a); if (r <= 0) { chosen = a; break; } }
    picks.push(chosen); pool = pool.filter((x) => x !== chosen);
  }
  return picks.sort(() => Math.random() - 0.5);
}

function renderDraft() {
  const g = G;
  const cards = g.draft.map((a, i) => {
    const cur = g.aug[a.id] || 0, next = cur + 1;
    const lvlTxt = a.kind === 'consumable' ? 'Instant' : a.max === 1 ? 'New' : `Lv ${cur} to ${next}`;
    return `<button class="draft-card kind-${a.kind}" data-act="pickAug" data-id="${a.id}">
      <span class="key-hint">${i + 1}</span>
      <b class="code">${a.code}</b>
      <h4>${a.name}</h4>
      <span class="lvl">${lvlTxt}</span>
      <p>${a.desc(next)}</p>
    </button>`;
  }).join('');
  showLayer(`<div class="modal-card draft">
    <div class="eyebrow">Level ${g.level}${g.pending > 1 ? ` &middot; ${g.pending} picks waiting` : ''}</div>
    <h2>Install an augment</h2>
    <p class="muted">Lasts for this run only. ${g.firstDraft ? 'Your ship has no weapon yet, so a weapon is a strong first pick.' : 'Weapons are red, systems teal, utilities amber.'}</p>
    <div class="draft-grid">${cards}</div>
    <div class="modal-actions">
      <button class="btn ghost" data-act="reroll" ${g.rerolls > 0 ? '' : 'disabled'}>Reroll (${g.rerolls})</button>
      <button class="btn ghost" data-act="deferDraft">Decide later <kbd>U</kbd></button>
    </div>
  </div>`);
}
function openDraft() {
  const g = G;
  if (!g || !g.active || g.pending <= 0 || g.draftOpen) return;
  g.draft = rollDraft();
  if (!g.draft.length) { g.pending = 0; return; }
  g.draftOpen = true; g.paused = true;
  sfx.level(); renderDraft();
}
function closeDraft() { if (!G) return; G.draftOpen = false; G.paused = false; hideLayer(); }
function rerollDraft() { if (!G || G.rerolls <= 0) return; G.rerolls--; G.draft = rollDraft(); sfx.click(); renderDraft(); }
function pickAugment(id) {
  const g = G;
  if (!g || !g.draftOpen) return;
  const a = AUGMENTS.find((x) => x.id === id);
  if (!a) return;
  applyAug(id);
  g.pending = Math.max(0, g.pending - 1); g.firstDraft = false;
  profile.hints.level = true; saveSoon();
  pop(g.player.x, g.player.y - 24, a.name.toUpperCase(), '#3fd0c0');
  sfx.ok();
  g.invuln = Math.max(g.invuln, 0.8);
  if (g.pending > 0) { g.draft = rollDraft(); if (g.draft.length) renderDraft(); else { g.pending = 0; closeDraft(); } }
  else closeDraft();
  syncHud(true);
}

function grantXp(base) {
  const g = G;
  const mult = 1 + techLvl('xp') * 0.6;
  g.xp += Math.round(base * mult);
  while (g.xp >= g.xpNext) {
    g.xp -= g.xpNext; g.level++;
    g.xpNext = Math.round(140 * Math.pow(1.27, g.level - 1));
    g.pending++;
    pop(g.player.x, g.player.y - 28, 'LEVEL UP', '#f2a43a');
    sfx.level();
    hint('level', isTouch ? 'Level up. Tap the Augment button to choose an upgrade.' : 'Level up. Press U or click the Augment button to choose an upgrade.');
    if (!profile.hints.level && g.level === 2) g.autoDraft = true;
  }
}

/* ---- effects helpers ---- */
const lowFx = () => profile.settings.quality === 'low';
function burst(x, y, color, n = 10, speed = 160, size = 2.4) {
  if (lowFx()) n = Math.ceil(n * 0.5);
  if (G.parts.length > 700) return;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, s = (0.25 + Math.random() * 0.85) * speed;
    G.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.3 + Math.random() * 0.4, max: 0.7, size: size * (0.6 + Math.random() * 0.9), color });
  }
}
function ringFx(x, y, maxR, color, w = 3, a = 0.9, speed = 8) { G.rings.push({ x, y, r: 8, max: maxR, color, w, a, speed }); }
function pop(x, y, text, color = '#f2a43a', size = 13) { G.pops.push({ x, y, text, color, life: 1, size }); }

/* ---- spawning ---- */
function edgePos() {
  const g = G;
  for (let tries = 0; tries < 6; tries++) {
    const edge = randInt(0, 3);
    let x, y;
    if (edge === 0) { x = rand(30, GW - 30); y = 20; }
    else if (edge === 1) { x = GW - 20; y = rand(30, GH - 30); }
    else if (edge === 2) { x = rand(30, GW - 30); y = GH - 20; }
    else { x = 20; y = rand(30, GH - 30); }
    if (Math.hypot(x - g.player.x, y - g.player.y) > 190) return { x, y };
  }
  return { x: 20, y: 20 };
}

function spawnOrb(shard) {
  const m = 44;
  G.orbs.push({ x: rand(m, GW - m), y: rand(m, GH - m), r: shard ? 8 : 6.5, shard, mag: false, pulse: Math.random() * TAU, life: shard ? 13 : 15 });
}
function spawnShardAt(x, y) {
  G.orbs.push({ x, y, r: 8, shard: true, mag: false, pulse: Math.random() * TAU, life: 13, vx: rand(-60, 60), vy: rand(-60, 60) });
}
function spawnPowerup() {
  const g = G;
  const pool = [['overdrive', 3], ['freeze', 2], ['vortex', 2], ['cell', 2]];
  if (!g.hardcore) { pool.push(['shield', 2]); if (g.hull < g.maxHull) pool.push(['repair', 1.3]); }
  const total = pool.reduce((s, p) => s + p[1], 0);
  let r = Math.random() * total, type = pool[0][0];
  for (const [t, w] of pool) { r -= w; if (r <= 0) { type = t; break; } }
  g.powerups.push({ x: rand(60, GW - 60), y: rand(60, GH - 60), r: 12, type, pulse: 0, life: 15 });
}
function spawnChest() { G.chests.push({ x: rand(70, GW - 70), y: rand(70, GH - 70), r: 15, pulse: 0, life: 22 }); }

function spawnEnemy(type, x, y, opts = {}) {
  const g = G, def = ENEMY[type], D = g.D;
  if (x === undefined) { const p = edgePos(); x = p.x; y = p.y; }
  const hp = Math.max(1, Math.ceil(def.hp * (1 + (g.wave - 1) * 0.2) * D.hp - 0.01));
  const elite = !opts.noElite && g.t * D.ramp > 70 && Math.random() < 0.08 && type !== 'mine' && type !== 'splitlet';
  const tele = opts.tele === undefined ? 0.5 : opts.tele;
  const e = {
    type, x, y, vx: 0, vy: 0, r: def.r * (elite ? 1.2 : 1),
    hp: elite ? Math.ceil(hp * 2.2) : hp, maxHp: elite ? Math.ceil(hp * 2.2) : hp,
    speed: def.speed * D.speed * (1 + Math.min(0.4, g.wave * 0.022)),
    spin: Math.random() * TAU, tele, tele0: Math.max(0.1, tele), flash: 0, orbT: 0, elite, face: 0, dead: false,
    dir: Math.random() < 0.5 ? 1 : -1
  };
  if (type === 'dasher') { e.st = 'seek'; e.stT = rand(0.9, 1.8); e.ang = 0; }
  if (type === 'gunner') e.fire = rand(1.2, 2.4);
  if (type === 'tank') e.fire = rand(2.5, 4.2);
  if (type === 'mine') { e.armed = false; e.fuse = 0.9; }
  g.enemies.push(e);
  return e;
}

function pickType() {
  const g = G, t = g.t * g.D.ramp;
  const w = [['drone', 10]];
  if (t > 8) w.push(['dasher', 5]);
  if (t > 18) w.push(['gunner', 4 + Math.min(4, t / 30)]);
  if (t > 30) w.push(['tank', 2.5]);
  if (t > 42) w.push(['splitter', 3]);
  if (t > 55) w.push(['mine', 3]);
  const total = w.reduce((s, x) => s + x[1], 0);
  let r = Math.random() * total;
  for (const [type, wt] of w) { r -= wt; if (r <= 0) return type; }
  return 'drone';
}

function spawnBossWave() {
  const g = G;
  g.bossWaves++;
  const bw = g.bossWaves;
  const count = g.mode === 'bossrush' ? Math.min(5, bw) : Math.min(4, 1 + Math.floor((g.wave - 1) / 3));
  const hp = Math.round((46 + g.wave * 16 + bw * 14) * g.D.boss * Math.pow(1.17, bw - 1));
  for (let b = 0; b < count; b++) {
    const ang = (b / count) * TAU + rand(0, 1);
    const x = clamp(GW / 2 + Math.cos(ang) * 380, 40, GW - 40), y = clamp(GH / 2 + Math.sin(ang) * 230, 40, GH - 40);
    const e = spawnEnemy('boss', x, y, { tele: 1.1, noElite: true });
    Object.assign(e, { hp, maxHp: hp, r: Math.min(38, 27 + bw), tier: bw, speed: Math.min(105, 62 + g.wave * 2 + bw * 2) * g.D.speed, phase: 1, bt1: rand(1.8, 3), bt2: rand(3, 5), bt3: rand(5, 8), sp: 0.2, spA: Math.random() * TAU, tele0: 1.1 });
  }
  pop(GW / 2, 70, count > 1 ? `BOSS WAVE ${bw}: ${count} JUGGERNAUTS` : `JUGGERNAUT INCOMING (${hp} HP)`, '#ff5d73', 15);
  ringFx(GW / 2, GH / 2, 600, '#ff3b4d', 4, 0.5, 4);
  g.shake = 8; sfx.boss();
  hint('boss', 'Juggernaut incoming. Kill it for a chest and shards. Its attacks get nastier under half health.');
}

function assignBounty() {
  const g = G;
  const pool = [
    { type: 'orbs', label: (t) => `Collect ${t} pulse orbs`, target: 14 + g.wave * 3 },
    { type: 'kills', label: (t) => `Destroy ${t} enemies`, target: 8 + g.wave * 3 },
    { type: 'combo', label: (t) => `Reach a x${t} combo`, target: Math.min(45, 10 + g.wave * 4) }
  ];
  const q = pick(pool);
  g.quest = { type: q.type, text: q.label(q.target), progress: 0, target: q.target };
}
function stepBounty(type, amt = 1, absolute = false) {
  const q = G.quest;
  if (!q || q.type !== type) return;
  q.progress = absolute ? Math.max(q.progress, amt) : q.progress + amt;
  if (q.progress >= q.target) {
    pop(G.player.x, G.player.y - 26, 'BOUNTY COMPLETE', '#f2a43a');
    sfx.ok(); spawnChest(); grantXp(60); assignBounty();
  }
}

const shardMult = () => G.yieldBase * (1 + (G.wave - 1) * 0.4) * G.mods.shardRun;

/* ---- combat ---- */
function hurtPlayer() {
  const g = G;
  if (g.invuln > 0 || !g.active) return false;
  const p = g.player;
  if (g.shield) {
    g.shield = false; g.invuln = 1.0; g.shake = 9;
    if (g.shieldInterval) g.shieldRegen = g.shieldInterval;
    ringFx(p.x, p.y, 70, '#3ddc97', 3); pop(p.x, p.y - 16, 'SHIELD BROKE', '#3ddc97'); sfx.power();
    return true;
  }
  g.hull--; g.invuln = 1.25; g.shake = 15;
  g.combo = Math.max(1, Math.floor(g.combo * 0.35)); g.comboT = g.combo > 1 ? 1.4 : 0;
  burst(p.x, p.y, '#ff5d73', 22, 240); ringFx(p.x, p.y, 80, '#ff5d73', 3);
  pop(p.x, p.y - 16, 'HULL HIT', '#ff5d73'); sfx.hit();
  if (g.hull <= 0) endRun(g.hardcore ? 'ONE MISTAKE' : 'HULL BREACHED');
  return true;
}

function damageEnemy(e, dmg, color = '#ff6a78') {
  if (e.dead || e.tele > 0) return false;
  e.hp -= dmg; e.flash = 0.12;
  burst(e.x, e.y, color, 4, 130, 2);
  if (e.hp <= 0) { killEnemy(e); return true; }
  return false;
}

function killEnemy(e) {
  const g = G;
  e.dead = true;
  const boss = e.type === 'boss';
  const def = ENEMY[e.type];
  const pts = Math.round(((boss ? 1200 + (e.tier || 1) * 400 : def.score) * (e.elite ? 2 : 1)) * g.combo * g.scoreMult);
  g.score += pts; g.kills++; profile.stats.kills++;
  trackMission('kills', 1);
  if (boss) { g.bossKills++; profile.stats.bossKills++; trackMission('bosses', 1); }

  if (g.mods.vampiric && !g.hardcore) {
    const every = [0, 35, 28, 22][g.mods.vampiric] || 35;
    if (g.kills % every === 0) { if (g.hull < g.maxHull) g.hull++; else g.shield = true; pop(g.player.x, g.player.y - 30, 'NANITE REPAIR', '#3ddc97'); }
  }

  burst(e.x, e.y, boss ? '#ffb347' : base(e), boss ? 48 : 14, boss ? 300 : 190, boss ? 3.4 : 2.4);
  ringFx(e.x, e.y, boss ? 120 : 36, boss ? '#ffb347' : base(e), 2, 0.6, 10);
  pop(e.x, e.y - 8, `+${fmt(pts)}`, '#8fe3b0', boss ? 15 : 12);
  sfx.kill(boss);
  if (boss) { g.shake = Math.max(g.shake, 12); }
  grantXp(boss ? 100 : e.type === 'tank' ? 22 : 12);
  const novaTech = g.mods.novaGain;
  g.nova = Math.min(100, g.nova + (boss ? 35 : 5) * novaTech);
  stepBounty('kills', 1);

  if (e.type === 'splitter') {
    for (let i = 0; i < 2; i++) { const s = spawnEnemy('splitlet', e.x + (i ? 14 : -14), e.y, { tele: 0.15, noElite: true }); s.vx = (i ? 1 : -1) * 140; }
  }
  if (boss) {
    spawnChest();
    const drops = 6 + Math.min(6, e.tier || 1);
    for (let s = 0; s < drops; s++) spawnShardAt(e.x + rand(-30, 30), e.y + rand(-30, 30));
    if (g.mode === 'bossrush' && !g.enemies.some((x) => x !== e && !x.dead && x.type === 'boss')) g.nextBoss = 3;
  } else if (e.elite) { for (let s = 0; s < 3; s++) spawnShardAt(e.x + rand(-14, 14), e.y + rand(-14, 14)); }
  else if (Math.random() < (e.type === 'tank' ? 0.7 : 0.17)) spawnShardAt(e.x, e.y);
}
const base = (e) => (ENEMY[e.type] || ENEMY.drone).color;

function fireEnemy(x, y, ang, speed, r = 4.5) {
  const g = G;
  g.ebullets.push({ x, y, vx: Math.cos(ang) * speed * g.D.bullet, vy: Math.sin(ang) * speed * g.D.bullet, r, life: 7 });
  hint('bullets', 'Enemies shoot back. Weave between bullets, or dash through them while invulnerable.');
}
function aimShots(e, n, spread, speed) {
  const a = Math.atan2(G.player.y - e.y, G.player.x - e.x);
  for (let i = 0; i < n; i++) fireEnemy(e.x, e.y, a + (i - (n - 1) / 2) * spread, speed);
}
function ringShots(e, n, speed, off = Math.random() * TAU) { for (let i = 0; i < n; i++) fireEnemy(e.x, e.y, off + (i / n) * TAU, speed); }

function explodeMine(e) {
  const g = G;
  if (e.dead) return;
  e.dead = true;
  burst(e.x, e.y, '#ffb347', 26, 260, 3); ringFx(e.x, e.y, 90, '#ff5d3b', 4, 1, 12);
  g.shake = Math.max(g.shake, 9); sfx.hit();
  if (Math.hypot(g.player.x - e.x, g.player.y - e.y) < 88 + g.player.r * 0.5) hurtPlayer();
}

function triggerDash() {
  const g = G;
  if (!g || !g.active || g.paused || g.dashCd > 0) return;
  const p = g.player;
  g.dashMax = 2.4 * g.mods.dashCd; g.dashCd = g.dashMax;
  g.dashT = 0.2; g.invuln = Math.max(g.invuln, 0.36);
  let dx = 0, dy = 0;
  if (keys.ArrowLeft || keys.KeyA) dx -= 1;
  if (keys.ArrowRight || keys.KeyD) dx += 1;
  if (keys.ArrowUp || keys.KeyW) dy -= 1;
  if (keys.ArrowDown || keys.KeyS) dy += 1;
  if (!dx && !dy && ptr.down) { const d = Math.hypot(ptr.x - p.x, ptr.y - p.y) || 1; dx = (ptr.x - p.x) / d; dy = (ptr.y - p.y) / d; }
  else if (!dx && !dy) { const s = Math.hypot(p.vx, p.vy); if (s > 10) { dx = p.vx / s; dy = p.vy / s; } else dy = -1; }
  else { const l = Math.hypot(dx, dy); dx /= l; dy /= l; }
  p.vx = dx * 900; p.vy = dy * 900;
  const lv = g.mods.dashBlast, R = lv ? 80 + lv * 35 : 48;
  ringFx(p.x, p.y, R, lv ? '#3fd0c0' : '#7dd3fc', 3, 0.85);
  burst(p.x, p.y, '#7dd3fc', 14, 220);
  g.shake = Math.max(g.shake, 4); sfx.dash();
  if (lv) for (const e of g.enemies) if (!e.dead && Math.hypot(e.x - p.x, e.y - p.y) < R + e.r) damageEnemy(e, (4 + lv * 3) * g.mods.dmg, '#3fd0c0');
}

function triggerNova() {
  const g = G;
  if (!g || !g.active || g.paused || g.nova < 100) return;
  const p = g.player;
  g.nova = 0; g.invuln = Math.max(g.invuln, 0.9); g.shake = 18; g.novaFlash = 0.35;
  ringFx(p.x, p.y, 560, '#a77bff', 5, 1, 7); ringFx(p.x, p.y, 380, '#e0c8ff', 2, 0.8, 9);
  burst(p.x, p.y, '#c9a8ff', 44, 360, 3);
  pop(p.x, p.y - 18, 'PULSE NOVA', '#d8b4fe', 16); sfx.nova();
  for (const e of g.enemies) {
    if (e.dead) continue;
    if (e.type === 'boss') damageEnemy(e, 12 * g.mods.dmg + e.maxHp * 0.07, '#c9a8ff');
    else damageEnemy(e, 16 * g.mods.dmg, '#c9a8ff');
  }
  g.ebullets.length = 0;
  for (const o of g.orbs) o.mag = true;
}

/* ---- main simulation ---- */
function update(dt) {
  const g = G;
  if (!g || !g.active || g.paused) return;
  const p = g.player, D = g.D, M = g.mods;

  g.t += dt; g.wave = 1 + Math.floor(g.t / 18);
  profile.stats.playSec += dt;
  if (g.autoDraft && g.pending > 0) { g.autoDraft = false; openDraft(); return; }

  g.invuln = Math.max(0, g.invuln - dt); g.overdriveT = Math.max(0, g.overdriveT - dt);
  g.freezeT = Math.max(0, g.freezeT - dt); g.dashT = Math.max(0, g.dashT - dt);
  g.dashCd = Math.max(0, g.dashCd - dt); g.shake = Math.max(0, g.shake - dt * 40); g.novaFlash = Math.max(0, g.novaFlash - dt);
  g.orbT -= dt;

  if (g.mode === 'blitz') {
    g.timeLeft -= dt;
    if (g.timeLeft <= 0) { g.timeLeft = 0; endRun("TIME'S UP"); return; }
  }
  if (g.combo > 1) { g.comboT -= dt * M.comboDecay; if (g.comboT <= 0) { g.combo = 1; g.comboT = 0; } }
  if (!g.shield && g.shieldInterval && !g.hardcore) { g.shieldRegen -= dt; if (g.shieldRegen <= 0) { g.shield = true; g.shieldRegen = 0; pop(p.x, p.y - 20, 'SHIELD ONLINE', '#3ddc97'); } }
  if (g.nova >= 100 && !g.novaHinted) { g.novaHinted = true; hint('nova', isTouch ? 'Pulse Nova is charged. Tap the Nova button.' : 'Pulse Nova is charged. Press Space or E to clear the screen.'); }
  if (g.t > 11 && !g.dashUsedHint) { g.dashUsedHint = true; hint('dash', isTouch ? 'Tap Dash to slip through bullets while invulnerable.' : 'Shift or Z: Phase Dash. You are invulnerable during it, so use it to cut through bullets.'); }
  if (g.t > 20 && !g.bountyHint) { g.bountyHint = true; hint('bounty', 'Finish the bounty at the top of the screen to spawn a chest full of shards.'); }

  /* player */
  let ax = 0, ay = 0;
  if (keys.ArrowLeft || keys.KeyA) ax -= 1;
  if (keys.ArrowRight || keys.KeyD) ax += 1;
  if (keys.ArrowUp || keys.KeyW) ay -= 1;
  if (keys.ArrowDown || keys.KeyS) ay += 1;
  if (ax && ay) { ax *= Math.SQRT1_2; ay *= Math.SQRT1_2; }
  else if (!ax && !ay && ptr.down) {
    const dx = ptr.x - p.x, dy = ptr.y - p.y, d = Math.hypot(dx, dy);
    if (d > 10) { const k = Math.min(1, d / 70); ax = (dx / d) * k; ay = (dy / d) * k; }
  }
  if (g.dashT <= 0) {
    const accel = (g.overdriveT > 0 ? 2400 : 2000) * M.speed;
    const damp = Math.pow(0.0016, dt);
    p.vx = (p.vx + ax * accel * dt) * damp; p.vy = (p.vy + ay * accel * dt) * damp;
    const maxS = (g.overdriveT > 0 ? 450 : 380) * M.speed, s = Math.hypot(p.vx, p.vy);
    if (s > maxS) { p.vx = (p.vx / s) * maxS; p.vy = (p.vy / s) * maxS; }
  }
  p.x = clamp(p.x + p.vx * dt, 18, GW - 18); p.y = clamp(p.y + p.vy * dt, 18, GH - 18);
  if (Math.hypot(p.vx, p.vy) > 25) p.face = lerpAngle(p.face, Math.atan2(p.vy, p.vx), 1 - Math.pow(0.0005, dt));
  p.trail.push({ x: p.x, y: p.y, a: g.dashT > 0 ? 1 : 0.6 });
  if (p.trail.length > 16) p.trail.shift();
  for (const t of p.trail) t.a *= 0.9;

  /* orbitals */
  if (M.orbitals > 0) {
    g.orbitA += dt * 4.2;
    const odmg = (2.5 + M.orbitals * 0.4) * M.dmg;
    for (let o = 0; o < M.orbitals; o++) {
      const a = g.orbitA + (o / M.orbitals) * TAU, ox = p.x + Math.cos(a) * 48, oy = p.y + Math.sin(a) * 48;
      for (const e of g.enemies) {
        if (e.dead || e.tele > 0 || e.orbT > 0) continue;
        if (Math.hypot(e.x - ox, e.y - oy) < e.r + 9) { e.orbT = 0.22; damageEnemy(e, odmg, '#7dd3fc'); }
      }
      for (let i = g.ebullets.length - 1; i >= 0; i--) { const b = g.ebullets[i]; if (Math.hypot(b.x - ox, b.y - oy) < b.r + 10) { g.ebullets.splice(i, 1); burst(b.x, b.y, '#7dd3fc', 3, 80, 1.6); } }
    }
  }

  /* auto cannon */
  if (M.blaster > 0) {
    g.shootT -= dt;
    if (g.shootT <= 0) {
      let best = null, bd = 1e9;
      for (const e of g.enemies) { if (e.dead || e.tele > 0) continue; const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < bd) { bd = d; best = e; } }
      if (best && bd < 560) {
        g.shootT = Math.max(0.13, 0.62 - M.blaster * 0.075);
        const ba = Math.atan2(best.y - p.y, best.x - p.x);
        const angs = M.spread ? [ba - 0.2, ba, ba + 0.2] : [ba];
        const dmg = (1 + M.blaster * 0.55) * M.dmg;
        for (const a of angs) g.bullets.push({ x: p.x, y: p.y, vx: Math.cos(a) * 640, vy: Math.sin(a) * 640, life: 1.2, dmg, pierce: M.pierce, hit: [] });
        if (g.t - (g.lastShootSfx || 0) > 0.12) { g.lastShootSfx = g.t; sfx.shoot(); }
      } else g.shootT = 0.1;
    }
  }
  for (let i = g.bullets.length - 1; i >= 0; i--) {
    const b = g.bullets[i];
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    let remove = b.life <= 0 || b.x < -20 || b.x > GW + 20 || b.y < -20 || b.y > GH + 20;
    if (!remove) {
      for (const e of g.enemies) {
        if (e.dead || e.tele > 0 || b.hit.includes(e)) continue;
        if (Math.hypot(e.x - b.x, e.y - b.y) < e.r + 5) {
          damageEnemy(e, b.dmg, '#7dd3fc'); b.hit.push(e);
          if (b.pierce > 0) b.pierce--; else { remove = true; break; }
        }
      }
    }
    if (remove) g.bullets.splice(i, 1);
  }

  /* orbs */
  const orbTarget = Math.round((g.mode === 'blitz' ? 9 : 5) * D.orb);
  if (g.orbs.filter((o) => !o.shard).length < orbTarget && g.orbT <= 0) { spawnOrb(false); g.orbT = 0.4; }
  const magR = (g.overdriveT > 0 ? 240 : 46) + M.magnet;
  for (let i = g.orbs.length - 1; i >= 0; i--) {
    const o = g.orbs[i];
    o.pulse += dt * 6; o.life -= dt;
    if (o.vx) { o.x = clamp(o.x + o.vx * dt, 20, GW - 20); o.y = clamp(o.y + o.vy * dt, 20, GH - 20); o.vx *= 0.94; o.vy *= 0.94; }
    if (o.life <= 0) { g.orbs.splice(i, 1); continue; }
    const dx = p.x - o.x, dy = p.y - o.y, dist = Math.hypot(dx, dy);
    if ((dist < magR || o.mag) && dist > 1) {
      const pull = (g.overdriveT > 0 || o.mag) ? 560 : 260 + M.magnet * 0.6;
      o.x += (dx / dist) * pull * dt; o.y += (dy / dist) * pull * dt;
    }
    if (dist < p.r + o.r + 5) {
      g.orbs.splice(i, 1);
      collectOrb(o);
    }
  }

  /* powerups + chests */
  g.powerT -= dt;
  if (g.powerT <= 0) { if (g.powerups.length < 2) spawnPowerup(); g.powerT = rand(11, 17); }
  for (let i = g.powerups.length - 1; i >= 0; i--) {
    const u = g.powerups[i];
    u.pulse += dt * 5; u.life -= dt;
    if (u.life <= 0) { g.powerups.splice(i, 1); continue; }
    if (Math.hypot(p.x - u.x, p.y - u.y) < p.r + u.r + 4) { g.powerups.splice(i, 1); applyPowerup(u); }
  }
  g.chestT -= dt;
  if (g.chestT <= 0) { if (g.chests.length < 1) spawnChest(); g.chestT = rand(20, 28); }
  for (let i = g.chests.length - 1; i >= 0; i--) {
    const c = g.chests[i];
    c.pulse += dt * 4; c.life -= dt;
    if (c.life <= 0) { g.chests.splice(i, 1); continue; }
    if (Math.hypot(p.x - c.x, p.y - c.y) < p.r + c.r + 6) {
      g.chests.splice(i, 1);
      const reward = Math.round((260 + rand(0, 200) + g.wave * 90) * shardMult());
      earn(reward); g.runShards += reward;
      if (Math.random() < 0.22) { profile.keys++; pop(c.x, c.y - 30, '+1 KEY', '#f5d68a'); }
      grantXp(55); g.nova = Math.min(100, g.nova + 30);
      burst(c.x, c.y, '#f2a43a', 26, 240, 3); ringFx(c.x, c.y, 60, '#f2a43a', 3);
      pop(c.x, c.y - 14, `CHEST +${fmt(reward)}`, '#f2a43a', 14); sfx.buy();
    }
  }

  /* spawning */
  g.nextBoss -= dt;
  if (g.nextBoss <= 0) {
    if (g.mode !== 'bossrush' || !g.enemies.some((e) => !e.dead && e.type === 'boss')) { spawnBossWave(); g.nextBoss = g.mode === 'bossrush' ? 12 : 26; }
    else g.nextBoss = 1;
  }
  if (g.mode !== 'bossrush') {
    g.spawnT -= dt;
    const interval = Math.max(0.2, (1.0 - g.t * 0.011) / D.spawn);
    const cap = Math.min(46, Math.round((6 + g.t * 0.26) * D.spawn));
    if (g.spawnT <= 0 && g.enemies.length < cap) { spawnEnemy(pickType()); g.spawnT = interval * rand(0.8, 1.2); }
  } else {
    g.escortT -= dt;
    if (g.escortT <= 0 && g.enemies.length < 12) { spawnEnemy(Math.random() < 0.6 ? 'drone' : 'dasher'); g.escortT = 2.6 / D.spawn; }
  }

  updateEnemies(dt);
  g.enemies = g.enemies.filter((e) => !e.dead);

  /* enemy bullets */
  const bts = g.freezeT > 0 ? 0.25 : 1;
  for (let i = g.ebullets.length - 1; i >= 0; i--) {
    const b = g.ebullets[i];
    b.x += b.vx * dt * bts; b.y += b.vy * dt * bts; b.life -= dt;
    if (b.life <= 0 || b.x < -40 || b.x > GW + 40 || b.y < -40 || b.y > GH + 40) { g.ebullets.splice(i, 1); continue; }
    if (Math.hypot(b.x - p.x, b.y - p.y) < p.r * 0.75 + b.r) {
      if (g.invuln <= 0 && g.overdriveT <= 0) { g.ebullets.splice(i, 1); hurtPlayer(); if (!g.active) return; }
      else if (g.overdriveT > 0) g.ebullets.splice(i, 1);
    }
  }

  /* lightning visuals */
  for (let i = g.bolts.length - 1; i >= 0; i--) { g.bolts[i].life -= dt; if (g.bolts[i].life <= 0) g.bolts.splice(i, 1); }
  syncHud();
}

function collectOrb(o) {
  const g = G, p = g.player, M = g.mods;
  if (o.shard) {
    const gained = Math.max(1, Math.round((28 + rand(0, 24)) * shardMult()));
    earn(gained); g.runShards += gained;
    burst(o.x, o.y, '#b98cff', 8, 140, 2); pop(o.x, o.y - 8, `+${fmt(gained)}`, '#c9a8ff'); sfx.shard();
    return;
  }
  const prev = g.combo;
  g.combo += M.comboGain; g.maxCombo = Math.max(g.maxCombo, g.combo); g.comboT = 2.4;
  g.orbsGot++; profile.stats.orbs++; trackMission('orbs', 1); trackMission('combo', g.combo, true);
  const pts = Math.round(50 * g.combo * g.scoreMult);
  g.score += pts;
  grantXp(8);
  g.nova = Math.min(100, g.nova + 4.5 * M.novaGain);
  stepBounty('orbs', 1); stepBounty('combo', g.combo, true);
  hint('orb', 'Gold orbs build your combo. Keep chaining them before the bar runs out: score is multiplied by the combo.');

  const crossed = [10, 25, 50].find((t) => prev < t && g.combo >= t);
  if (crossed) {
    g.score += g.combo * 100; g.nova = Math.min(100, g.nova + 15);
    ringFx(p.x, p.y, 150, '#f2a43a', 3); pop(p.x, p.y - 24, `x${g.combo} STREAK`, '#f2a43a', 15); sfx.level();
  } else {
    burst(o.x, o.y, '#f2a43a', 7, 130, 2); pop(o.x, o.y - 8, `+${fmt(pts)}`, '#f6c668'); sfx.orb(g.combo);
  }
  if (M.tesla > 0 && g.enemies.length) {
    const targets = g.enemies.filter((e) => !e.dead && e.tele <= 0 && Math.hypot(e.x - p.x, e.y - p.y) < 250 + M.tesla * 20)
      .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y)).slice(0, 1 + M.tesla);
    let fx = p.x, fy = p.y;
    for (const e of targets) { g.bolts.push({ x1: fx, y1: fy, x2: e.x, y2: e.y, life: 0.14 }); fx = e.x; fy = e.y; damageEnemy(e, (2 + M.tesla) * M.dmg, '#7dd3fc'); }
  }
}

function applyPowerup(u) {
  const g = G, M = g.mods;
  const info = PICKUPS.find((x) => x.id === u.type);
  ringFx(u.x, u.y, 70, info.color, 3); burst(u.x, u.y, info.color, 14, 170); sfx.power();
  pop(u.x, u.y - 14, info.name.toUpperCase(), info.color);
  if (u.type === 'overdrive') g.overdriveT = 5 + M.overdrive;
  else if (u.type === 'freeze') g.freezeT = 4;
  else if (u.type === 'shield') g.shield = true;
  else if (u.type === 'vortex') for (const o of g.orbs) o.mag = true;
  else if (u.type === 'repair') { if (g.hull < g.maxHull) g.hull++; else g.shield = true; }
  else if (u.type === 'cell') g.nova = Math.min(100, g.nova + 45);
}

function steer(e, tx, ty, speed, d, k = 4) {
  e.vx += (tx * speed - e.vx) * Math.min(1, k * d);
  e.vy += (ty * speed - e.vy) * Math.min(1, k * d);
}

function updateEnemies(dt) {
  const g = G, p = g.player, D = g.D;
  const globalTs = g.freezeT > 0 ? 0.2 : 1;
  for (const e of g.enemies) {
    if (e.dead) continue;
    e.flash = Math.max(0, e.flash - dt); e.orbT = Math.max(0, e.orbT - dt);
    if (e.tele > 0) { e.tele -= dt; continue; }
    const dx = p.x - e.x, dy = p.y - e.y, dist = Math.hypot(dx, dy) || 1, nx = dx / dist, ny = dy / dist;
    let ts = globalTs;
    if (g.mods.cryo > 0 && dist < 90 + g.mods.cryo * 30) ts *= 0.62 - g.mods.cryo * 0.08;
    const d = dt * ts;
    e.spin += d * 2.2;

    switch (e.type) {
      case 'drone': case 'splitlet': steer(e, nx, ny, e.speed, d, 4); break;
      case 'dasher': {
        e.stT -= d;
        if (e.st === 'seek') { steer(e, nx, ny, e.speed * 0.55, d, 3); if (e.stT <= 0) { e.st = 'wind'; e.stT = 0.65 / D.speed; e.ang = Math.atan2(dy, dx); } }
        else if (e.st === 'wind') {
          e.vx *= 1 - Math.min(1, 7 * d); e.vy *= 1 - Math.min(1, 7 * d);
          if (e.stT > 0.18) e.ang = lerpAngle(e.ang, Math.atan2(dy, dx), Math.min(1, 6 * d));
          if (e.stT <= 0) { e.st = 'dash'; e.stT = 0.55; const sp = 520 * D.speed; e.vx = Math.cos(e.ang) * sp; e.vy = Math.sin(e.ang) * sp; }
        } else { if (e.stT <= 0) { e.st = 'seek'; e.stT = rand(1.2, 2.0); } }
        break;
      }
      case 'gunner': {
        const want = dist > 310 ? 1 : dist < 210 ? -1 : 0;
        steer(e, nx * want - ny * e.dir * 0.8, ny * want + nx * e.dir * 0.8, e.speed, d, 3);
        e.fire -= d;
        if (e.fire <= 0 && dist < 560) {
          e.fire = (2.3 / D.fire) * rand(0.85, 1.2);
          aimShots(e, g.wave >= 8 ? 3 : g.wave >= 4 ? 2 : 1, 0.2, 235);
        }
        break;
      }
      case 'tank': {
        steer(e, nx, ny, e.speed, d, 2.4);
        e.fire -= d;
        if (e.fire <= 0 && g.wave >= 2) { e.fire = (4.4 / D.fire) * rand(0.9, 1.15); ringShots(e, 8, 140); }
        break;
      }
      case 'splitter': steer(e, nx, ny, e.speed, d, 3); break;
      case 'mine': {
        if (!e.armed) { steer(e, nx, ny, e.speed, d, 2); if (dist < 140) e.armed = true; }
        else { e.vx *= 1 - Math.min(1, 6 * d); e.vy *= 1 - Math.min(1, 6 * d); e.fuse -= d; if (e.fuse <= 0) { explodeMine(e); continue; } }
        break;
      }
      case 'boss': {
        const want = dist > 250 ? 1 : dist < 160 ? -0.7 : 0;
        steer(e, nx * want - ny * e.dir * 0.45, ny * want + nx * e.dir * 0.45, e.speed * (e.phase === 2 ? 1.25 : 1), d, 2);
        if (e.phase === 1 && e.hp < e.maxHp * 0.5) { e.phase = 2; ringFx(e.x, e.y, 220, '#ff7a45', 5, 1, 7); pop(e.x, e.y - 40, 'PHASE 2', '#ff7a45', 15); g.shake = 11; sfx.boss(); }
        e.bt1 -= d;
        if (e.bt1 <= 0) { e.bt1 = (e.phase === 2 ? 1.8 : 2.6) / D.fire; aimShots(e, e.phase === 2 ? 5 : 3, 0.22, 255); }
        e.bt2 -= d;
        if (e.bt2 <= 0) { e.bt2 = (e.phase === 2 ? 4.2 : 5.6) / D.fire; ringShots(e, 12 + Math.min(8, e.tier * 2), 165); }
        e.bt3 -= d;
        if (e.bt3 <= 0) { e.bt3 = 7.5; if (g.enemies.length < 34) for (let i = 0; i < 2; i++) spawnEnemy('dasher', e.x, e.y, { tele: 0.3, noElite: true }); }
        if (e.phase === 2) { e.sp -= d; if (e.sp <= 0) { e.sp = 0.14 / Math.sqrt(D.fire); e.spA += 0.55; fireEnemy(e.x, e.y, e.spA, 185, 4); fireEnemy(e.x, e.y, e.spA + Math.PI, 185, 4); } }
        break;
      }
      default: break;
    }

    e.x += e.vx * d; e.y += e.vy * d;
    if (e.type !== 'dasher' || e.st !== 'dash') { e.x = clamp(e.x, 8, GW - 8); e.y = clamp(e.y, 8, GH - 8); }
    else if (e.x < -60 || e.x > GW + 60 || e.y < -60 || e.y > GH + 60) { e.st = 'seek'; e.stT = 1; e.x = clamp(e.x, 8, GW - 8); e.y = clamp(e.y, 8, GH - 8); }
    if (e.type === 'dasher') e.face = Math.hypot(e.vx, e.vy) > 25 ? Math.atan2(e.vy, e.vx) : Math.atan2(dy, dx);
    if (e.type === 'gunner') e.face = Math.atan2(dy, dx);

    if (Math.hypot(p.x - e.x, p.y - e.y) < p.r + e.r - 2) {
      if (e.type === 'mine') { explodeMine(e); continue; }
      if (g.overdriveT > 0) { damageEnemy(e, e.type === 'boss' ? 8 : 99, '#c084fc'); if (e.type === 'boss') g.invuln = Math.max(g.invuln, 0.4); }
      else if (g.invuln <= 0) {
        hurtPlayer();
        if (!g.active) return;
        if (e.type !== 'boss' && e.type !== 'tank') { e.dead = true; burst(e.x, e.y, base(e), 8, 160); }
      }
    }
  }
}

/* effects tick (runs for the debrief screen too) */
function updateFx(dt) {
  const g = G;
  if (!g || g.paused) return;
  for (let i = g.parts.length - 1; i >= 0; i--) {
    const q = g.parts[i];
    q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.94; q.vy *= 0.94; q.life -= dt;
    if (q.life <= 0) g.parts.splice(i, 1);
  }
  for (let i = g.rings.length - 1; i >= 0; i--) {
    const r = g.rings[i];
    r.r += (r.max - r.r) * r.speed * dt; r.a -= 1.5 * dt;
    if (r.a <= 0) g.rings.splice(i, 1);
  }
  for (let i = g.pops.length - 1; i >= 0; i--) {
    const q = g.pops[i];
    q.y -= 32 * dt; q.life -= dt * 1.1;
    if (q.life <= 0) g.pops.splice(i, 1);
  }
  if (!g.active) { g.shake = Math.max(0, g.shake - dt * 40); g.t += 0; }
}

/* ---- run end + debrief ---- */
function endRun(title, silent = false) {
  const g = G;
  if (!g || !g.active) return;
  g.active = false; g.paused = false;
  hideLayer();
  const p = g.player;
  g.shake = 20; burst(p.x, p.y, g.ship.color, 40, 320, 3); ringFx(p.x, p.y, 200, g.ship.color, 4, 1, 6);
  sfx.hit();

  const bonus = Math.round(g.score * 0.02 * g.yieldBase);
  earn(bonus); g.runShards += bonus;
  const newBest = g.score > profile.bestScore;
  if (newBest) profile.bestScore = g.score;
  if (g.score > (profile.modeBest[g.mode] || 0)) profile.modeBest[g.mode] = g.score;
  profile.stats.runs++;
  profile.stats.maxCombo = Math.max(profile.stats.maxCombo, g.maxCombo);
  profile.stats.bestWave = Math.max(profile.stats.bestWave, g.wave);
  profile.avgRun = Math.max(Math.round(profile.avgRun * 0.85), Math.round(profile.avgRun * 0.6 + g.runShards * 0.4));
  trackMission('score', g.score, true); trackMission('wave', g.wave, true);
  const xpGain = Math.max(30, Math.round(g.score / 70) + g.kills * 4 + g.wave * 12);
  addPilotXp(xpGain);
  const newTrophies = TROPHIES.filter((t) => t.check(profile) && !g.trophiesAtStart.has(t.id));
  save();

  if (silent) { returnToLobby(); return; }
  const afford = SHIPS.filter((s) => !profile.ownedShips.includes(s.id) && profile.shards >= s.cost).sort((a, b) => b.cost - a.cost)[0];
  setTimeout(() => {
    if (!G || G !== g || g.active) return;
    showLayer(`<div class="modal-card debrief">
      <div class="eyebrow">${g.modeName} &middot; ${g.D.name}</div>
      <h2>${title}</h2>
      ${newBest ? '<div class="pill gold">New personal best</div>' : ''}
      <div class="tiles four">
        <div class="tile"><span class="muted">Score</span><b>${fmtFull(g.score)}</b></div>
        <div class="tile"><span class="muted">Best combo</span><b>x${g.maxCombo}</b></div>
        <div class="tile"><span class="muted">Wave</span><b>${g.wave}</b></div>
        <div class="tile"><span class="muted">Enemies</span><b>${g.kills}</b></div>
      </div>
      <div class="payout">
        <div><span class="muted">Collected in run</span><b>${shardTag(g.runShards - bonus)}</b></div>
        <div><span class="muted">Score bonus</span><b>${shardTag(bonus)}</b></div>
        <div><span class="muted">Pilot XP</span><b>+${fmt(xpGain)}</b></div>
        <div class="total"><span>Total shards</span><b>${shardTag(g.runShards)}</b></div>
      </div>
      ${newTrophies.length ? `<div class="notice">Trophy unlocked: ${newTrophies.map((t) => t.name).join(', ')}. Claim it in Career.</div>` : ''}
      ${afford ? `<div class="notice">You can now afford <b>${afford.name}</b> in the Hangar.</div>` : ''}
      <div class="modal-actions"><button class="btn ghost" data-act="lobby">Back to lobby</button><button class="btn primary" data-act="retry">Fly again</button></div>
    </div>`);
  }, silent ? 0 : 900);
}

/* ---- HUD ---- */
const H = {};
['hudXpBar', 'hudWaveLbl', 'hudScore', 'hudQuestText', 'hudQuestProg', 'hudHull', 'hudShield', 'hudShards', 'bossBar', 'bossName', 'bossFill', 'hint',
  'comboBox', 'hudCombo', 'hudComboTier', 'hudComboBar', 'hudLvl', 'hudXpText', 'upgradeBtn', 'upgradeCount', 'dashBtn', 'dashCd', 'novaBtn', 'novaCd']
  .forEach((id) => { H[id] = document.getElementById(id); });
const setText = (el, v) => { if (el._v !== v) { el._v = v; el.textContent = v; } };
const setW = (el, pct) => { const v = Math.round(clamp(pct, 0, 100) * 10) / 10; if (el._w !== v) { el._w = v; el.style.width = v + '%'; } };

function syncHud() {
  const g = G;
  if (!g) return;
  setText(H.hudScore, fmtFull(g.score));
  setText(H.hudWaveLbl, g.mode === 'blitz' ? `${Math.ceil(g.timeLeft)}s left` : `Wave ${g.wave}`);
  setText(H.hudShards, fmt(g.runShards));

  const hk = `${g.hull}/${g.maxHull}`;
  if (g.hullKey !== hk) {
    g.hullKey = hk;
    H.hudHull.innerHTML = Array.from({ length: g.maxHull }, (_, i) => `<i class="pip ${i < g.hull ? 'on' : ''}"></i>`).join('');
    H.hudHull.classList.toggle('low', g.hull === 1 && g.maxHull > 1);
  }
  H.hudShield.classList.toggle('hidden', !g.shield);

  if (g.quest) { setText(H.hudQuestText, g.quest.text); setText(H.hudQuestProg, `${g.quest.progress}/${g.quest.target}`); }

  setText(H.hudCombo, `x${g.combo}`);
  const tier = g.combo >= 50 ? 'cosmic' : g.combo >= 25 ? 'overload' : g.combo >= 10 ? 'fever' : '';
  setText(H.hudComboTier, tier ? tier.toUpperCase() : '');
  H.comboBox.dataset.tier = tier;
  setW(H.hudComboBar, g.combo > 1 ? (g.comboT / 2.4) * 100 : 0);

  setText(H.hudLvl, `LV ${g.level}`);
  setText(H.hudXpText, `${g.xp}/${g.xpNext}`);
  setW(H.hudXpBar, (g.xp / g.xpNext) * 100);
  const hasPending = g.pending > 0;
  H.upgradeBtn.classList.toggle('hidden', !hasPending || g.draftOpen);
  setText(H.upgradeCount, hasPending ? String(g.pending) : '');

  const dashReady = g.dashCd <= 0, novaReady = g.nova >= 100;
  H.dashBtn.classList.toggle('ready', dashReady);
  H.novaBtn.classList.toggle('ready', novaReady);
  setW(H.dashCd, dashReady ? 100 : (1 - g.dashCd / g.dashMax) * 100);
  setW(H.novaCd, g.nova);

  const bosses = g.enemies.filter((e) => e.type === 'boss' && !e.dead);
  H.bossBar.classList.toggle('hidden', !bosses.length);
  if (bosses.length) {
    const hp = bosses.reduce((s, e) => s + Math.max(0, e.hp), 0), mx = bosses.reduce((s, e) => s + e.maxHp, 0);
    setText(H.bossName, bosses.length > 1 ? `Juggernauts x${bosses.length}` : 'Juggernaut');
    setW(H.bossFill, (hp / mx) * 100);
  }

  const now = performance.now();
  if (!g.hintUntil || now > g.hintUntil) {
    if (g.hintQ.length && g.active && !g.paused) { setText(H.hint, g.hintQ.shift()); H.hint.classList.remove('hidden'); g.hintUntil = now + 5600; }
    else H.hint.classList.add('hidden');
  }
}

/* ---- drawing ---- */
const POWER_GLYPH = { overdrive: 'O', freeze: 'F', shield: 'A', vortex: 'V', repair: '+', cell: 'N' };

function drawStars(c, g, tt) {
  const ox = -(g.player.x - GW / 2), oy = -(g.player.y - GH / 2);
  for (const L of starLayers) {
    c.fillStyle = '#dfe8ff';
    for (const s of L.pts) {
      const x = (((s.x + ox * L.par) % GW) + GW) % GW;
      const y = (((s.y + oy * L.par + tt * L.drift) % GH) + GH) % GH;
      c.globalAlpha = L.a * (0.65 + 0.35 * Math.sin(tt * 1.7 + s.tw));
      c.fillRect(x, y, L.size, L.size);
    }
  }
  c.globalAlpha = 0.07; c.fillStyle = '#9fb4ff';
  const gx = ((ox * 0.2) % 56 + 56) % 56, gy = ((oy * 0.2) % 56 + 56) % 56;
  for (let x = gx; x < GW; x += 56) for (let y = gy; y < GH; y += 56) c.fillRect(x, y, 1.6, 1.6);
  c.globalAlpha = 1;
}

function drawLightning(c, b) {
  const n = 6;
  c.beginPath(); c.moveTo(b.x1, b.y1);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    c.lineTo(lerp(b.x1, b.x2, t) + rand(-9, 9), lerp(b.y1, b.y2, t) + rand(-9, 9));
  }
  c.lineTo(b.x2, b.y2);
  c.stroke();
}

function drawGame(now) {
  const g = G;
  if (!g) return;
  const c = cx, tt = now / 1000;
  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  let sx = 0, sy = 0;
  if (g.shake > 0 && profile.settings.shake) { sx = (Math.random() - 0.5) * g.shake; sy = (Math.random() - 0.5) * g.shake; }
  c.save(); c.translate(sx, sy);
  c.drawImage(g.bg, -8, -8, GW + 16, GH + 16);
  drawStars(c, g, tt);

  const p = g.player;

  /* shockwave rings */
  for (const r of g.rings) {
    c.globalAlpha = clamp(r.a, 0, 1); c.strokeStyle = r.color; c.lineWidth = r.w * clamp(r.a + 0.3, 0.3, 1);
    c.beginPath(); c.arc(r.x, r.y, r.r, 0, TAU); c.stroke();
  }
  c.globalAlpha = 1;

  /* cryo field */
  if (g.mods.cryo > 0 && g.hull > 0) {
    const R = 90 + g.mods.cryo * 30;
    const gr = c.createRadialGradient(p.x, p.y, R * 0.3, p.x, p.y, R);
    gr.addColorStop(0, 'rgba(120,200,255,0)'); gr.addColorStop(1, 'rgba(120,200,255,0.13)');
    c.fillStyle = gr; c.beginPath(); c.arc(p.x, p.y, R, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(150,215,255,0.35)'; c.lineWidth = 1; c.setLineDash([3, 6]); c.beginPath(); c.arc(p.x, p.y, R, 0, TAU); c.stroke(); c.setLineDash([]);
  }

  /* orbs */
  for (const o of g.orbs) {
    if (o.life < 3 && Math.floor(o.life * 7) % 2 === 0) continue;
    const r = o.r + Math.sin(o.pulse) * 1.1;
    if (o.shard) {
      drawGlow(c, o.x, o.y, r * 3.3, '#a77bff', 0.85);
      c.fillStyle = '#e1d2ff'; c.strokeStyle = '#ffffff'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(o.x, o.y - r - 4); c.lineTo(o.x + r * 0.8, o.y); c.lineTo(o.x, o.y + r + 4); c.lineTo(o.x - r * 0.8, o.y); c.closePath(); c.fill(); c.stroke();
    } else {
      drawGlow(c, o.x, o.y, r * 3.2, '#f2a43a', 0.85);
      c.fillStyle = '#ffe0a0'; c.beginPath(); c.arc(o.x, o.y, r * 0.78, 0, TAU); c.fill();
      c.strokeStyle = '#fff6df'; c.lineWidth = 1.2; c.beginPath(); c.arc(o.x, o.y, r * 0.78, 0, TAU); c.stroke();
    }
  }

  /* powerups */
  for (const u of g.powerups) {
    if (u.life < 3 && Math.floor(u.life * 7) % 2 === 0) continue;
    const info = PICKUPS.find((x) => x.id === u.type), r = u.r + Math.sin(u.pulse) * 1.5;
    drawGlow(c, u.x, u.y, r * 3, info.color, 0.7);
    c.fillStyle = 'rgba(8,10,16,0.88)'; c.strokeStyle = info.color; c.lineWidth = 2;
    c.save(); c.translate(u.x, u.y); polyPath(c, 6, r + 2, Math.PI / 6); c.fill(); c.stroke(); c.restore();
    c.fillStyle = info.color; c.font = '800 13px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(POWER_GLYPH[u.type], u.x, u.y + 1);
  }

  /* chests */
  for (const ch of g.chests) {
    if (ch.life < 4 && Math.floor(ch.life * 7) % 2 === 0) continue;
    c.save(); c.translate(ch.x, ch.y + Math.sin(ch.pulse) * 3);
    drawGlow(c, 0, 0, 40, '#f2a43a', 0.6);
    c.fillStyle = '#7a4a14'; c.strokeStyle = '#f6c668'; c.lineWidth = 2;
    c.beginPath(); c.roundRect(-14, -10, 28, 21, 3); c.fill(); c.stroke();
    c.fillStyle = '#f6c668'; c.fillRect(-14, -3, 28, 4); c.fillRect(-3, -4, 6, 8);
    c.restore();
  }

  /* enemies */
  const frozen = g.freezeT > 0;
  for (const e of g.enemies) if (e.type !== 'boss') drawEnemy(c, e, tt, frozen);
  for (const e of g.enemies) if (e.type === 'boss') drawEnemy(c, e, tt, frozen);

  /* bullets */
  for (const b of g.ebullets) {
    drawGlow(c, b.x, b.y, b.r * 3.6, '#ff3b6b', 0.85);
    c.fillStyle = '#ffffff'; c.beginPath(); c.arc(b.x, b.y, b.r * 0.55, 0, TAU); c.fill();
    c.strokeStyle = '#ff5d85'; c.lineWidth = 1.6; c.beginPath(); c.arc(b.x, b.y, b.r, 0, TAU); c.stroke();
  }
  c.lineCap = 'round';
  for (const b of g.bullets) {
    drawGlow(c, b.x, b.y, 11, '#7dd3fc', 0.8);
    c.strokeStyle = '#e8f9ff'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(b.x - b.vx * 0.028, b.y - b.vy * 0.028); c.lineTo(b.x, b.y); c.stroke();
  }
  if (g.bolts.length) {
    c.save(); c.globalCompositeOperation = 'lighter'; c.lineWidth = 2.2; c.strokeStyle = 'rgba(170,230,255,0.95)';
    for (const b of g.bolts) drawLightning(c, b);
    c.restore();
  }
  c.lineCap = 'butt';

  /* orbitals */
  if (g.mods.orbitals > 0 && g.hull > 0) {
    for (let o = 0; o < g.mods.orbitals; o++) {
      const a = g.orbitA + (o / g.mods.orbitals) * TAU, ox = p.x + Math.cos(a) * 48, oy = p.y + Math.sin(a) * 48;
      for (let k = 1; k <= 3; k++) drawGlow(c, p.x + Math.cos(a - k * 0.16) * 48, p.y + Math.sin(a - k * 0.16) * 48, 7 - k, '#7dd3fc', 0.35 - k * 0.08);
      drawGlow(c, ox, oy, 15, '#7dd3fc', 0.9);
      c.fillStyle = '#e6f8ff'; c.beginPath(); c.arc(ox, oy, 4.6, 0, TAU); c.fill();
    }
  }

  /* player */
  if (g.hull > 0) {
    const sp = Math.hypot(p.vx, p.vy);
    c.save(); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < p.trail.length; i++) {
      const t = p.trail[i], k = (i + 1) / p.trail.length;
      c.fillStyle = g.overdriveT > 0 ? `rgba(200,140,255,${t.a * 0.35})` : rgba(g.ship.color, t.a * 0.3);
      c.beginPath(); c.arc(t.x, t.y, p.r * k * 0.9, 0, TAU); c.fill();
    }
    c.restore();
    if (g.overdriveT > 0) drawGlow(c, p.x, p.y, 56, '#c084fc', 0.55 + 0.2 * Math.sin(tt * 14));
    if (g.shield) {
      c.save(); c.translate(p.x, p.y);
      c.strokeStyle = 'rgba(61,220,151,0.85)'; c.fillStyle = 'rgba(61,220,151,0.1)'; c.lineWidth = 2;
      c.beginPath(); c.arc(0, 0, p.r + 11, 0, TAU); c.fill(); c.stroke();
      c.strokeStyle = 'rgba(61,220,151,0.35)'; c.lineWidth = 1; c.setLineDash([4, 6]); c.rotate(tt * 1.3); c.beginPath(); c.arc(0, 0, p.r + 15, 0, TAU); c.stroke(); c.setLineDash([]);
      c.restore();
    }
    const blink = g.invuln > 0 && g.dashT <= 0 && Math.floor(g.invuln * 16) % 2 === 0;
    if (!blink) {
      c.save(); c.translate(p.x, p.y); c.rotate(p.face);
      drawShip(c, g.ship, { t: tt, thrust: clamp(sp / 260, 0.25, 1) + (g.dashT > 0 ? 0.8 : 0), tint: g.overdriveT > 0 ? '#e0a8ff' : null });
      c.restore();
    }
  }

  /* particles */
  c.save(); c.globalCompositeOperation = 'lighter';
  for (const q of g.parts) {
    c.globalAlpha = clamp(q.life / q.max, 0, 1);
    c.fillStyle = q.color;
    c.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
  }
  c.restore(); c.globalAlpha = 1;

  /* floating text */
  c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
  for (const q of g.pops) {
    c.globalAlpha = clamp(q.life * 1.5, 0, 1);
    c.font = `800 ${q.size}px system-ui, "Segoe UI", sans-serif`;
    c.lineWidth = 3.5; c.strokeStyle = 'rgba(4,6,12,0.85)'; c.strokeText(q.text, q.x, q.y);
    c.fillStyle = q.color; c.fillText(q.text, q.x, q.y);
  }
  c.globalAlpha = 1;
  c.restore();

  /* screen overlays */
  c.drawImage(vignette, 0, 0, GW, GH);
  if (g.freezeT > 0) { c.fillStyle = 'rgba(90,170,255,0.07)'; c.fillRect(0, 0, GW, GH); }
  if (g.novaFlash > 0) { c.fillStyle = `rgba(230,215,255,${(g.novaFlash / 0.35) * 0.4})`; c.fillRect(0, 0, GW, GH); }
  if (g.active && g.hull === 1 && g.maxHull > 1) {
    const a = 0.12 + 0.08 * Math.sin(tt * 6);
    const gr = c.createRadialGradient(GW / 2, GH / 2, GH * 0.4, GW / 2, GH / 2, GH * 0.95);
    gr.addColorStop(0, 'rgba(255,40,60,0)'); gr.addColorStop(1, `rgba(255,40,60,${a})`);
    c.fillStyle = gr; c.fillRect(0, 0, GW, GH);
  }
}

/* ---------------------------------------------------------------- 9. loop + boot */
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  if (!gameEl.classList.contains('hidden')) {
    if (G) { update(dt); updateFx(dt); drawGame(now); if (!G.active) syncHud(); }
  } else {
    drawLobbyBg(dt);
    if (UI.tab === 'deploy' && UI.deployCv && document.body.contains(UI.deployCv)) paintShipCanvas(UI.deployCv, shipById(profile.selectedShip), now / 1000);
  }
  requestAnimationFrame(frame);
}

function boot() {
  resizeBg();
  ensureDaily();
  refreshAll();
  if (!profile.tutorialDone) setTimeout(showTutorial, 450);
  if (location.hash === '#debug') window.__ovn = { profile, startRun, endRun, get G() { return G; }, update, updateFx, drawGame, syncHud, fmt, SHIPS, UPGRADES, CRATES, openDraft, pickAugment, rollCrate, showTutorial, keys, ptr, refreshAll, openCrate, buyShip, buyUpgrade, ensureDaily, claimDaily, claimMission, doAscend, ascensionGain, hurtPlayer };
  requestAnimationFrame(frame);
}
boot();

})();
