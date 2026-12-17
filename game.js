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
  { id: 'pilot',     name: 'Pilot',     tag: 'Standard',   speed: 1.07, hp: 1.15, spawn: 1.15, ramp: 1.2,  bullet: 1.08, fire: 1.15, boss: 1.2,    shard: 1,   score: 1,   orb: 1,
    desc: 'The intended challenge. Enemies shoot back and the swarm keeps growing.' },
  { id: 'veteran',   name: 'Veteran',   tag: 'Hard',       speed: 1.2,  hp: 1.45, spawn: 1.35, ramp: 1.45, bullet: 1.2,  fire: 1.4,  boss: 1.55, shard: 2,   score: 1.5, orb: 0.9,
    desc: 'Faster enemies, denser bullet patterns, tougher bosses. Twice the shards.' },
  { id: 'nightmare', name: 'Nightmare', tag: 'Brutal',     speed: 1.4,  hp: 1.9,  spawn: 1.65, ramp: 1.95, bullet: 1.35, fire: 1.75, boss: 2.1,  shard: 4.5, score: 2.5, orb: 0.8,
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
    contains: ['1.5K to 5K shards', 'Small pilot XP', 'Pilot XP only, no keys'] },
  { id: 'ion', name: 'Ion Strongbox', rarity: 'rare', keys: 2, shards: 90000,
    blurb: 'A pressurized hex case with its own power cell.',
    contains: ['30K to 120K shards', 'Pilot XP', 'Pilot XP only, no keys'] },
  { id: 'voidglass', name: 'Voidglass Reliquary', rarity: 'epic', keys: 5, shards: 4000000,
    blurb: 'Crystal faces that never quite hold still.',
    contains: ['1.2M to 5.5M shards', '8% Shard Surge booster'] },
  { id: 'forge', name: 'Solar Forge Vault', rarity: 'legendary', keys: 12, shards: 200000000,
    blurb: 'A round bulkhead door that is warm to the touch.',
    contains: ['60M to 260M shards', '12% Shard Surge booster', '1.5% a ship unlock'] },
  { id: 'monolith', name: 'Eventide Monolith', rarity: 'mythic', keys: 25, shards: 6000000000,
    blurb: 'A black slab that hums at a pitch you feel in your teeth.',
    contains: ['1.6B to 8B shards', '15% Shard Surge booster', '3% a ship unlock'] },
  { id: 'ark', name: 'Genesis Ark', rarity: 'celestial', keys: 60, shards: 45000000000,
    blurb: 'Nested rings around something nobody has opened yet.',
    contains: ['14B to 62B shards', '20% Shard Surge booster', '5% a ship unlock'] }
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


/* Mutators: optional run modifiers. Harder rules, bigger payouts. */
const MUTATORS = [
  { id: 'glass',     name: 'Glass Hull',      shard: 1.8,  score: 1.5,  desc: 'Your hull is 1 and shields are offline. One hit ends your run.' },
  { id: 'swarm',     name: 'Swarm Protocol',  shard: 1.4,  score: 1.25, desc: '60% more enemies on screen and more orbs to chase.' },
  { id: 'ironrain',  name: 'Iron Rain',       shard: 1.35, score: 1.2,  desc: 'Enemy bullets fly 35% faster and shooters fire more often.' },
  { id: 'overclock', name: 'Overclocked',     shard: 1.4,  score: 1.25, desc: 'Every enemy moves 30% faster.' },
  { id: 'hunters',   name: 'Elite Hunt',      shard: 1.3,  score: 1.3,  desc: 'Elites show up three times as often and drop double shards.' }
];
const mutById = (id) => MUTATORS.find((m) => m.id === id);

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
  'Keys open crates for their full drops. Crates bought with shards pay back less than they cost, so they are a shard sink, not a way to get rich.',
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
  p2Ship: 'vanguard', mutators: [], coop: false, netName: '',
  ownedShips: ['vanguard'], upgrades: {},
  claimedTrophies: [],
  stats: { runs: 0, kills: 0, bossKills: 0, maxCombo: 1, bestWave: 1, orbs: 0, playSec: 0 },
  daily: { day: '', missions: [] },
  streak: { count: 0, last: '' },
  pity: {},
  cores: 0, ascensions: 0, earnedCycle: 0, lifetime: 0,
  booster: { runs: 0, mult: 2 },
  avgRun: 3000,
  story: { done: 0, seen: false }, fixV: 0, hints: {}, tutorialDone: false, guideSeen: false,
  settings: { sfx: true, vol: 0.6, shake: true, quality: 'high', gfx3d: true, cam: 'cine' }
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
      if ((p.fixV || 0) < 2) {   // one-time cleanup of balances inflated by the old crate/key loop
        p.fixV = 2;
        if (!(p.shards <= 2e11)) p.shards = 2e11;
        if (!(p.keys <= 80)) p.keys = 80;
        if (!(p.lifetime <= 1e12)) p.lifetime = 1e12;
        if (!(p.earnedCycle <= 1e12)) p.earnedCycle = 1e12;
      }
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
      base.tutorialDone = true; base.story.seen = true;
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
  graze: () => tone(1500, 'sine', 0.03, 0.02, 1900),
  revive: () => { tone(400, 'triangle', 0.15, 0.08, 800); tone(800, 'triangle', 0.2, 0.08, 1200, 0.1); },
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

/* Shard-bought crates are a money sink: their payout is scaled so the average return is ~45% of the price,
   whatever the roll. (Without this, buying crates with their own payout compounded without limit.) */
const SHARD_CRATE_RETURN = 0.45, JACKPOT_RATE = 0.125;
const KEY_CRATE_SCALE = { scrap: 1, ion: 0.9, voidglass: 0.45, forge: 0.1, monolith: 0.035, ark: 0.018 };
function shardCrateFactor(c) {
  const T = CRATE_TABLE[c.id], ev = (1 - JACKPOT_RATE) * (T.lo + T.hi) / 2 + JACKPOT_RATE * T.hi * 2;
  return (SHARD_CRATE_RETURN * c.shards) / ev;
}
function rollCrate(c, pay) {
  const T = CRATE_TABLE[c.id], F = pay === 'shard' ? shardCrateFactor(c) : 1;
  const pity = profile.pity[c.id] || 0;
  const jackpot = pity >= PITY_AT - 1 || Math.random() < 0.05;
  profile.pity[c.id] = jackpot ? 0 : pity + 1;

  // Crates never pay out keys: keys come only from play (ranks, daily, missions, chests, story). Letting crates pay keys
  // made shards -> keys -> bigger crates a loop with no ceiling. Key-paid crates are also scaled by KEY_CRATE_SCALE.
  const KF = pay === 'key' ? (KEY_CRATE_SCALE[c.id] || 1) : 1;
  const res = { shards: Math.round(rand(T.lo, T.hi) * F * KF), xp: T.xp, keys: 0, booster: false, ship: null, jackpot };
  if (Math.random() < T.boostP) res.booster = true;
  if (jackpot) { res.shards = Math.round(T.hi * 2 * F * KF); res.xp *= 2; res.booster = res.booster || T.boostP > 0; }

  if (T.shipP && (jackpot ? Math.random() < T.shipP * 3 : Math.random() < T.shipP)) {
    const pool = SHIPS.filter((s) => !profile.ownedShips.includes(s.id) && s.cost <= T.shipCap && s.cost > 0);
    if (pool.length) res.ship = pick(pool);
  }
  return res;
}

function crateRange(c, pay) {
  const T = CRATE_TABLE[c.id], F = pay === 'shard' ? shardCrateFactor(c) : (KEY_CRATE_SCALE[c.id] || 1);
  return `${fmt(T.lo * F)} to ${fmt(T.hi * F)}`;
}
function openCrate(id, pay) {
  const c = CRATES.find((x) => x.id === id);
  if (!c) return;
  if (pay === 'key') { if (profile.keys < c.keys) { sfx.deny(); return; } profile.keys -= c.keys; }
  else { if (profile.shards < c.shards) { sfx.deny(); return; } profile.shards -= c.shards; }
  const res = rollCrate(c, pay);
  profile.shards += res.shards;   // crate payouts do not count as earned income, and crates give no pilot XP (no key loop through ranks)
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
  duel() { return duelPanel(); },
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
        <div class="panel pad duel-cta" style="background:linear-gradient(135deg,rgba(111,216,255,.1),rgba(197,139,255,.1));border:1px solid #2d3a5e"><div style="display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap"><div><div class="eyebrow" style="color:#9fe9ff">NEW &middot; 3D DUEL</div><h2 style="margin:4px 0 2px">Fly in 3D versus a bot</h2><p class="muted" style="margin:0">Pitch, yaw and roll in a box arena. Pick a difficulty, best of 3.</p></div><button class="btn primary" data-act="tab" data-tab="duel">Open Duel</button></div></div>
        ${storyPanel()}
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
            <button class="btn primary xl" data-act="launch">${ic('play', 'fill')}<span>${profile.coop ? 'Launch 2 player sortie' : 'Launch sortie'}</span></button>
            <button class="btn ghost" data-act="tab" data-tab="missions">Change mode or difficulty</button>
          </div>
          <div class="tip"><b>Tip</b><span>${tip}</span></div>
        </div>


        <div class="panel pad together">
          <div class="panel-head"><h3>Play together</h3><span class="muted">Squad runs scale up the enemies and pay a link bonus when you fly close.</span></div>
          <div class="tog-grid">
            <div class="tog-card ${profile.coop ? 'is-on' : ''}">
              <b>Same device</b>
              <p class="muted">Two pilots, one keyboard. P1: WASD, Q dash, E nova. P2: arrows, . dash, / nova.</p>
              ${profile.coop ? `<label class="field">Player 2 ship<select data-act="p2Ship">${profile.ownedShips.map((id) => `<option value="${id}" ${profile.p2Ship === id ? 'selected' : ''}>${esc(shipById(id).name)}</option>`).join('')}</select></label>` : ''}
              <button class="btn ${profile.coop ? 'primary' : 'ghost'}" data-act="toggleCoop">${profile.coop ? 'Two players: on' : 'Turn on two players'}</button>
            </div>
            <div class="tog-card">
              <b>Online room</b>
              <p class="muted">Up to 4 pilots. One person hosts and shares a 5 character code.</p>
              <div class="tog-btns"><button class="btn primary" data-act="hostRoom">Host a room</button><button class="btn ghost" data-act="joinPrompt">Join with code</button></div>
            </div>
          </div>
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
    const muts = MUTATORS.map((m) => { const on = (profile.mutators || []).includes(m.id); return `<button class="diff mut ${on ? 'is-active' : ''}" data-act="toggleMut" data-id="${m.id}">
        <b>${m.name}</b><span class="muted">${m.desc}</span>
        <span class="pill gold">x${m.shard} shards</span><span class="pill">x${m.score} score</span>
      </button>`; }).join('');
    return `<section>
      <div class="page-head"><h2>Mission setup</h2><p class="muted">Mode changes the rules of the sortie. Difficulty changes how hard the enemies hit and how much each run pays.</p></div>
      <h3 class="sub">Mode</h3><div class="grid g2">${modes}</div>
      <h3 class="sub">Difficulty</h3><div class="diff-row">${diffs}</div>
      <h3 class="sub">Mutators <span class="muted">stack as many as you dare. Each one pays more.</span></h3><div class="diff-row">${muts}</div>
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
        <ul class="perks">${[`With keys: ${crateRange(c, 'key')} shards`, `With shards: ${crateRange(c, 'shard')} shards`, ...c.contains.slice(1)].map((x) => `<li>${x}</li>`).join('')}</ul>
        <div class="pity"><span class="muted">Jackpot guaranteed in ${PITY_AT - pity} open${PITY_AT - pity === 1 ? '' : 's'}</span>${bar((pity / (PITY_AT - 1)) * 100, 'thin')}</div>
        <div class="two">
          <button class="btn ${canK ? 'primary' : 'ghost'}" data-act="openCrate" data-id="${c.id}" data-pay="key" ${canK ? '' : 'disabled'}>${ic('key', 'c-key')}${c.keys}</button>
          <button class="btn ghost" data-act="openCrate" data-id="${c.id}" data-pay="shard" ${canS ? '' : 'disabled'}>${ic('shard', 'fill c-shard')}${fmt(c.shards)}</button>
        </div>
      </article>`;
    }).join('');

    const codex = AUGMENTS.map((a) => `<div class="codex kind-${a.kind}"><b class="code">${a.code}</b><div><h5>${a.name}</h5><p class="muted">${a.desc(1)}</p></div></div>`).join('');

    return `<section>
      <div class="page-head"><h2>Crates</h2><p class="muted">Open with keys for the best return. Buying with shards costs more than the average drop, so it works as a shard sink and a gamble. Crates never pay keys. Keys come from rank-ups, daily rewards, missions, story missions and rare chest drops.</p></div>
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
  { h: 'Level up during a run', p: 'Your ship starts without a gun. Kills and orbs fill the XP bar. When it fills, the game pauses and you pick weapons or systems for that run only.', hint: 'The first pick is guaranteed to include a weapon.' },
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
    <div class="row"><span>Graphics</span><button class="btn sm ${s.gfx3d !== false ? 'primary' : 'ghost'}" data-act="toggle3d">${s.gfx3d !== false ? '3D' : '2D (classic)'}</button></div>
    <div class="row"><span>Camera</span><button class="btn sm ghost" data-act="toggleCam">${s.cam === 'top' ? 'Overhead' : 'Cinematic'}</button></div>
    <div class="row"><span>Graphics quality</span><button class="btn sm ghost" data-act="toggleQuality">${s.quality === 'high' ? 'High' : 'Low (faster)'}</button></div>
    <div class="row"><span>Back up / move your save</span><span><button class="btn sm ghost" data-act="saveExport">Get code</button> <button class="btn sm ghost" data-act="saveImportOpen">Load code</button></span></div>
    <p class="muted" style="font-size:12px;margin:8px 2px 0">Camera: drag the mouse to turn, scroll to zoom, C to reset. Asteroids block ships and bullets. Outposts hold big crates behind sleeping guards.</p>
    <div class="row"><span>Intro tutorial</span><button class="btn sm ghost" data-act="replayTutorial">Replay</button></div>
    <div class="row danger"><span>Erase all progress</span><button class="btn sm danger" data-act="resetPrompt">Erase</button></div>
  </div>`);
}

function confirmModal(title, body, confirmAct, confirmLabel) {
  openModal(`<div class="confirm"><h2>${title}</h2><p>${body}</p>
    <div class="modal-actions"><button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn primary" data-act="${confirmAct}">${confirmLabel}</button></div></div>`);
}

/* --- action dispatcher --------------------------------------------------- */
/* checksum so a casually edited save code is rejected (not tamper-proof) */
function saveSum(str) { let h = 2166136261; const s2 = 'ovn7' + str; for (let i = 0; i < s2.length; i++) { h ^= s2.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
const ACT = {
  backdrop: (d, t) => { if (!t.dataset.sticky) closeModal(); },
  closeModal: () => { closeModal(); sfx.click(); },
  tab: (d) => { UI.tab = d.tab; if (d.tab === 'guide') profile.guideSeen = true; if (d.tab === 'deploy') UI.tipIdx++; sfx.click(); $('#pageWrap').scrollTop = 0; refreshAll(); $('#pageWrap').scrollTop = 0; },
  launch: () => startRun({ coop: !!profile.coop && !isTouch }),
  toggleCoop: () => { if (isTouch) { toast('Needs a keyboard', 'Same-device play uses two sets of keys.'); return; } profile.coop = !profile.coop; save(); sfx.click(); refreshAll(); },
  toggleMut: (d) => { const m = profile.mutators || (profile.mutators = []); const i = m.indexOf(d.id); if (i >= 0) m.splice(i, 1); else m.push(d.id); save(); sfx.click(); refreshAll(); },
  hostRoom: () => { sfx.click(); netHost(); },
  joinPrompt: () => { sfx.click(); netJoinPrompt(); },
  joinGo: () => { const i = document.getElementById('joinCode'); netJoin(i ? i.value : ''); },
  leaveRoom: () => { sfx.click(); netLeave(); },
  startRoom: () => netStartRoom(),
  backToRoom: () => netBackToRoom(false),
  copyCode: () => { try { navigator.clipboard.writeText(NET.code); toast('Code copied', NET.code); } catch (e) { toast('Room code', NET.code); } },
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
  toggle3d: () => { profile.settings.gfx3d = profile.settings.gfx3d === false; save(); showSettings(); sfx.click(); },
  toggleCam: () => { profile.settings.cam = profile.settings.cam === 'top' ? 'cine' : 'top'; save(); showSettings(); sfx.click(); },
  toggleQuality: () => { profile.settings.quality = profile.settings.quality === 'high' ? 'low' : 'high'; save(); showSettings(); },
  saveExport: () => {
    let code = ''; try { save(); const pl = btoa(unescape(encodeURIComponent(JSON.stringify(profile)))); code = pl + '.' + saveSum(pl); } catch (e) { code = ''; }
    openModal(`<div class="settings"><div class="modal-title"><h2>Your save code</h2><button class="icon-btn small" data-act="closeModal" aria-label="Close">${ic('close')}</button></div>
      <p class="muted">Copy this and keep it somewhere safe (a notes app or a message to yourself). Paste it into Load code on any device to get your progress back.</p>
      <textarea id="saveBox" readonly style="width:100%;height:120px;background:#0b0d14;color:#cfd6ea;border:1px solid #2a3042;border-radius:8px;padding:8px;font:11px monospace">${code}</textarea>
      <div class="row"><span></span><button class="btn sm primary" data-act="saveCopy">Copy</button></div></div>`);
  },
  saveCopy: () => { const b = $('#saveBox'); if (!b) return; b.select(); try { navigator.clipboard.writeText(b.value); toast('Save code copied', 'Keep it safe.'); } catch (e) { document.execCommand && document.execCommand('copy'); toast('Select and copy it', ''); } },
  saveImportOpen: () => {
    openModal(`<div class="settings"><div class="modal-title"><h2>Load a save code</h2><button class="icon-btn small" data-act="closeModal" aria-label="Close">${ic('close')}</button></div>
      <p class="muted">Paste a save code. This replaces the progress on this device.</p>
      <textarea id="saveBox" style="width:100%;height:120px;background:#0b0d14;color:#cfd6ea;border:1px solid #2a3042;border-radius:8px;padding:8px;font:11px monospace"></textarea>
      <div class="row"><span></span><button class="btn sm primary" data-act="saveImport">Load</button></div></div>`);
  },
  saveImport: () => {
    const b = $('#saveBox'); if (!b) return;
    try {
      const raw = b.value.trim(), dot = raw.lastIndexOf('.');
      if (dot < 1 || saveSum(raw.slice(0, dot)) !== raw.slice(dot + 1)) throw new Error('sum');
      const obj = JSON.parse(decodeURIComponent(escape(atob(raw.slice(0, dot)))));
      if (!obj || typeof obj !== 'object' || !obj.ownedShips) throw new Error('bad');
      localStorage.setItem(SAVE_KEY, JSON.stringify(obj)); window.removeEventListener('beforeunload', save); location.reload();
    } catch (e) { toast('That code did not work', 'Copy the whole thing and try again.'); }
  },
  replayTutorial: () => { UI.tutStep = 0; showTutorial(); },
  tutNext: () => { sfx.click(); if (UI.tutStep >= TUTORIAL.length - 1) { profile.tutorialDone = true; save(); closeModal(); } else { UI.tutStep++; showTutorial(); } },
  tutSkip: () => { profile.tutorialDone = true; save(); closeModal(); },
  ascendPrompt: () => confirmModal('Ascend?', `You will gain <b>${ascensionGain()} core${ascensionGain() > 1 ? 's' : ''}</b> (shard income x${(1 + 0.25 * (profile.cores + ascensionGain())).toFixed(2)}). Shards, ships and tech reset. Keys, trophies, rank and stats stay.`, 'ascendConfirm', 'Ascend'),
  ascendConfirm: () => doAscend(),
  resetPrompt: () => confirmModal('Erase everything?', 'This deletes your pilot, ships, tech and progress on this device. It cannot be undone.', 'resetConfirm', 'Erase'),
  resetConfirm: () => { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } window.removeEventListener('beforeunload', save); location.reload(); },
  /* in-run */
  pause: () => pauseGame(true), resume: () => pauseGame(false), quit: () => quitRun(), retry: () => startRun({ coop: !!profile.coop && !isTouch }), lobby: () => returnToLobby(),
  openDraft: () => openDraft(), pickAug: (d) => requestPick(d.id), reroll: () => rerollDraft(), 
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

document.addEventListener('change', (e) => {
  if (e.target.dataset && e.target.dataset.act === 'p2Ship') { profile.p2Ship = e.target.value; save(); sfx.click(); }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target && e.target.id === 'joinCode') { e.preventDefault(); netJoin(e.target.value); }
});
document.addEventListener('input', (e) => { if (e.target && e.target.id === 'joinCode') e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });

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

  if (e.guard) {
    c.save(); c.translate(e.x, e.y); c.strokeStyle = '#ff9a2e'; c.lineWidth = 2.2; c.beginPath(); for (let i = 0; i < 6; i++) { const an = (i / 6) * TAU + e.spin * 0.3; c.lineTo(Math.cos(an) * (r + 10), Math.sin(an) * (r + 10)); } c.closePath(); c.stroke(); c.restore();
  }
  if (e.elite) {
    c.save(); c.translate(e.x, e.y); c.strokeStyle = '#ffd95e'; c.lineWidth = 1.6; c.setLineDash([4, 4]);
    c.beginPath(); c.arc(0, 0, r + 6, 0, TAU); c.stroke(); c.restore();
  }
  if (e.maxHp > 1 && type !== 'boss' && !(e.tele > 0)) {
    const w = r * 2, y = e.y + r + 8;
    c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(e.x - w / 2, y, w, 3);
    c.fillStyle = e.guard ? '#ff9a2e' : e.elite ? '#ffd95e' : '#ff6a78'; c.fillRect(e.x - w / 2, y, w * clamp(e.hp / e.maxHp, 0, 1), 3);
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
const GW = 960, GH = 600;          // screen (logical canvas) size
const WW = 16000, WH = 10000;      // world size: an enormous map, ~40s of flying edge to edge
const cv = $('#gameCanvas'), cx = cv.getContext('2d');
const DPR = Math.min(2, window.devicePixelRatio || 1);
cv.width = GW * DPR; cv.height = GH * DPR;
const gameEl = $('#game'), lobbyEl = $('#lobby'), layerEl = $('#gameModal');
const isTouch = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
if (isTouch) document.body.classList.add('touch');

let G = null;
const keys = {};
const ptr = { down: false, x: WW / 2, y: WH / 2 };

const PCOL = ['#f2a43a', '#3fd0c0', '#ff7a8a', '#b98cff'];
/* Key layouts. Solo accepts both clusters plus the pointer. Local co-op splits them. */
const KEYSETS = {
  solo: { l: ['KeyA', 'ArrowLeft'], r: ['KeyD', 'ArrowRight'], u: ['KeyW', 'ArrowUp'], d: ['KeyS', 'ArrowDown'], dash: ['ShiftLeft', 'ShiftRight', 'KeyZ', 'KeyQ'], nova: ['Space', 'KeyE'], fire: ['KeyF'] },
  p1: { l: ['KeyA'], r: ['KeyD'], u: ['KeyW'], d: ['KeyS'], dash: ['ShiftLeft', 'KeyQ'], nova: ['KeyE', 'Space'], fire: ['KeyF'] },
  p2: { l: ['ArrowLeft'], r: ['ArrowRight'], u: ['ArrowUp'], d: ['ArrowDown'], dash: ['Period', 'ShiftRight'], nova: ['Slash', 'Enter'], fire: ['Comma'] }
};
const anyKey = (arr) => { for (let i = 0; i < arr.length; i++) if (keys[arr[i]]) return true; return false; };
const BLOCK_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Slash', 'Period', 'Enter'];

function lerpAngle(a, b, t) { const d = (((b - a + Math.PI) % TAU) + TAU) % TAU - Math.PI; return a + d * t; }
const isAlive = (p) => p.hull > 0 && !p.left;
const localPlayers = () => (G ? G.players.filter((p) => p.local && !p.left) : []);
const myPlayer = () => (G ? G.players[G.me] : null);

/* ---- input ---- */
window.addEventListener('keydown', (e) => {
  const inRun = G && G.active;
  if (inRun && BLOCK_KEYS.includes(e.code) && !(e.target && e.target.tagName === 'INPUT')) e.preventDefault();
  keys[e.code] = true;
  if (!inRun || e.repeat) return;
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (G.draftOpen && G.draftPause) return; else pauseGame(G.net ? !G.menuOpen : !G.paused);
    return;
  }
  if (G.draftOpen && ['Digit1', 'Digit2', 'Digit3'].includes(e.code)) { const c = G.draft[+e.code.slice(-1) - 1]; if (c) requestPick(c.id); return; }
  if (G.draftOpen && G.draftPause) return;
  if (G.paused) return;
  for (const p of localPlayers()) {
    const set = KEYSETS[p.ctrl];
    if (!set) continue;
    if (set.dash.includes(e.code)) triggerDash(p);
    if (set.nova.includes(e.code)) triggerNova(p);
  }
  if (e.code === 'KeyU') openDraft();
}, { passive: false });
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; autoPause(); });

function setPtr(e) { if (S3.on && S3.setPtr && glCv) { S3.setPtr(e); return; } const r = cv.getBoundingClientRect(); ptr.x = ((e.clientX - r.left) / r.width) * GW + (S3.cx2 || 0); ptr.y = ((e.clientY - r.top) / r.height) * GH + (S3.cy2 || 0); }
cv.addEventListener('pointerdown', (e) => { if (e.button === 2 || (S3.on && e.pointerType !== 'touch')) return; try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } ptr.down = true; setPtr(e); });
cv.addEventListener('pointermove', (e) => { if (ptr.down) setPtr(e); });
/* mouse aim for manual fire (hold F): tracks the hovering mouse, not just a pressed one */
const aimC = { x: 0.5, y: 0.5, has: false };
window.addEventListener('pointermove', (ev) => { if (ev.pointerType === 'touch') return; const r = cv.getBoundingClientRect(); aimC.x = (ev.clientX - r.left) / r.width; aimC.y = (ev.clientY - r.top) / r.height; aimC.has = true; });
function aimWorld() { if (!aimC.has) return null; if (S3.on && S3.unproject) { const q = S3.unproject(aimC.x, aimC.y); return { x: q[0], y: q[1] }; } return { x: aimC.x * GW + (S3.cx2 || 0), y: aimC.y * GH + (S3.cy2 || 0) }; }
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

/* ---- sound events are mirrored to online clients ---- */
const rawSfx = {};
for (const k in sfx) {
  rawSfx[k] = sfx[k];
  sfx[k] = (...a) => { if (G && G.net === 'host') netEvent(['s', k, a[0]]); rawSfx[k](...a); };
}
function netEvent(a) { const g = G; if (g && g.net === 'host' && g.evq.length < 70) g.evq.push(a); }

/* ---- players ---- */
function buildMods(ship, tl) {
  const S = ship.start;
  return {
    orbitals: S.orbitals || 0, blaster: S.blaster || 1, spread: !!S.spread, pierce: 0, tesla: S.tesla || 0, cryo: 0,
    magnet: (S.magnet || 0) + tl('magnet') * 28,
    speed: ship.speed * (1 + tl('thrusters') * 0.05),
    dashCd: (ship.dashMult || 1) * Math.pow(0.91, tl('dash')),
    dashBlast: S.dashBlast || 0,
    comboGain: S.comboGain || 1,
    comboDecay: (1 / ship.combo) / (1 + tl('chrono') * 0.1),
    vampiric: S.vampiric || 0, shardRun: 1,
    dmg: 1 + tl('weapons') * 0.12,
    novaGain: 1 + tl('nova') * 0.18,
    overdrive: (S.overdrive || 0) + tl('nova') * 0.7
  };
}
/* The augment definitions were written for a single ship. This adapter lets them act on one pilot. */
function makeCtx(p, g) {
  return {
    get mods() { return p.mods; },
    get hull() { return p.hull; }, set hull(v) { p.hull = v; },
    get maxHull() { return p.maxHull; }, set maxHull(v) { p.maxHull = v; },
    get shield() { return p.shield; }, set shield(v) { p.shield = v; },
    get overdriveT() { return p.overdriveT; }, set overdriveT(v) { p.overdriveT = v; },
    get hardcore() { return g.hardcore; }
  };
}
function makePlayer(r, i, g, o) {
  const ship = shipById(r.ship);
  const tl = r.tl ? (k) => r.tl[k] || 0 : techLvl;
  const S = ship.start;
  const p = {
    id: r.id, name: r.name || `P${i + 1}`, shipId: ship.id, ship, ctrl: r.ctrl || 'solo', local: !!r.local, left: false,
    x: WW / 2 + (i - (o.n - 1) / 2) * 80, y: WH / 2 + 90, vx: 0, vy: 0, r: 11, trail: [], face: -Math.PI / 2,
    maxHull: o.glass || o.hardcore ? 1 : 3 + tl('hull') + ship.hull, hull: 0, shield: false, shieldInterval: 0, shieldRegen: 0,
    invuln: 1.4, dashT: 0, dashCd: 0, dashMax: 2.4, overdriveT: 0, orbitA: i * 1.7, shootT: 0, reviveT: 0,
    runShards: 0, orbs: 0, grazes: 0, revives: 0, tint: null, col: PCOL[i % PCOL.length],
    yield: (r.yb != null ? r.yb : ship.mult * (1 + techLvl('xp') * 0.6) * ascMult() * o.boost) * o.modeShard * o.D.shard * o.mutShard,
    mods: buildMods(ship, tl), tl: r.tl || null, bay: tl('bay')
  };
  p.hull = p.maxHull;
  p.shield = !o.hardcore && !o.glass && (!!S.shield || tl('shield') > 0);
  p.shieldInterval = [0, 75, 60, 45, 30][tl('shield')] || 0;
  p.ctx = makeCtx(p, g);
  return p;
}

/* ---- run setup ---- */
function applyMutators(D, muts) {
  const d = { ...D };
  if (muts.includes('swarm')) { d.spawn *= 1.6; d.orb *= 1.4; }
  if (muts.includes('ironrain')) { d.bullet *= 1.35; d.fire *= 1.3; }
  if (muts.includes('overclock')) d.speed *= 1.3;
  return d;
}

function defaultRoster(cfg) {
  if (cfg.roster) return cfg.roster;
  const own = profile.ownedShips.includes(profile.p2Ship) ? profile.p2Ship : profile.selectedShip;
  if (cfg.coop) return [
    { id: 0, name: 'P1', ship: profile.selectedShip, ctrl: 'p1', local: true },
    { id: 1, name: 'P2', ship: own, ctrl: 'p2', local: true }
  ];
  return [{ id: 0, name: 'P1', ship: profile.selectedShip, ctrl: 'solo', local: true }];
}

function startRun(cfg) {
  closeModal();
  ensureDaily();
  cfg = (cfg && (cfg.coop !== undefined || cfg.roster || cfg.story !== undefined)) ? cfg : {};
  const storyIdx = cfg.story !== undefined ? cfg.story : -1;
  const mode = storyIdx >= 0 ? modeById('endless') : modeById(profile.selectedMode);
  let baseD = diffById(profile.selectedDiff);
  if (storyIdx >= 0) {   // story missions are built harder than a normal Pilot run and climb with each mission
    const v = diffById('veteran'), k = 1 + storyIdx * 0.045;
    baseD = Object.assign({}, v, { id: 'story', shard: 1, score: 1, hp: v.hp * k, speed: v.speed * (1 + storyIdx * 0.012), fire: v.fire * k, bullet: v.bullet * (1 + storyIdx * 0.01), boss: v.boss * k });
  }
  const hardcore = mode.id === 'hardcore';
  const muts = (profile.mutators || []).filter((id) => mutById(id));
  const mutShard = muts.reduce((s, id) => s * mutById(id).shard, 1), mutScore = muts.reduce((s, id) => s * mutById(id).score, 1);
  const D = applyMutators(baseD, muts);
  let boost = 1;
  if (profile.booster.runs > 0) { boost = profile.booster.mult; profile.booster.runs--; }
  const roster = defaultRoster(cfg);
  const n = roster.length;
  const net = cfg.net || null;

  G = {
    mode: mode.id, modeName: mode.name, D, hardcore, muts, cfg,
    net, multi: n > 1, coop: !net && n > 1, evq: [], nid: 1, me: 0, nameTags: n > 1,
    scoreMult: (hardcore ? 3 : 1) * D.score * mutScore, eliteP: muts.includes('hunters') ? 0.24 : 0.08,
    t: 0, active: true, paused: false, draftOpen: false, draftPause: !net, draftT: 0, autoOpen: true,
    score: 0, kills: 0, orbsGot: 0, bossKills: 0, maxCombo: 1, grazes: 0,
    combo: 1, comboT: 0, level: 1, xp: 0, xpNext: 140, pending: 0, wave: 1, bossWaves: 0,
    timeLeft: 90, nextBoss: mode.id === 'bossrush' ? 2.5 : 26,
    freezeT: 0, nova: 20, shake: 0, novaFlash: 0, link: false, scale: 1 + 0.55 * (n - 1),
    spawnT: 0.6, escortT: 3, orbT: 0, powerT: 10, chestT: 20,
    rerolls: n > 1 ? 2 : 1, aug: {}, draft: [], firstDraft: true, autoDraft: false,
    quest: null, hintQ: [], hintT: 0, hintTxt: '', hullKey: '', best: profile.modeBest[mode.id] || profile.bestScore || 0,
    trophiesAtStart: new Set(TROPHIES.filter((t) => t.check(profile)).map((t) => t.id)),
    orbs: [], powerups: [], chests: [], enemies: [], bullets: [], ebullets: [], parts: [], rings: [], pops: [], bolts: [],
    bg: makeNebula(mode.id), players: []
  };
  const glass = muts.includes('glass');
  roster.forEach((r, i) => { G.players.push(makePlayer(r, i, G, { n, glass, hardcore, boost, modeShard: mode.shard, D: baseD, mutShard })); });
  const g = G;
  g.me = Math.max(0, g.players.findIndex((p) => p.local));
  const seen = {};
  for (const p of g.players) { if (seen[p.shipId]) p.tint = PCOL[g.players.indexOf(p) % PCOL.length]; seen[p.shipId] = 1; }
  // ship starts also count as augment levels so drafts continue from there
  const A = g.aug;
  for (const p of g.players) {
    const S = p.ship.start;
    if (S.orbitals) A.orbitals = Math.max(A.orbitals || 0, S.orbitals);
    if (S.blaster) A.blaster = Math.max(A.blaster || 0, S.blaster);
    if (S.tesla) A.tesla = Math.max(A.tesla || 0, S.tesla);
    if (S.spread) A.spread = 1;
    if (S.dashBlast) A.dashblast = Math.max(A.dashblast || 0, S.dashBlast);
    if (S.vampiric) A.vampiric = Math.max(A.vampiric || 0, S.vampiric);
    for (let i = 0; i < p.bay; i++) applyAugTo(p, pick(['orbitals', 'blaster', 'tesla']));
  }

  for (let i = 0; i < 7 + (n - 1) * 3; i++) spawnOrb(false);
  if (mode.id !== 'bossrush') for (let i = 0; i < 3 + (n - 1) * 2; i++) spawnEnemy('drone', undefined, undefined, { tele: 0.8 + i * 0.3, noElite: true });
  assignBounty();
  if (storyIdx >= 0) initStory(g, storyIdx);

  enterGameView();
  if (g.story) { /* story runs get their guidance from ORI */ } else if (g.coop) hint('coop', 'P1: WASD, Q dash, E nova.   P2: arrows, . dash, / nova.   Stay close to link up, touch a downed ship to revive it.', true);
  else if (net) hint('coop', 'Co-op online. Stay close to link up and touch a downed teammate to revive them.', true);
  else hint('move', isTouch ? 'Hold a finger on the screen to fly toward it. Collect gold orbs.' : 'Move with WASD or the arrow keys, or hold the mouse to fly toward it. Collect gold orbs.');
  if (!g.story) hint('autofire', isTouch ? 'Your ship shoots by itself at the closest enemy. Just fly near them.' : 'Your ship shoots by itself at the closest enemy. Hold F to aim and fire at your mouse.');
  syncHud(true);
  sfx.dash();
  if (net === 'host') netStartRun();
}

function enterGameView() {
  lobbyEl.classList.add('hidden'); $('#bgCanvas').classList.add('hidden');
  gameEl.classList.remove('hidden');
  hideLayer();
  $$('.hud button, .hud').forEach((b) => b.blur && b.blur());
  document.activeElement && document.activeElement.blur && document.activeElement.blur();
  cv.focus();
  if (G) G.hullKey = '';
  applyHudMode();
}

function returnToLobby() {
  const wasNet = G && G.net;
  if (G) G.active = false;
  if (wasNet) netLeave();
  gameEl.classList.add('hidden'); lobbyEl.classList.remove('hidden'); $('#bgCanvas').classList.remove('hidden');
  hideLayer(); closeModal(); storyHudClear();
  UI.tab = 'deploy'; UI.tipIdx++;
  refreshAll(); $('#pageWrap').scrollTop = 0;
}
function quitRun() {
  if (G && G.active) {
    if (G.net === 'client') { returnToLobby(); return; }
    endRun('SORTIE ABORTED', true);
  } else returnToLobby();
}

function showLayer(html, cls = '') { layerEl.className = 'layer ' + cls; layerEl.innerHTML = html; }
function hideLayer() { layerEl.className = 'layer hidden'; layerEl.innerHTML = ''; }

/* ---- hints (shown once each, unless forced) ---- */
function hint(id, text, force = false) {
  if (!G) return;
  if (!force) { if (profile.hints[id]) return; profile.hints[id] = true; saveSoon(); }
  G.hintQ.push(text);
}

/* ---- pause ---- */
function autoPause() { if (G && G.active && !G.net && !G.paused && !G.draftOpen && !gameEl.classList.contains('hidden')) pauseGame(true); }
function pauseGame(on) {
  if (!G || !G.active) return;
  if (G.net) { netMenu(on); return; }
  if (G.draftOpen) return;
  G.paused = on;
  if (on) {
    showLayer(`<div class="modal-card pause">
      <div class="eyebrow">Paused</div><h2>Systems on standby</h2>
      <table class="keys compact">
        ${G.coop ? `
        <tr><td>Pilot 1</td><td><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move, <kbd>Q</kbd> dash, <kbd>E</kbd> nova</td></tr>
        <tr><td>Pilot 2</td><td><kbd>&uarr;</kbd><kbd>&larr;</kbd><kbd>&darr;</kbd><kbd>&rarr;</kbd> move, <kbd>.</kbd> dash, <kbd>/</kbd> nova</td></tr>
        <tr><td>Team</td><td>Stay close to link up. Touch a downed ship to revive it.</td></tr>` : `
        <tr><td>Move</td><td><kbd>WASD</kbd> / arrows / hold pointer</td></tr>
        <tr><td>Phase Dash</td><td><kbd>Shift</kbd> or <kbd>Z</kbd></td></tr>
        <tr><td>Pulse Nova</td><td><kbd>Space</kbd> or <kbd>E</kbd></td></tr>`}
        <tr><td>Augments</td><td>${G.multi ? 'Pick with <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> or click' : '<kbd>U</kbd>, then <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd>'}</td></tr>
      </table>
      <div class="modal-actions"><button class="btn ghost" data-act="quit">Abort sortie</button><button class="btn primary" data-act="resume">Resume</button></div>
    </div>`);
  } else hideLayer();
}
function netMenu(on) {
  if (!on) { hideLayer(); G.menuOpen = false; return; }
  G.menuOpen = true;
  showLayer(`<div class="modal-card pause">
    <div class="eyebrow">Online co-op</div><h2>The sortie keeps running</h2>
    <p class="muted">Other pilots are still playing, so the game does not pause.</p>
    <div class="modal-actions"><button class="btn ghost" data-act="quit">${G.net === 'host' ? 'End run for everyone' : 'Leave run'}</button><button class="btn primary" data-act="resume">Back to the fight</button></div>
  </div>`);
}

/* ---- augments / drafts ---- */
function applyAugTo(p, id) {
  const a = AUGMENTS.find((x) => x.id === id);
  if (!a) return;
  const lvl = (G.aug[id] || 0) + 1;
  G.aug[id] = lvl;
  a.apply(p.ctx, lvl);
}
function applyAug(id) {
  const a = AUGMENTS.find((x) => x.id === id);
  if (!a) return;
  const lvl = (G.aug[id] || 0) + 1;
  G.aug[id] = lvl;
  for (const p of G.players) if (!p.left) a.apply(p.ctx, lvl);
}

function rollDraft() {
  const g = G;
  const crew = g.players.filter((p) => !p.left);
  let pool = AUGMENTS.filter((a) => (g.aug[a.id] || 0) < a.max && (!a.req || crew.some((p) => a.req(p.ctx))) && !(g.hardcore && a.hardcoreOff));
  const topped = crew.every((p) => p.hull >= p.maxHull && p.shield);
  const weight = (a) => {
    if (a.kind === 'consumable') return a.id === 'repair' && topped ? 0.15 : 0.5;
    if (a.id === 'spread' || a.id === 'pierce') return 1.8;
    if (a.kind === 'weapon') return 1.4;
    return 1;
  };
  const picks = [];
  if (g.firstDraft) {
    const w = pool.filter((a) => a.kind === 'weapon' && !a.req && !crew.every((p) => p.mods.blaster > 0 || p.mods.orbitals > 0 || p.mods.tesla > 0));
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
  const slim = !g.draftPause;
  showLayer(`<div class="modal-card draft ${slim ? 'slim' : ''}">
    <div class="eyebrow">Level ${g.level}${g.pending > 1 ? ` &middot; ${g.pending} picks waiting` : ''}${slim ? ` &middot; <span id="draftTimer">${Math.ceil(g.draftT)}</span>s` : ''}</div>
    <h2>${g.multi ? 'Squad augment' : 'Install an augment'}</h2>
    <p class="muted">${g.multi ? 'Applies to every pilot. First pick wins.' : 'Lasts for this run only.'} ${g.firstDraft && !g.multi ? 'Your ship has no weapon yet, so a weapon is a strong first pick.' : 'Weapons are red, systems teal, utilities amber.'}</p>
    <div class="draft-grid">${cards}</div>
    <div class="modal-actions">
      <button class="btn ghost" data-act="reroll" ${g.rerolls > 0 ? '' : 'disabled'}>Reroll (${g.rerolls})</button>
    </div>
  </div>`, slim ? 'slim' : '');
}
function openDraft() {
  const g = G;
  if (!g || !g.active || g.pending <= 0 || g.draftOpen || g.net === 'client') return;
  g.draft = rollDraft();
  if (!g.draft.length) { g.pending = 0; return; }
  g.draftOpen = true; g.draftT = 14;
  if (g.draftPause) g.paused = true;
  sfx.level(); renderDraft();
  if (g.net === 'host') netSendDraft();
}
function closeDraft() { if (!G) return; G.draftOpen = false; if (G.draftPause) G.paused = false; hideLayer(); if (G.net === 'host') netSend('draftEnd', {}); }
function rerollDraft() {
  if (!G) return;
  if (G.net === 'client') { netSendCtl('reroll', {}); return; }
  if (G.rerolls <= 0 || !G.draftOpen) return;
  G.rerolls--; G.draft = rollDraft(); G.draftT = 14; sfx.click(); renderDraft();
  if (G.net === 'host') netSendDraft();
}
function requestPick(id) {
  if (!G || !G.draftOpen) return;
  if (G.net === 'client') { netSendCtl('pick', { id }); return; }
  pickAugment(id);
}
function pickAugment(id) {
  const g = G;
  if (!g || !g.draftOpen || g.net === 'client') return;
  const a = AUGMENTS.find((x) => x.id === id);
  if (!a || !g.draft.some((d) => d.id === id)) return;
  applyAug(id);
  g.pending = Math.max(0, g.pending - 1); g.firstDraft = false;
  profile.hints.level = true; saveSoon();
  const lp = myPlayer();
  pop(lp.x, lp.y - 24, a.name.toUpperCase(), '#3fd0c0');
  sfx.ok();
  for (const p of g.players) if (isAlive(p)) p.invuln = Math.max(p.invuln, 0.8);
  if (g.pending > 0) {
    g.draft = rollDraft(); g.draftT = 14;
    if (g.draft.length) { renderDraft(); if (g.net === 'host') netSendDraft(); } else { g.pending = 0; closeDraft(); }
  } else closeDraft();
  syncHud(true);
}

function grantXp(base, x, y) {
  const g = G;
  const mult = 1 + techLvl('xp') * 0.6;
  g.xp += Math.round(base * mult);
  while (g.xp >= g.xpNext) {
    g.xp -= g.xpNext; g.level++;
    g.xpNext = Math.round(140 * Math.pow(1.27, g.level - 1));
    g.pending++;
    const lp = myPlayer();
    pop(x === undefined ? lp.x : x, (y === undefined ? lp.y : y) - 28, 'LEVEL UP', '#f2a43a');
    sfx.level();
    hint('level', g.multi ? 'Level up. An augment draft opens for the whole squad.' : isTouch ? 'Level up. Tap the Augment button to choose an upgrade.' : 'Level up. Press U or click the Augment button to choose an upgrade.');
    if (!profile.hints.level && g.level === 2) g.autoDraft = true;
  }
}

/* ---- effects helpers ---- */
const lowFx = () => profile.settings.quality === 'low';
function burst(x, y, color, n = 10, speed = 160, size = 2.4) {
  if (G.net === 'host' && n >= 5) netEvent(['b', Math.round(x), Math.round(y), color, n, speed, size]);
  if (lowFx()) n = Math.ceil(n * 0.5);
  if (G.parts.length > 700) return;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, s = (0.25 + Math.random() * 0.85) * speed;
    G.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.3 + Math.random() * 0.4, max: 0.7, size: size * (0.6 + Math.random() * 0.9), color });
  }
}
function ringFx(x, y, maxR, color, w = 3, a = 0.9, speed = 8) {
  if (G.net === 'host') netEvent(['r', Math.round(x), Math.round(y), maxR, color, w, a, speed]);
  G.rings.push({ x, y, r: 8, max: maxR, color, w, a, speed });
}
function pop(x, y, text, color = '#f2a43a', size = 13) {
  if (G.net === 'host') netEvent(['p', Math.round(x), Math.round(y), text, color, size]);
  G.pops.push({ x, y, text, color, life: 1, size });
}

/* ---- spawning ---- */
function nearestAlive(x, y) {
  let best = null, bd = 1e12;
  const ps = G.players;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    if (!isAlive(p)) continue;
    const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
/* Anywhere on the map, but never right on top of a pilot. Half of spawns are rolled around a random pilot
   so the fight stays lively; the rest land anywhere in the whole world. */
function anywherePos(minD = 380, nearBias = 0.55) {
  const g = G, alive = g.players.filter(isAlive);
  for (let tries = 0; tries < 14; tries++) {
    let x, y;
    if (alive.length && Math.random() < nearBias) { const p = alive[randInt(0, alive.length - 1)], a = Math.random() * TAU, d = rand(minD + 40, 1250); x = p.x + Math.cos(a) * d; y = p.y + Math.sin(a) * d; }
    else { x = rand(40, WW - 40); y = rand(40, WH - 40); }
    x = clamp(x, 30, WW - 30); y = clamp(y, 30, WH - 30);
    if (!inRock(x, y, 90) && alive.every((p) => Math.hypot(x - p.x, y - p.y) > minD)) return { x, y };
  }
  return { x: rand(40, WW - 40), y: rand(40, WH - 40) };
}
const edgePos = () => anywherePos();

/* ---- asteroid fields: solid obstacles, generated from a fixed seed so every pilot sees the identical map ---- */
const ROCKS = [], ROCK_CELL = 500, ROCK_GRID = new Map();
(function genRocks() {
  let s = 20241214;
  const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const add = (x, y, r) => {
    if (x < 140 || y < 140 || x > WW - 140 || y > WH - 140 || Math.hypot(x - WW / 2, y - WH / 2) < 950) return;
    ROCKS.push({ x, y, r, rx: rnd() * 6, ry: rnd() * 6, rz: rnd() * 6, sx: 0.85 + rnd() * 0.3, sy: 0.38 + rnd() * 0.2, sz: 0.85 + rnd() * 0.3, c: rnd() });
  };
  for (let f = 0; f < 34; f++) {           // dense fields
    const cx = 500 + rnd() * (WW - 1000), cy = 500 + rnd() * (WH - 1000), n = 18 + Math.floor(rnd() * 26), spread = 500 + rnd() * 700;
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = Math.pow(rnd(), 0.75) * spread; add(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 42 + rnd() * rnd() * 120); }
  }
  for (let i = 0; i < 220; i++) add(200 + rnd() * (WW - 400), 200 + rnd() * (WH - 400), 38 + rnd() * rnd() * 100);   // loners
  ROCKS.forEach((k, i) => {
    for (let gx = Math.floor((k.x - k.r) / ROCK_CELL); gx <= Math.floor((k.x + k.r) / ROCK_CELL); gx++) for (let gy = Math.floor((k.y - k.r) / ROCK_CELL); gy <= Math.floor((k.y + k.r) / ROCK_CELL); gy++) {
      const key = gx * 1000 + gy; let a = ROCK_GRID.get(key); if (!a) { a = []; ROCK_GRID.set(key, a); } a.push(k);
    }
  });
})();
function inRock(x, y, pad = 0) {
  const a = ROCK_GRID.get(Math.floor(x / ROCK_CELL) * 1000 + Math.floor(y / ROCK_CELL));
  if (!a) return null;
  for (let i = 0; i < a.length; i++) { const k = a[i], m = k.r * 0.94 + pad; if ((x - k.x) * (x - k.x) + (y - k.y) * (y - k.y) < m * m) return k; }
  return null;
}
/* slide an object (ship / enemy) out of any rock it overlaps and bounce its velocity off the surface */
function pushOutRocks(o, r) {
  let hit = false;
  const gx0 = Math.floor((o.x - r) / ROCK_CELL), gx1 = Math.floor((o.x + r) / ROCK_CELL), gy0 = Math.floor((o.y - r) / ROCK_CELL), gy1 = Math.floor((o.y + r) / ROCK_CELL);
  for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) {
    const a = ROCK_GRID.get(gx * 1000 + gy); if (!a) continue;
    for (let i = 0; i < a.length; i++) {
      const k = a[i], dx = o.x - k.x, dy = o.y - k.y, m = k.r * 0.94 + r, d2 = dx * dx + dy * dy;
      if (d2 >= m * m) continue;
      const d = Math.sqrt(d2) || 0.001, nx = dx / d, ny = dy / d;
      o.x = k.x + nx * m; o.y = k.y + ny * m; hit = true;
      if (o.vx !== undefined) { const vn = o.vx * nx + o.vy * ny; if (vn < 0) { o.vx -= vn * nx * 1.35; o.vy -= vn * ny * 1.35; } }
    }
  }
  return hit;
}


function spawnOrb(shard) {
  const m = 44;
  const sp = anywherePos(60, 0.7); G.orbs.push({ id: G.nid++, x: clamp(sp.x, m, WW - m), y: clamp(sp.y, m, WH - m), r: shard ? 8 : 6.5, shard, mag: false, pulse: Math.random() * TAU, life: shard ? 13 : 15 });
}
function spawnShardAt(x, y) {
  G.orbs.push({ id: G.nid++, x, y, r: 8, shard: true, mag: false, pulse: Math.random() * TAU, life: 13, vx: rand(-60, 60), vy: rand(-60, 60) });
}
function spawnPowerup() {
  const g = G;
  const pool = [['overdrive', 3], ['freeze', 2], ['vortex', 2], ['cell', 2]];
  if (!g.hardcore) { pool.push(['shield', 2]); if (g.players.some((p) => isAlive(p) && p.hull < p.maxHull)) pool.push(['repair', 1.3]); }
  const total = pool.reduce((s, p) => s + p[1], 0);
  let r = Math.random() * total, type = pool[0][0];
  for (const [t, w] of pool) { r -= w; if (r <= 0) { type = t; break; } }
  g.powerups.push({ id: g.nid++, x: 0, y: 0, r: 12, type, pulse: 0, life: 18 }); { const u = g.powerups[g.powerups.length - 1], sp = anywherePos(80, 0.5); u.x = sp.x; u.y = sp.y; }
}
/* Outpost: a rich cache far from the squad, ringed by sleeping guards that wake when you get close */
function spawnOutpost() {
  const g = G, alive = g.players.filter(isAlive);
  let sp = null;
  for (let i = 0; i < 14 && alive.length && !sp; i++) {
    const p = alive[randInt(0, alive.length - 1)], a = Math.random() * TAU, d = rand(1800, 3600), x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
    if (x > 400 && y > 400 && x < WW - 400 && y < WH - 400 && !inRock(x, y, 320)) sp = { x, y };
  }
  if (!sp) sp = anywherePos(1500, 0);
  g.chests.push({ id: g.nid++, x: sp.x, y: sp.y, r: 17, pulse: 0, life: 140, out: true });
  const n = 7 + Math.min(5, Math.floor(g.wave / 2)), pool = ['gunner', 'tank', 'drone', 'dasher', 'gunner'];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rand(-0.15, 0.15), d = rand(200, 300);
    const e = spawnEnemy(pool[i % pool.length], clamp(sp.x + Math.cos(a) * d, 40, WW - 40), clamp(sp.y + Math.sin(a) * d, 40, WH - 40), { tele: 0.01, noElite: i > 1 });
    e.guard = { x: sp.x, y: sp.y };
  }
  ringFx(sp.x, sp.y, 420, '#f2a43a', 4, 0.9, 6); pop(sp.x, sp.y - 70, 'OUTPOST', '#f2a43a', 16);
  for (const p of alive) pop(p.x, p.y - 70, 'OUTPOST DETECTED (see gold !)', '#ffd95e', 14);
}
function spawnChest() { const sp = anywherePos(100, 0.6); G.chests.push({ id: G.nid++, x: sp.x, y: sp.y, r: 15, pulse: 0, life: 55 }); }

function spawnEnemy(type, x, y, opts = {}) {
  const g = G, def = ENEMY[type], D = g.D;
  if (x === undefined) { const p = edgePos(); x = p.x; y = p.y; }
  const hp = Math.max(1, Math.ceil(def.hp * (1 + (g.wave - 1) * 0.2) * D.hp - 0.01));
  const elite = !opts.noElite && g.t * D.ramp > 70 && Math.random() < g.eliteP && type !== 'mine' && type !== 'splitlet';
  const tele = opts.tele === undefined ? 0.5 : opts.tele;
  const e = {
    id: g.nid++, type, x, y, vx: 0, vy: 0, r: def.r * (elite ? 1.2 : 1),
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
  const hp = Math.round((46 + g.wave * 16 + bw * 14) * g.D.boss * Math.pow(1.17, bw - 1) * (1 + 0.6 * (g.players.length - 1)));
  const alv = g.players.filter(isAlive), bc = alv.length ? { x: alv.reduce((s, q) => s + q.x, 0) / alv.length, y: alv.reduce((s, q) => s + q.y, 0) / alv.length } : { x: WW / 2, y: WH / 2 };
  for (let b = 0; b < count; b++) {
    const ang = (b / count) * TAU + rand(0, 1);
    const x = clamp(bc.x + Math.cos(ang) * 620, 60, WW - 60), y = clamp(bc.y + Math.sin(ang) * 420, 60, WH - 60);
    const e = spawnEnemy('boss', x, y, { tele: 1.1, noElite: true });
    Object.assign(e, { hp, maxHp: hp, r: Math.min(38, 27 + bw), tier: bw, speed: Math.min(105, 62 + g.wave * 2 + bw * 2) * g.D.speed, phase: 1, bt1: rand(1.8, 3), bt2: rand(3, 5), bt3: rand(5, 8), sp: 0.2, spA: Math.random() * TAU, tele0: 1.1 });
  }
  pop(bc.x, bc.y - 90, count > 1 ? `BOSS WAVE ${bw}: ${count} JUGGERNAUTS` : `JUGGERNAUT INCOMING (${hp} HP)`, '#ff5d73', 15);
  ringFx(bc.x, bc.y, 600, '#ff3b4d', 4, 0.5, 4);
  g.shake = 8; sfx.boss();
  hint('boss', 'Juggernaut incoming. Kill it for a chest and shards. Its attacks get nastier under half health.');
}

function assignBounty() {
  const g = G;
  if (g.story) return;
  const pool = [
    { type: 'orbs', label: (t) => `Collect ${t} pulse orbs`, target: Math.round((14 + g.wave * 3) * (1 + 0.5 * (g.players.length - 1))) },
    { type: 'kills', label: (t) => `Destroy ${t} enemies`, target: Math.round((8 + g.wave * 3) * (1 + 0.5 * (g.players.length - 1))) },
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
    const lp = myPlayer();
    pop(lp.x, lp.y - 26, 'BOUNTY COMPLETE', '#f2a43a');
    sfx.ok(); spawnChest(); grantXp(60); assignBounty();
  }
}

const shardMultFor = (p) => p.yield * (1 + (G.wave - 1) * 0.4) * p.mods.shardRun;
function earnFor(p, amt) {
  p.runShards += amt;
  if (p.local && G.net !== 'client') earn(amt);
}

/* ---- combat ---- */
function hurtPlayer(p) {
  const g = G;
  p = p || myPlayer();
  if (!g || !g.active || !p || p.invuln > 0 || !isAlive(p)) return false;
  if (p.shield) {
    p.shield = false; p.invuln = 1.0; g.shake = 9;
    if (p.shieldInterval) p.shieldRegen = p.shieldInterval;
    ringFx(p.x, p.y, 70, '#3ddc97', 3); pop(p.x, p.y - 16, 'SHIELD BROKE', '#3ddc97'); sfx.power();
    return true;
  }
  p.hull--; p.invuln = 1.25; g.shake = 15;
  g.combo = Math.max(1, Math.floor(g.combo * (g.multi ? 0.55 : 0.35))); g.comboT = g.combo > 1 ? 1.4 : 0;
  burst(p.x, p.y, '#ff5d73', 22, 240); ringFx(p.x, p.y, 80, '#ff5d73', 3);
  pop(p.x, p.y - 16, p.hull > 0 ? 'HULL HIT' : 'DOWN', '#ff5d73'); sfx.hit();
  if (p.hull <= 0) {
    p.hull = 0; p.reviveT = 0;
    burst(p.x, p.y, p.ship.color, 36, 300, 3);
    if (!g.players.some(isAlive)) endRun(g.hardcore ? 'ONE MISTAKE' : g.multi ? 'SQUAD LOST' : 'HULL BREACHED');
    else hint('revive', 'A pilot is down. Fly a living ship onto the wreck for two seconds to revive it.', true);
  }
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
  const linkMult = g.link ? 1.25 : 1;
  const pts = Math.round(((boss ? 1200 + (e.tier || 1) * 400 : def.score) * (e.elite ? 2 : 1)) * g.combo * g.scoreMult * linkMult);
  g.score += pts; g.kills++; profile.stats.kills++;
  trackMission('kills', 1);
  if (boss) { g.bossKills++; profile.stats.bossKills++; trackMission('bosses', 1); }

  for (const p of g.players) {
    if (!isAlive(p) || !p.mods.vampiric || g.hardcore) continue;
    const every = [0, 35, 28, 22][p.mods.vampiric] || 35;
    if (g.kills % every === 0) { if (p.hull < p.maxHull) p.hull++; else p.shield = true; pop(p.x, p.y - 30, 'NANITE REPAIR', '#3ddc97'); }
  }

  burst(e.x, e.y, boss ? '#ffb347' : base(e), boss ? 48 : 14, boss ? 300 : 190, boss ? 3.4 : 2.4);
  ringFx(e.x, e.y, boss ? 120 : 36, boss ? '#ffb347' : base(e), 2, 0.6, 10);
  pop(e.x, e.y - 8, `+${fmt(pts)}`, '#8fe3b0', boss ? 15 : 12);
  sfx.kill(boss);
  if (boss) { g.shake = Math.max(g.shake, 12); }
  grantXp(boss ? 100 : e.type === 'tank' ? 22 : 12, e.x, e.y);
  const novaTech = Math.max(...g.players.filter(isAlive).map((p) => p.mods.novaGain), 1);
  g.nova = Math.min(100, g.nova + (boss ? 35 : 5) * novaTech);
  stepBounty('kills', 1);

  if (e.type === 'splitter') {
    for (let i = 0; i < 2; i++) { const s = spawnEnemy('splitlet', e.x + (i ? 14 : -14), e.y, { tele: 0.15, noElite: true }); s.vx = (i ? 1 : -1) * 140; }
  }
  if (boss) {
    spawnChest();
    const drops = 6 + Math.min(6, e.tier || 1) + (g.players.length - 1) * 3;
    for (let s = 0; s < drops; s++) spawnShardAt(e.x + rand(-30, 30), e.y + rand(-30, 30));
    if (g.mode === 'bossrush' && !g.enemies.some((x) => x !== e && !x.dead && x.type === 'boss')) g.nextBoss = 3;
    for (const p of g.players) if (p.hull <= 0 && !p.left) revivePlayer(p, 'BOSS DOWN: REVIVED');
  } else if (e.elite) { const n = g.muts.includes('hunters') ? 6 : 3; for (let s = 0; s < n; s++) spawnShardAt(e.x + rand(-14, 14), e.y + rand(-14, 14)); }
  else if (Math.random() < (e.type === 'tank' ? 0.7 : 0.17)) spawnShardAt(e.x, e.y);
}
const base = (e) => (ENEMY[e.type] || ENEMY.drone).color;

function revivePlayer(p, text) {
  p.hull = 1; p.invuln = 2.2; p.reviveT = 0; p.revives++;
  ringFx(p.x, p.y, 110, '#3ddc97', 4, 1, 7); burst(p.x, p.y, '#3ddc97', 26, 220, 3);
  pop(p.x, p.y - 22, text || 'REVIVED', '#3ddc97', 14); sfx.revive();
}

function fireEnemy(x, y, ang, speed, r = 4.5) {
  const g = G;
  g.ebullets.push({ x, y, vx: Math.cos(ang) * speed * g.D.bullet, vy: Math.sin(ang) * speed * g.D.bullet, r, life: 7 });
  hint('bullets', 'Enemies shoot back. Weave between bullets, or dash through them while invulnerable.');
}
function aimShots(e, n, spread, speed) {
  const t = nearestAlive(e.x, e.y);
  if (!t) return;
  const a = Math.atan2(t.y - e.y, t.x - e.x);
  for (let i = 0; i < n; i++) fireEnemy(e.x, e.y, a + (i - (n - 1) / 2) * spread, speed);
}
function ringShots(e, n, speed, off = Math.random() * TAU) { for (let i = 0; i < n; i++) fireEnemy(e.x, e.y, off + (i / n) * TAU, speed); }

function explodeMine(e) {
  const g = G;
  if (e.dead) return;
  e.dead = true;
  burst(e.x, e.y, '#ffb347', 26, 260, 3); ringFx(e.x, e.y, 90, '#ff5d3b', 4, 1, 12);
  g.shake = Math.max(g.shake, 9); sfx.hit();
  for (const p of g.players) if (isAlive(p) && Math.hypot(p.x - e.x, p.y - e.y) < 88 + p.r * 0.5) hurtPlayer(p);
}

/* dash and nova: requests from remote pilots are executed by the host */
function readAxes(p) {
  const set = KEYSETS[p.ctrl] || KEYSETS.solo;
  let ax = 0, ay = 0;
  if (anyKey(set.l)) ax -= 1;
  if (anyKey(set.r)) ax += 1;
  if (anyKey(set.u)) ay -= 1;
  if (anyKey(set.d)) ay += 1;
  if (ax && ay) { ax *= Math.SQRT1_2; ay *= Math.SQRT1_2; }
  if ((ax || ay) && S3.on && S3.yaw) { const sn = Math.sin(S3.yaw), cs = Math.cos(S3.yaw); const wx = ax * cs + ay * sn, wy = -ax * sn + ay * cs; ax = wx; ay = wy; }
  if (ax || ay) { /* keys win */ }
  else if (!ax && !ay && p.ctrl === 'solo' && ptr.down) {
    const dx = ptr.x - p.x, dy = ptr.y - p.y, d = Math.hypot(dx, dy);
    if (d > 10) { const k = Math.min(1, d / 70); ax = (dx / d) * k; ay = (dy / d) * k; }
  }
  return [ax, ay];
}

function triggerDash(p) {
  const g = G;
  p = p || myPlayer();
  if (!g || !g.active || g.paused || !p || !isAlive(p) || p.dashCd > 0) return;
  let [dx, dy] = readAxes(p);
  if (!dx && !dy && p.ctrl === 'solo' && ptr.down) { const d = Math.hypot(ptr.x - p.x, ptr.y - p.y) || 1; dx = (ptr.x - p.x) / d; dy = (ptr.y - p.y) / d; }
  else if (!dx && !dy) { const s = Math.hypot(p.vx, p.vy); if (s > 10) { dx = p.vx / s; dy = p.vy / s; } else dy = -1; }
  else { const l = Math.hypot(dx, dy); dx /= l; dy /= l; }
  doDash(p, dx, dy, false);
  if (g.net === 'client') netDashSent();
}
function doDash(p, dx, dy, remote) {
  const g = G;
  p.dashMax = 2.4 * p.mods.dashCd; p.dashCd = p.dashMax;
  p.dashT = 0.2; p.invuln = Math.max(p.invuln, 0.36);
  if (!remote) { p.vx = dx * 900; p.vy = dy * 900; }
  const lv = p.mods.dashBlast, R = lv ? 80 + lv * 35 : 48;
  if (g.net !== 'client') {
    ringFx(p.x, p.y, R, lv ? '#3fd0c0' : '#7dd3fc', 3, 0.85);
    burst(p.x, p.y, '#7dd3fc', 14, 220);
    g.shake = Math.max(g.shake, 4);
    if (lv) for (const e of g.enemies) if (!e.dead && Math.hypot(e.x - p.x, e.y - p.y) < R + e.r) damageEnemy(e, (4 + lv * 3) * p.mods.dmg, '#3fd0c0');
  } else {
    ringFx(p.x, p.y, R, lv ? '#3fd0c0' : '#7dd3fc', 3, 0.85); burst(p.x, p.y, '#7dd3fc', 14, 220);
  }
  if (!remote) sfx.dash();
}

function triggerNova(p) {
  const g = G;
  p = p || myPlayer();
  if (!g || !g.active || g.paused || !p || !isAlive(p) || g.nova < 100) return;
  if (g.net === 'client') { netNovaSent(); return; }
  doNova(p);
}
function doNova(p) {
  const g = G;
  g.nova = 0; g.shake = 18; g.novaFlash = 0.35;
  for (const q of g.players) if (isAlive(q)) q.invuln = Math.max(q.invuln, 0.9);
  ringFx(p.x, p.y, 560, '#a77bff', 5, 1, 7); ringFx(p.x, p.y, 380, '#e0c8ff', 2, 0.8, 9);
  burst(p.x, p.y, '#c9a8ff', 44, 360, 3);
  pop(p.x, p.y - 18, 'PULSE NOVA', '#d8b4fe', 16); sfx.nova();
  for (const e of g.enemies) {
    if (e.dead) continue;
    if (e.type === 'boss') damageEnemy(e, 12 * p.mods.dmg + e.maxHp * 0.07, '#c9a8ff');
    else damageEnemy(e, 16 * p.mods.dmg, '#c9a8ff');
  }
  g.ebullets.length = 0;
  for (const o of g.orbs) o.mag = true;
}

/* ---- shared ship physics (also used by online clients to predict their own ship) ---- */
function stepShip(p, ax, ay, dt) {
  const M = p.mods;
  if (p.dashT <= 0) {
    const accel = (p.overdriveT > 0 ? 2400 : 2000) * M.speed;
    const damp = Math.pow(0.0016, dt);
    p.vx = (p.vx + ax * accel * dt) * damp; p.vy = (p.vy + ay * accel * dt) * damp;
    const maxS = (p.overdriveT > 0 ? 450 : 380) * M.speed, s = Math.hypot(p.vx, p.vy);
    if (s > maxS) { p.vx = (p.vx / s) * maxS; p.vy = (p.vy / s) * maxS; }
  }
  p.x = clamp(p.x + p.vx * dt, 18, WW - 18); p.y = clamp(p.y + p.vy * dt, 18, WH - 18);
  if (p.dashT <= 0) pushOutRocks(p, p.r);   // phase dash slips through rocks
  if (Math.hypot(p.vx, p.vy) > 25) p.face = lerpAngle(p.face, Math.atan2(p.vy, p.vx), 1 - Math.pow(0.0005, dt));
  p.trail.push({ x: p.x, y: p.y, a: p.dashT > 0 ? 1 : 0.6 });
  if (p.trail.length > 16) p.trail.shift();
  for (const t of p.trail) t.a *= 0.9;
}
function tickShipTimers(p, dt) {
  p.invuln = Math.max(0, p.invuln - dt); p.overdriveT = Math.max(0, p.overdriveT - dt);
  p.dashT = Math.max(0, p.dashT - dt); p.dashCd = Math.max(0, p.dashCd - dt);
}

/* ---- main simulation (solo, local co-op and the online host) ---- */
function update(dt) {
  const g = G;
  if (!g || !g.active || g.paused) return;
  if (g.net === 'client') { clientTick(dt); return; }
  const D = g.D, ps = g.players;
  const crew = ps.filter(isAlive);
  const nOn = ps.filter((p) => !p.left).length;

  g.t += dt; g.wave = g.story ? g.story.m.wave + Math.floor(g.t / 45) : 1 + Math.floor(g.t / 18);
  profile.stats.playSec += dt;
  if (g.pending > 0 && !g.draftOpen && (g.autoDraft || g.autoOpen)) { g.autoDraft = false; openDraft(); if (g.draftOpen && g.draftPause) return; }
  if (g.draftOpen && !g.draftPause) {
    g.draftT -= dt;
    if (g.draftT <= 0 && g.net === 'host') { const c = g.draft[randInt(0, g.draft.length - 1)]; if (c) pickAugment(c.id); else closeDraft(); }
    else { const el = document.getElementById('draftTimer'); if (el) { const v = String(Math.max(0, Math.ceil(g.draftT))); if (el.textContent !== v) el.textContent = v; } }
  }

  for (const p of ps) tickShipTimers(p, dt);
  g.freezeT = Math.max(0, g.freezeT - dt);
  g.shake = Math.max(0, g.shake - dt * 40); g.novaFlash = Math.max(0, g.novaFlash - dt);
  g.orbT -= dt;

  if (g.mode === 'blitz') {
    g.timeLeft -= dt;
    if (g.timeLeft <= 0) { g.timeLeft = 0; endRun("TIME'S UP"); return; }
  }

  /* squad link: close ships boost score and slow combo decay */
  g.link = false;
  if (crew.length > 1) {
    for (let i = 0; i < crew.length && !g.link; i++) for (let j = i + 1; j < crew.length; j++) if (Math.hypot(crew[i].x - crew[j].x, crew[i].y - crew[j].y) < 190) { g.link = true; break; }
  }
  if (g.combo > 1) {
    const dec = crew.length ? Math.min(...crew.map((p) => p.mods.comboDecay)) : 1;
    g.comboT -= dt * dec * (g.link ? 0.7 : 1);
    if (g.comboT <= 0) { g.combo = 1; g.comboT = 0; }
  }
  for (const p of crew) {
    if (!p.shield && p.shieldInterval && !g.hardcore) { p.shieldRegen -= dt; if (p.shieldRegen <= 0) { p.shield = true; p.shieldRegen = 0; pop(p.x, p.y - 20, 'SHIELD ONLINE', '#3ddc97'); } }
  }
  if (g.nova >= 100 && !g.novaHinted) { g.novaHinted = true; hint('nova', isTouch ? 'Pulse Nova is charged. Tap the Nova button.' : g.coop ? 'Pulse Nova is charged. P1: E, P2: / (either pilot can fire it).' : 'Pulse Nova is charged. Press Space or E to clear the screen.'); }
  if (g.t > 11 && !g.dashUsedHint) { g.dashUsedHint = true; hint('dash', isTouch ? 'Tap Dash to slip through bullets while invulnerable.' : 'Shift or Z: Phase Dash. You are invulnerable during it, so use it to cut through bullets.'); }
  if (g.t > 20 && !g.bountyHint) { g.bountyHint = true; hint('bounty', 'Finish the bounty at the top of the screen to spawn a chest full of shards.'); }
  if (g.t > 32 && !g.grazeHint) { g.grazeHint = true; hint('graze', 'Skim past enemy bullets without getting hit to graze them. Grazes charge your Nova and build combo.'); }

  /* ships */
  for (const p of ps) {
    if (p.left) continue;
    if (!isAlive(p)) {
      /* wreck: teammates revive it by touching it */
      if (crew.length) {
        const near = crew.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < q.r + 28);
        p.reviveT = near ? p.reviveT + dt : Math.max(0, p.reviveT - dt * 1.5);
        if (p.reviveT >= 2) revivePlayer(p);
      }
      continue;
    }
    if (p.ctrl === 'net') {
      p.trail.push({ x: p.x, y: p.y, a: p.dashT > 0 ? 1 : 0.6 }); if (p.trail.length > 16) p.trail.shift(); for (const t of p.trail) t.a *= 0.9;
    } else {
      const [ax, ay] = readAxes(p);
      stepShip(p, ax, ay, dt);
    }
  }

  /* same-device co-op: one shared screen, so the pilots can't drift too far apart */
  if (g.coop && crew.length === 2) {
    const a = crew[0], b = crew[1], dx = b.x - a.x, dy = b.y - a.y, dd = Math.hypot(dx, dy), MAXD = 820;
    if (dd > MAXD) { const k = (dd - MAXD) / dd * 0.5; a.x += dx * k; a.y += dy * k; b.x -= dx * k; b.y -= dy * k; }
  }

  /* weapons per ship */
  const lpl = localPlayers();
  for (const p of crew) {
    const M = p.mods;
    if (M.orbitals > 0) {
      p.orbitA += dt * 4.2;
      const odmg = (2.5 + M.orbitals * 0.4) * M.dmg;
      for (let o = 0; o < M.orbitals; o++) {
        const a = p.orbitA + (o / M.orbitals) * TAU, ox = p.x + Math.cos(a) * 48, oy = p.y + Math.sin(a) * 48;
        for (const e of g.enemies) {
          if (e.dead || e.tele > 0 || e.orbT > 0) continue;
          if (Math.hypot(e.x - ox, e.y - oy) < e.r + 9) { e.orbT = 0.22; damageEnemy(e, odmg, '#7dd3fc'); }
        }
        for (let i = g.ebullets.length - 1; i >= 0; i--) { const b = g.ebullets[i]; if (Math.hypot(b.x - ox, b.y - oy) < b.r + 10) { g.ebullets.splice(i, 1); burst(b.x, b.y, '#7dd3fc', 3, 80, 1.6); } }
      }
    }
    if (M.blaster > 0) {
      p.shootT -= dt;
      if (p.shootT <= 0) {
        const kset = KEYSETS[p.ctrl], held = !!(kset && kset.fire && lpl.includes(p) && anyKey(kset.fire)), aim = held ? aimWorld() : null;
        let best = null, bd = 1e9;
        for (const e of g.enemies) { if (e.dead || e.tele > 0) continue; const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < bd) { bd = d; best = e; } }
        if (aim || (best && bd < (held ? 900 : 560))) {
          p.shootT = Math.max(0.13, 0.62 - M.blaster * 0.075);
          const ba = aim ? Math.atan2(aim.y - p.y, aim.x - p.x) : Math.atan2(best.y - p.y, best.x - p.x);
          g.lastShotT = g.t; if (held) g.lastManualT = g.t;
          const angs = M.spread ? [ba - 0.2, ba, ba + 0.2] : [ba];
          const dmg = (1 + M.blaster * 0.55) * M.dmg;
          for (const a of angs) g.bullets.push({ x: p.x, y: p.y, vx: Math.cos(a) * 640, vy: Math.sin(a) * 640, life: 1.2, dmg, pierce: M.pierce, hit: [] });
          if (g.t - (g.lastShootSfx || 0) > 0.12) { g.lastShootSfx = g.t; sfx.shoot(); }
        } else p.shootT = 0.1;
      }
    }
  }
  for (let i = g.bullets.length - 1; i >= 0; i--) {
    const b = g.bullets[i];
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    let remove = b.life <= 0 || b.x < -20 || b.x > WW + 20 || b.y < -20 || b.y > WH + 20;
    if (!remove && inRock(b.x, b.y)) { remove = true; burst(b.x, b.y, '#9aa3bd', 3, 90, 1.6); }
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
  const orbTarget = Math.round((g.mode === 'blitz' ? 9 : 5) * D.orb * (1 + 0.5 * (nOn - 1)));
  if (g.orbs.filter((o) => !o.shard).length < orbTarget && g.orbT <= 0) { spawnOrb(false); g.orbT = 0.4; }
  for (let i = g.orbs.length - 1; i >= 0; i--) {
    const o = g.orbs[i];
    o.pulse += dt * 6; o.life -= dt;
    if (o.vx) { o.x = clamp(o.x + o.vx * dt, 20, WW - 20); o.y = clamp(o.y + o.vy * dt, 20, WH - 20); o.vx *= 0.94; o.vy *= 0.94; }
    if (o.life <= 0) { g.orbs.splice(i, 1); continue; }
    let taker = null, td = 1e9;
    for (const p of crew) {
      const dist = Math.hypot(p.x - o.x, p.y - o.y);
      const magR = (p.overdriveT > 0 ? 240 : 46) + p.mods.magnet;
      if (dist < magR || o.mag) {
        if (dist < td) { td = dist; taker = p; }
      }
    }
    if (taker && td > 1) {
      const pull = (taker.overdriveT > 0 || o.mag) ? 560 : 260 + taker.mods.magnet * 0.6;
      o.x += ((taker.x - o.x) / td) * pull * dt; o.y += ((taker.y - o.y) / td) * pull * dt;
    }
    for (const p of crew) {
      if (Math.hypot(p.x - o.x, p.y - o.y) < p.r + o.r + 5) { g.orbs.splice(i, 1); collectOrb(o, p); break; }
    }
  }

  /* powerups + chests */
  g.powerT -= dt;
  if (g.powerT <= 0) { if (g.powerups.length < 2) spawnPowerup(); g.powerT = rand(11, 17) / (1 + 0.3 * (nOn - 1)); }
  for (let i = g.powerups.length - 1; i >= 0; i--) {
    const u = g.powerups[i];
    u.pulse += dt * 5; u.life -= dt;
    if (u.life <= 0) { g.powerups.splice(i, 1); continue; }
    const t = crew.find((p) => Math.hypot(p.x - u.x, p.y - u.y) < p.r + u.r + 4);
    if (t) { g.powerups.splice(i, 1); applyPowerup(u, t); }
  }
  if (g.t < 18 && g.wave <= 1 && g.mode !== 'bossrush' && !g.story) {   // so the very first seconds always have something to shoot
    g.earlyT = (g.earlyT === undefined ? 2.2 : g.earlyT) - dt;
    if (g.earlyT <= 0) {
      g.earlyT = 2.2;
      const al = g.players.filter(isAlive);
      if (al.length && !al.some((p) => g.enemies.some((e) => !e.dead && Math.hypot(e.x - p.x, e.y - p.y) < 560)) ) {
        const p = al[randInt(0, al.length - 1)];
        for (let i = 0; i < 2; i++) {
          const a = Math.random() * TAU, d = rand(380, 500), x = clamp(p.x + Math.cos(a) * d, 60, WW - 60), y = clamp(p.y + Math.sin(a) * d, 60, WH - 60);
          if (!inRock(x, y, 40)) spawnEnemy('drone', x, y, { tele: 0.5, noElite: true });
        }
      }
    }
  }
  g.outT = (g.outT === undefined ? 24 : g.outT) - dt;
  if (g.outT <= 0) { g.outT = rand(50, 72); if (!g.chests.some((c) => c.out) && g.enemies.length < 50) spawnOutpost(); }
  g.chestT -= dt;
  if (g.chestT <= 0) { if (g.chests.length < 2 + (nOn > 2 ? 1 : 0)) spawnChest(); g.chestT = rand(12, 18); }
  for (let i = g.chests.length - 1; i >= 0; i--) {
    const c = g.chests[i];
    c.pulse += dt * 4; c.life -= dt;
    if (c.life <= 0) { g.chests.splice(i, 1); continue; }
    const t = crew.find((p) => Math.hypot(p.x - c.x, p.y - c.y) < p.r + c.r + 6);
    if (t) {
      g.chests.splice(i, 1);
      /* every pilot gets a cut of a chest, the opener gets the biggest */
      const roll = (260 + rand(0, 200) + g.wave * 90) * (c.out ? 4 : 1);
      for (const p of crew) {
        const share = p === t ? 1 : 0.5;
        const reward = Math.round(roll * shardMultFor(p) * share);
        earnFor(p, reward);
        if (p === t) { pop(c.x, c.y - 14, `CHEST +${fmt(reward)}`, '#f2a43a', 14); if (p.local && Math.random() < 0.08) { profile.keys++; pop(c.x, c.y - 30, '+1 KEY', '#f5d68a'); } }
      }
      grantXp(c.out ? 160 : 55, c.x, c.y); g.nova = Math.min(100, g.nova + (c.out ? 60 : 30));
      burst(c.x, c.y, '#f2a43a', 26, 240, 3); ringFx(c.x, c.y, 60, '#f2a43a', 3); sfx.buy();
    }
  }

  /* spawning */
  g.nextBoss -= dt;
  if (g.story) storyUpdate(dt);
  else if (g.nextBoss <= 0) {
    if (g.mode !== 'bossrush' || !g.enemies.some((e) => !e.dead && e.type === 'boss')) { spawnBossWave(); g.nextBoss = g.mode === 'bossrush' ? 12 : 26; }
    else g.nextBoss = 1;
  }
  if (g.story) { /* handled by storyUpdate */ } else if (g.mode !== 'bossrush') {
    g.spawnT -= dt;
    const interval = Math.max(0.2, (1.0 - g.t * 0.011) / (D.spawn * g.scale));
    const cap = Math.min(46 + (nOn - 1) * 12, Math.round((6 + g.t * 0.26) * D.spawn * g.scale));
    if (g.spawnT <= 0 && g.enemies.length < cap) { spawnEnemy(pickType()); g.spawnT = interval * rand(0.8, 1.2); }
  } else {
    g.escortT -= dt;
    if (g.escortT <= 0 && g.enemies.length < 12 + (nOn - 1) * 4) { spawnEnemy(Math.random() < 0.6 ? 'drone' : 'dasher'); g.escortT = 2.6 / (D.spawn * g.scale); }
  }

  updateEnemies(dt);
  g.enemies = g.enemies.filter((e) => !e.dead);

  /* enemy bullets */
  const bts = g.freezeT > 0 ? 0.25 : 1;
  for (let i = g.ebullets.length - 1; i >= 0; i--) {
    const b = g.ebullets[i];
    b.x += b.vx * dt * bts; b.y += b.vy * dt * bts; b.life -= dt;
    if (b.life <= 0 || b.x < -40 || b.x > WW + 40 || b.y < -40 || b.y > WH + 40) { g.ebullets.splice(i, 1); continue; }
    if (inRock(b.x, b.y)) { burst(b.x, b.y, '#9aa3bd', 3, 80, 1.5); g.ebullets.splice(i, 1); continue; }
    let consumed = false;
    for (const p of crew) {
      if (!isAlive(p)) continue;
      const d = Math.hypot(b.x - p.x, b.y - p.y);
      if (d < p.r * 0.75 + b.r) {
        if (p.invuln <= 0 && p.overdriveT <= 0) { g.ebullets.splice(i, 1); consumed = true; hurtPlayer(p); if (!g.active) return; break; }
        else if (p.overdriveT > 0) { g.ebullets.splice(i, 1); consumed = true; break; }
      } else if (!b.gz && d < p.r + b.r + 15 && p.invuln <= 0 && p.dashT <= 0) {
        b.gz = true; graze(p, b);
      }
    }
    if (consumed) continue;
  }

  /* lightning visuals */
  for (let i = g.bolts.length - 1; i >= 0; i--) { g.bolts[i].life -= dt; if (g.bolts[i].life <= 0) g.bolts.splice(i, 1); }
  syncHud();
  if (g.net === 'host') netTickHost(dt);
}

/* near-miss reward: skim a bullet to charge Nova and build combo */
function graze(p, b) {
  const g = G;
  g.grazes++; p.grazes++;
  g.nova = Math.min(100, g.nova + 1.6);
  g.score += Math.round(8 * g.combo * g.scoreMult);
  if (g.net !== 'client') { /* tiny spark only, no network event */ for (let i = 0; i < 3; i++) g.parts.push({ x: b.x, y: b.y, vx: rand(-60, 60), vy: rand(-60, 60), life: 0.25, max: 0.4, size: 1.8, color: '#ffffff' }); }
  if (g.grazes % 6 === 0) {
    g.combo++; g.maxCombo = Math.max(g.maxCombo, g.combo); g.comboT = Math.max(g.comboT, 1.8);
    pop(p.x, p.y - 22, 'NEAR MISS', '#ffffff', 12); sfx.graze();
  }
}

function collectOrb(o, p) {
  const g = G, M = p.mods;
  if (o.shard) {
    const gained = Math.max(1, Math.round((28 + rand(0, 24)) * shardMultFor(p)));
    earnFor(p, gained);
    burst(o.x, o.y, '#b98cff', 8, 140, 2); pop(o.x, o.y - 8, `+${fmt(gained)}`, '#c9a8ff'); sfx.shard();
    return;
  }
  const prev = g.combo;
  g.combo += M.comboGain; g.maxCombo = Math.max(g.maxCombo, g.combo); g.comboT = 2.4;
  g.orbsGot++; p.orbs++; profile.stats.orbs++; trackMission('orbs', 1); trackMission('combo', g.combo, true);
  const pts = Math.round(50 * g.combo * g.scoreMult * (g.link ? 1.25 : 1));
  g.score += pts;
  grantXp(8, o.x, o.y);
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
    for (const e of targets) { g.bolts.push({ x1: fx, y1: fy, x2: e.x, y2: e.y, life: 0.14 }); netEvent(['bo', Math.round(fx), Math.round(fy), Math.round(e.x), Math.round(e.y)]); fx = e.x; fy = e.y; damageEnemy(e, (2 + M.tesla) * M.dmg, '#7dd3fc'); }
  }
}

function applyPowerup(u, p) {
  const g = G, M = p.mods;
  const info = PICKUPS.find((x) => x.id === u.type);
  ringFx(u.x, u.y, 70, info.color, 3); burst(u.x, u.y, info.color, 14, 170); sfx.power();
  pop(u.x, u.y - 14, info.name.toUpperCase(), info.color);
  if (u.type === 'overdrive') p.overdriveT = 5 + M.overdrive;
  else if (u.type === 'freeze') g.freezeT = 4;
  else if (u.type === 'shield') { for (const q of g.players) if (isAlive(q)) q.shield = true; }
  else if (u.type === 'vortex') for (const o of g.orbs) o.mag = true;
  else if (u.type === 'repair') {
    const downed = g.players.find((q) => q.hull <= 0 && !q.left);
    if (downed) revivePlayer(downed, 'REPAIRED');
    else if (p.hull < p.maxHull) p.hull++; else p.shield = true;
  }
  else if (u.type === 'cell') g.nova = Math.min(100, g.nova + 45);
}

function steer(e, tx, ty, speed, d, k = 4) {
  e.vx += (tx * speed - e.vx) * Math.min(1, k * d);
  e.vy += (ty * speed - e.vy) * Math.min(1, k * d);
}

function updateEnemies(dt) {
  const g = G, D = g.D;
  const globalTs = g.freezeT > 0 ? 0.2 : 1;
  const crew = g.players.filter(isAlive);
  for (const e of g.enemies) {
    if (e.dead) continue;
    e.flash = Math.max(0, e.flash - dt); e.orbT = Math.max(0, e.orbT - dt);
    if (e.tele > 0) { e.tele -= dt; continue; }
    if (e.guard) {   // outpost guards sleep until a pilot gets close
      const gp = nearestAlive(e.guard.x, e.guard.y);
      if (!gp || Math.hypot(gp.x - e.guard.x, gp.y - e.guard.y) > 1000) { e.vx = 0; e.vy = 0; continue; }
      e.guard = null; e.tele = 0.35; e.tele0 = 0.35;
      if (g.t - (g.guardPopT || -99) > 8) { g.guardPopT = g.t; pop(e.x, e.y - e.r - 24, 'GUARDS AWAKE!', '#ff9a2e', 15); g.shake = Math.max(g.shake || 0, 5); }
    }
    const tp = nearestAlive(e.x, e.y);
    if (!tp) continue;
    const dx = tp.x - e.x, dy = tp.y - e.y, dist = Math.hypot(dx, dy) || 1, nx = dx / dist, ny = dy / dist;
    let ts = globalTs;
    for (const q of crew) {
      if (q.mods.cryo > 0 && Math.hypot(q.x - e.x, q.y - e.y) < 90 + q.mods.cryo * 30) { ts *= 0.62 - q.mods.cryo * 0.08; break; }
    }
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
        if (e.bt3 <= 0) { e.bt3 = 7.5; if (g.enemies.length < 34 + (g.players.length - 1) * 8) for (let i = 0; i < 2; i++) spawnEnemy('dasher', e.x, e.y, { tele: 0.3, noElite: true }); }
        if (e.phase === 2) { e.sp -= d; if (e.sp <= 0) { e.sp = 0.14 / Math.sqrt(D.fire); e.spA += 0.55; fireEnemy(e.x, e.y, e.spA, 185, 4); fireEnemy(e.x, e.y, e.spA + Math.PI, 185, 4); } }
        break;
      }
      default: break;
    }

    if (e.type !== 'boss' && !(e.tele > 0)) {
      e.relT = (e.relT || rand(0, 1.5)) - d;
      if (e.relT <= 0) {
        e.relT = 1.5;
        const np = nearestAlive(e.x, e.y);
        if (np && Math.hypot(np.x - e.x, np.y - e.y) > 1900) { const q = anywherePos(520, 0.9); e.x = q.x; e.y = q.y; e.tele = 0.5; e.tele0 = 0.5; e.st = e.type === 'dasher' ? 'seek' : e.st; }
      }
    }
    e.x += e.vx * d; e.y += e.vy * d;
    if (e.type !== 'dasher' || e.st !== 'dash') { e.x = clamp(e.x, 8, WW - 8); e.y = clamp(e.y, 8, WH - 8); }
    else if (e.x < -60 || e.x > WW + 60 || e.y < -60 || e.y > WH + 60) { e.st = 'seek'; e.stT = 1; e.x = clamp(e.x, 8, WW - 8); e.y = clamp(e.y, 8, WH - 8); }
    if (!(e.type === 'dasher' && e.st === 'dash')) {   // steer around asteroids instead of grinding on them
      const spd = Math.hypot(e.vx, e.vy);
      if (spd > 20) {
        const lk = inRock(e.x + e.vx * 0.55, e.y + e.vy * 0.55, e.r + 45);
        if (lk) { const rx = e.x - lk.x, ry = e.y - lk.y; let tx = -ry, ty = rx; if (tx * e.vx + ty * e.vy < 0) { tx = -tx; ty = -ty; } const tl = Math.hypot(tx, ty) || 1; e.vx += (tx / tl) * spd * 5 * d; e.vy += (ty / tl) * spd * 5 * d; }
      }
    }
    pushOutRocks(e, e.r * 0.9);
    if (e.type === 'dasher') e.face = Math.hypot(e.vx, e.vy) > 25 ? Math.atan2(e.vy, e.vx) : Math.atan2(dy, dx);
    if (e.type === 'gunner') e.face = Math.atan2(dy, dx);

    for (const p of crew) {
      if (e.dead) break;
      if (!isAlive(p) || Math.hypot(p.x - e.x, p.y - e.y) >= p.r + e.r - 2) continue;
      if (e.type === 'mine') { explodeMine(e); break; }
      if (p.overdriveT > 0) { damageEnemy(e, e.type === 'boss' ? 8 : 99, '#c084fc'); if (e.type === 'boss') p.invuln = Math.max(p.invuln, 0.4); }
      else if (p.invuln <= 0) {
        hurtPlayer(p);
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
  if (!g.active) g.shake = Math.max(0, g.shake - dt * 40);
}

/* ---- run end + debrief ---- */
function endRun(title, silent = false) {
  const g = G;
  if (!g || !g.active) return;
  g.active = false; g.paused = false; g.draftOpen = false;
  hideLayer();
  const lp = myPlayer();
  g.shake = 20; burst(lp.x, lp.y, lp.ship.color, 40, 320, 3); ringFx(lp.x, lp.y, 200, lp.ship.color, 4, 1, 6);
  sfx.hit();
  if (g.net === 'host') netSendEnd(title);
  settleRun(g, title, silent);
}

/* pays out and shows the debrief. Shared by solo, local co-op, host and online clients. */
function settleRun(g, title, silent) {
  const mine = g.players.filter((p) => p.local);
  const N = g.players.length;
  let runShards = 0, bonusTotal = 0;
  for (const p of mine) {
    const bonus = Math.round(g.score * 0.02 * p.yield / N);
    earn(bonus); p.runShards += bonus; p.bonus = bonus;
    runShards += p.runShards; bonusTotal += bonus;
  }
  g.runShards = runShards; g.bonusTotal = bonusTotal;
  const newBest = g.score > profile.bestScore;
  if (newBest) profile.bestScore = g.score;
  if (g.score > (profile.modeBest[g.mode] || 0)) profile.modeBest[g.mode] = g.score;
  profile.stats.runs++;
  profile.stats.maxCombo = Math.max(profile.stats.maxCombo, g.maxCombo);
  profile.stats.bestWave = Math.max(profile.stats.bestWave, g.wave);
  profile.avgRun = Math.max(Math.round(profile.avgRun * 0.85), Math.round(profile.avgRun * 0.6 + (runShards / Math.max(1, mine.length)) * 0.4));
  if (g.net === 'client') {
    /* the host simulated everything, so credit the shared totals here */
    profile.stats.kills += g.kills; profile.stats.orbs += g.orbsGot; profile.stats.bossKills += g.bossKills;
    trackMission('kills', g.kills); trackMission('orbs', g.orbsGot); trackMission('bosses', g.bossKills); trackMission('combo', g.maxCombo, true);
  }
  trackMission('score', g.score, true); trackMission('wave', g.wave, true);
  const xpGain = Math.max(30, Math.round(g.score / 70) + g.kills * 4 + g.wave * 12);
  addPilotXp(xpGain);
  const newTrophies = TROPHIES.filter((t) => t.check(profile) && !g.trophiesAtStart.has(t.id));
  save();

  if (silent) { returnToLobby(); return; }
  const afford = SHIPS.filter((s) => !profile.ownedShips.includes(s.id) && profile.shards >= s.cost).sort((a, b) => b.cost - a.cost)[0];
  const squad = g.multi ? `<div class="squad-recap">${g.players.map((p) => `<div class="recap-row"><i style="background:${p.col}"></i><b>${esc(p.name)}</b><span class="muted">${esc(p.ship.name)}</span><span>${fmt(p.orbs)} orbs</span><span>${fmt(p.grazes)} grazes</span><span>${p.revives} revive${p.revives === 1 ? '' : 's'}</span></div>`).join('')}</div>` : '';
  const toRoom = g.story ? `<button class="btn primary" data-act="storyRetry">Retry mission</button>` : g.net ? `<button class="btn primary" data-act="backToRoom">Back to room</button>` : `<button class="btn primary" data-act="retry">Fly again</button>`;
  setTimeout(() => {
    if (!G || G !== g || g.active) return;
    showLayer(`<div class="modal-card debrief">
      <div class="eyebrow">${g.modeName} &middot; ${g.D.name}${g.net ? ' &middot; Online co-op' : g.coop ? ' &middot; Local co-op' : ''}</div>
      <h2>${title}</h2>
      ${newBest ? '<div class="pill gold">New personal best</div>' : ''}
      ${g.muts.length ? `<div class="chips tight">${g.muts.map((id) => `<span class="pill hot">${mutById(id).name}</span>`).join('')}</div>` : ''}
      <div class="tiles four">
        <div class="tile"><span class="muted">Score</span><b>${fmtFull(g.score)}</b></div>
        <div class="tile"><span class="muted">Best combo</span><b>x${g.maxCombo}</b></div>
        <div class="tile"><span class="muted">Wave</span><b>${g.wave}</b></div>
        <div class="tile"><span class="muted">Enemies</span><b>${g.kills}</b></div>
      </div>
      ${squad}
      <div class="payout">
        <div><span class="muted">Collected in run</span><b>${shardTag(runShards - bonusTotal)}</b></div>
        <div><span class="muted">Score bonus</span><b>${shardTag(bonusTotal)}</b></div>
        <div><span class="muted">Near misses</span><b>${fmt(g.grazes)}</b></div>
        <div><span class="muted">Pilot XP</span><b>+${fmt(xpGain)}</b></div>
        <div class="total"><span>Total shards</span><b>${shardTag(runShards)}</b></div>
      </div>
      ${newTrophies.length ? `<div class="notice">Trophy unlocked: ${newTrophies.map((t) => t.name).join(', ')}. Claim it in Career.</div>` : ''}
      ${afford ? `<div class="notice">You can now afford <b>${afford.name}</b> in the Hangar.</div>` : ''}
      <div class="modal-actions"><button class="btn ghost" data-act="lobby">${g.net ? 'Leave room' : 'Back to lobby'}</button>${toRoom}</div>
    </div>`);
  }, silent ? 0 : 900);
}

/* ---------------------------------------------------------------- 8b. online co-op
   Host-authoritative. The host runs the whole simulation. Guests steer their own ship locally
   (so controls never wait on the network), send its position, and render snapshots from the host.
   Two data channels per guest: "ctl" (reliable, for joins and drafts) and "fast" (unreliable, for
   the live stream), so one dropped packet never stalls the picture. */
const NET_VER = 1;
const NET_ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ETYPES = ['drone', 'dasher', 'gunner', 'tank', 'splitter', 'splitlet', 'mine', 'boss'];
const STATES = ['', 'seek', 'wind', 'dash'];
const PTYPES = ['overdrive', 'freeze', 'shield', 'vortex', 'repair', 'cell'];
const NET = {
  peer: null, role: null, code: '', status: 'idle', conns: new Map(), roster: [], myId: 0,
  ctl: null, fast: null, running: false, roomOpen: false, seqOut: 0, snapT: 0, stT: 0, stSeq: 0,
  dc: 0, nc: 0, rtt: 0, welcomed: false, joinTimer: 0, joinCfg: null
};
const netAvailable = () => typeof window.Peer === 'function';

function netPeerOpts() {
  const q = new URLSearchParams(location.search);
  const o = { debug: 0, config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }] } };
  if (q.get('peerhost')) { o.host = q.get('peerhost'); o.port = +(q.get('peerport') || 9000); o.path = q.get('peerpath') || '/'; o.secure = q.get('peersecure') === '1'; }
  return o;
}
const netCode = () => Array.from({ length: 5 }, () => NET_ALPHA[randInt(0, NET_ALPHA.length - 1)]).join('');
const safeSend = (conn, msg) => { try { if (conn && conn.open) conn.send(msg); } catch (e) { /* connection closing */ } };
const congested = (conn) => { try { return !!(conn && conn.dataChannel && conn.dataChannel.bufferedAmount > 120000); } catch (e) { return false; } };

function netYield() {
  const ship = shipById(profile.selectedShip);
  const boost = profile.booster.runs > 0 ? profile.booster.mult : 1;
  return ship.mult * (1 + techLvl('xp') * 0.6) * ascMult() * boost;
}
const netTech = () => { const t = {}; for (const k of ['xp', 'hull', 'magnet', 'thrusters', 'dash', 'chrono', 'weapons', 'nova', 'shield', 'bay']) t[k] = techLvl(k); return t; };
const publicRoster = () => NET.roster.map((r) => ({ id: r.id, name: r.name, ship: r.ship, host: !!r.host }));

/* ------------------------------------------------------------------ rooms (UI) */
function netFail(msg) {
  NET.status = 'error';
  clearTimeout(NET.joinTimer);
  NET.roomOpen = false;
  openModal(`<div class="eyebrow">Online co-op</div><h2>Could not connect</h2><p>${esc(msg)}</p>
    <div class="modal-actions"><button class="btn primary" data-act="closeModal">Close</button></div>`);
  netLeave(true);
}

function netHost() {
  if (!netAvailable()) { netFail('The online library did not load, so rooms are unavailable. Check your connection and reload the page.'); return; }
  netLeave(true);
  NET.role = 'host'; NET.status = 'opening';
  openModal('<div class="eyebrow">Online co-op</div><h2>Opening a room</h2><p class="muted">Reserving a code...</p>', '', true);
  const attempt = (n) => {
    const code = netCode();
    let peer;
    try { peer = new window.Peer('ovn-' + code, netPeerOpts()); } catch (e) { netFail('Could not start networking in this browser.'); return; }
    NET.peer = peer;
    peer.on('open', () => {
      NET.code = code; NET.status = 'open'; NET.running = false;
      NET.roster = [{ id: 0, name: 'Pilot 1', ship: profile.selectedShip, host: true }];
      NET.roomOpen = true; renderRoom();
    });
    peer.on('error', (err) => {
      if (err && err.type === 'unavailable-id' && n < 6) { try { peer.destroy(); } catch (e) { /* ignore */ } attempt(n + 1); return; }
      if (NET.status === 'opening') netFail('Could not reach the matchmaking server (' + (err && err.type ? err.type : 'error') + '). Try again in a moment.');
    });
    peer.on('connection', netOnHostConn);
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) { /* ignore */ } });
  };
  attempt(0);
}

function netOnHostConn(conn) {
  let c = NET.conns.get(conn.peer);
  if (!c) { c = { peer: conn.peer, ctl: null, fast: null, pid: -1, seqIn: 0, dc: 0, nc: 0, ack: 0, last: performance.now() }; NET.conns.set(conn.peer, c); }
  if (conn.label === 'fast') {
    c.fast = conn;
    conn.on('data', (m) => netHostFast(c, m));
    conn.on('close', () => { if (c.fast === conn) c.fast = null; });
  } else {
    c.ctl = conn;
    conn.on('data', (m) => netHostCtl(c, m));
    conn.on('close', () => netHostLeft(c));
    conn.on('error', () => netHostLeft(c));
  }
}

function netHostCtl(c, m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'hello') {
    if (c.pid >= 0) return;
    if (m.v !== NET_VER) { safeSend(c.ctl, { t: 'reject', why: 'Your game version does not match the host. Reload both pages.' }); return; }
    if (NET.running || (G && G.active && G.net === 'host')) { safeSend(c.ctl, { t: 'reject', why: 'That run already started. Ask the host to open the room again.' }); return; }
    const used = new Set(NET.roster.map((r) => r.id));
    let pid = 1; while (used.has(pid)) pid++;
    if (pid > 3) { safeSend(c.ctl, { t: 'reject', why: 'The room is full (4 pilots).' }); return; }
    const ship = SHIPS.some((s) => s.id === m.ship) ? m.ship : 'vanguard';
    const tl = {}; for (const k of ['xp', 'hull', 'magnet', 'thrusters', 'dash', 'chrono', 'weapons', 'nova', 'shield', 'bay']) tl[k] = clamp(+(m.tl && m.tl[k]) || 0, 0, 8);
    NET.roster.push({ id: pid, name: `Pilot ${pid + 1}`, ship, tl, yb: clamp(+m.yb || 1, 1, 1e12), peer: c.peer });
    c.pid = pid;
    safeSend(c.ctl, { t: 'welcome', id: pid, roster: publicRoster(), mode: profile.selectedMode, diff: profile.selectedDiff, muts: profile.mutators || [] });
    netBroadcastRoster();
    if (NET.roomOpen) renderRoom();
    return;
  }
  if (c.pid < 0) return;
  if (m.t === 'pick') { if (G && G.net === 'host' && G.draftOpen) pickAugment(m.id); }
  else if (m.t === 'reroll') { if (G && G.net === 'host') rerollDraft(); }
  else if (m.t === 'bye') netHostLeft(c);
}

function netHostFast(c, m) {
  if (!m || m.t !== 'st' || c.pid < 0 || !G || !G.active || G.net !== 'host') return;
  if (m.q <= c.seqIn) return;
  c.seqIn = m.q; c.ack = m.ts || 0; c.last = performance.now();
  const p = G.players.find((q) => q.id === c.pid);
  if (!p || p.left) return;
  if (isAlive(p)) {
    p.x = clamp(+m.x || p.x, 18, WW - 18); p.y = clamp(+m.y || p.y, 18, WH - 18);
    p.vx = +m.vx || 0; p.vy = +m.vy || 0; p.face = (+m.f || 0) / 100;
    if (m.dc > c.dc) { c.dc = m.dc; if (p.dashCd <= 0.45) doDash(p, 0, 0, true); }
    if (m.nc > c.nc) { c.nc = m.nc; if (G.nova >= 100 && !G.paused) doNova(p); }
  }
}

function netHostLeft(c) {
  if (!NET.conns.has(c.peer)) return;
  NET.conns.delete(c.peer);
  const idx = NET.roster.findIndex((r) => r.id === c.pid);
  if (idx >= 0) NET.roster.splice(idx, 1);
  if (G && G.active && G.net === 'host') {
    const p = G.players.find((q) => q.id === c.pid);
    if (p && !p.left) {
      p.left = true; p.hull = 0;
      pop(p.x, p.y - 20, `${p.name} LEFT`, '#8b93a5');
      if (!G.players.some(isAlive)) endRun('SQUAD LOST');
    }
  }
  netBroadcastRoster();
  if (NET.roomOpen) renderRoom();
}

function netBroadcastRoster() {
  const msg = { t: 'roster', roster: publicRoster() };
  for (const c of NET.conns.values()) if (c.pid >= 0) safeSend(c.ctl, msg);
}
function netSendAllCtl(msg) { for (const c of NET.conns.values()) if (c.pid >= 0) safeSend(c.ctl, msg); }
/* generic send used by the engine: host -> everyone */
function netSend(t, data) { if (NET.role === 'host') netSendAllCtl({ t, ...data }); }
function netSendCtl(t, data) { if (NET.role === 'client') safeSend(NET.ctl, { t, ...data }); }

function netJoinPrompt() {
  if (!netAvailable()) { netFail('The online library did not load, so rooms are unavailable. Check your connection and reload the page.'); return; }
  openModal(`<div class="eyebrow">Online co-op</div><h2>Join a room</h2>
    <p class="muted">Ask the host for their 5-letter code.</p>
    <input id="joinCode" class="code-input" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="K7QX2" />
    <div class="modal-actions"><button class="btn ghost" data-act="closeModal">Cancel</button><button class="btn primary" data-act="joinGo">Join</button></div>`);
  setTimeout(() => { const i = document.getElementById('joinCode'); if (i) i.focus(); }, 30);
}

function netJoin(code) {
  code = String(code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,6}$/.test(code)) { toast('Enter the room code', 'It is 5 letters and numbers.'); return; }
  netLeave(true);
  NET.role = 'client'; NET.status = 'connecting'; NET.welcomed = false; NET.code = code; NET.running = false;
  openModal(`<div class="eyebrow">Online co-op</div><h2>Joining ${esc(code)}</h2><p class="muted">Connecting to the host...</p>
    <div class="modal-actions"><button class="btn ghost" data-act="leaveRoom">Cancel</button></div>`, '', true);
  let peer;
  try { peer = new window.Peer(undefined, netPeerOpts()); } catch (e) { netFail('Could not start networking in this browser.'); return; }
  NET.peer = peer;
  peer.on('open', () => {
    const target = 'ovn-' + code;
    const ctl = peer.connect(target, { label: 'ctl', reliable: true, serialization: 'json' });
    const fast = peer.connect(target, { label: 'fast', reliable: false, serialization: 'json' });
    NET.ctl = ctl; NET.fast = fast;
    ctl.on('open', () => safeSend(ctl, { t: 'hello', v: NET_VER, ship: profile.selectedShip, tl: netTech(), yb: netYield() }));
    ctl.on('data', netClientCtl);
    ctl.on('close', netHostGone);
    ctl.on('error', () => { if (!NET.welcomed) netFail('Could not connect to that room.'); });
    fast.on('data', netClientFast);
  });
  peer.on('error', (err) => {
    if (NET.status !== 'connecting') return;
    netFail(err && err.type === 'peer-unavailable' ? `No room found with code ${code}. Check the code and ask the host to keep the room open.` : 'Could not reach the matchmaking server (' + (err && err.type ? err.type : 'error') + ').');
  });
  clearTimeout(NET.joinTimer);
  NET.joinTimer = setTimeout(() => { if (!NET.welcomed && NET.status === 'connecting') netFail('The host did not answer. They may be behind a strict network, or the code is wrong.'); }, 14000);
}

function netClientCtl(m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'welcome') {
    NET.welcomed = true; NET.status = 'open'; clearTimeout(NET.joinTimer);
    NET.myId = m.id; NET.roster = m.roster; NET.hostCfg = { mode: m.mode, diff: m.diff, muts: m.muts };
    NET.roomOpen = true; renderRoom();
  } else if (m.t === 'reject') { netFail(m.why || 'The host refused the connection.'); }
  else if (m.t === 'roster') { NET.roster = m.roster; if (NET.roomOpen) renderRoom(); }
  else if (m.t === 'start') netStartClient(m);
  else if (m.t === 'draft') netClientDraft(m);
  else if (m.t === 'draftEnd') { if (G && G.net === 'client') { G.draftOpen = false; hideLayer(); } }
  else if (m.t === 'end') netEndClient(m);
  else if (m.t === 'toRoom') netBackToRoom(true);
}

function netHostGone() {
  if (NET.role !== 'client') return;
  if (G && G.net === 'client' && G.active) {
    toast('Host disconnected', 'The run ended.');
    netEndClient({ title: 'HOST LEFT', score: G.score, kills: G.kills, wave: G.wave, maxCombo: G.maxCombo, bossKills: G.bossKills, orbsGot: G.orbsGot, grazes: G.grazes });
  } else if (NET.roomOpen) {
    toast('Room closed', 'The host left.');
    NET.roomOpen = false; closeModal(); netLeave(true);
  } else if (G && G.net === 'client') { toast('Room closed', 'The host left.'); }
}

function netLeave(keepUi) {
  clearTimeout(NET.joinTimer);
  if (NET.role === 'client') safeSend(NET.ctl, { t: 'bye' });
  if (NET.role === 'host') netSendAllCtl({ t: 'roomClosed' });
  const peer = NET.peer;
  NET.peer = null; NET.ctl = null; NET.fast = null; NET.conns.clear();
  NET.role = null; NET.status = 'idle'; NET.roster = []; NET.running = false; NET.roomOpen = false; NET.welcomed = false;
  if (peer) setTimeout(() => { try { peer.destroy(); } catch (e) { /* ignore */ } }, 80);
  if (!keepUi) closeModal();
}

function renderRoom() {
  const host = NET.role === 'host';
  const mode = modeById(host ? profile.selectedMode : (NET.hostCfg || {}).mode), D = diffById(host ? profile.selectedDiff : (NET.hostCfg || {}).diff);
  const muts = (host ? profile.mutators : (NET.hostCfg || {}).muts) || [];
  const rows = NET.roster.map((r, i) => `<div class="room-row"><i style="background:${PCOL[i % 4]}"></i><b>${esc(r.name)}</b>${r.host ? '<span class="pill gold">Host</span>' : ''}${(host ? r.id === 0 : r.id === NET.myId) ? '<span class="pill">You</span>' : ''}<span class="muted">${esc(shipById(r.ship).name)}</span></div>`).join('');
  const empty = Array.from({ length: Math.max(0, 4 - NET.roster.length) }, () => '<div class="room-row empty"><i></i><span class="muted">Waiting for a pilot...</span></div>').join('');
  openModal(`<div class="eyebrow">Online co-op</div>
    <h2>Room ${esc(NET.code)}</h2>
    <p class="muted">${host ? 'Share this code. Friends choose Join room and type it in.' : 'Connected. The host will launch the sortie.'}</p>
    ${host ? `<div class="room-code"><b>${esc(NET.code)}</b><button class="btn sm ghost" data-act="copyCode">Copy</button></div>` : ''}
    <div class="room-list">${rows}${empty}</div>
    <div class="chips tight"><span class="pill">${mode.name}</span><span class="pill">${D.name}</span>${muts.map((id) => (mutById(id) ? `<span class="pill hot">${mutById(id).name}</span>` : '')).join('')}</div>
    <div class="modal-actions"><button class="btn ghost" data-act="leaveRoom">${host ? 'Close room' : 'Leave room'}</button>${host ? '<button class="btn primary" data-act="startRoom">Launch sortie</button>' : '<span class="muted">Waiting for the host...</span>'}</div>`, 'room', true);
}

function netStartRoom() {
  if (NET.role !== 'host') return;
  const roster = [{ id: 0, name: 'Pilot 1', ship: profile.selectedShip, ctrl: 'solo', local: true }];
  for (const r of NET.roster) {
    if (r.id === 0) continue;
    const c = [...NET.conns.values()].find((x) => x.pid === r.id);
    if (!c || !c.ctl || !c.ctl.open) continue;
    roster.push({ id: r.id, name: r.name, ship: r.ship, ctrl: 'net', local: false, tl: r.tl, yb: r.yb });
  }
  NET.running = true; NET.roomOpen = false; closeModal();
  startRun({ net: 'host', roster });
}

function netBackToRoom(fromHost) {
  if (!NET.role) { returnToLobby(); return; }
  if (G) G.active = false;
  NET.running = false; NET.roomOpen = true;
  gameEl.classList.add('hidden'); lobbyEl.classList.remove('hidden'); $('#bgCanvas').classList.remove('hidden');
  hideLayer(); closeModal(); UI.tab = 'deploy'; refreshAll();
  if (NET.role === 'host' && !fromHost) netSendAllCtl({ t: 'toRoom' });
  G = null;
  renderRoom();
}

/* ------------------------------------------------------------------ host: run + snapshots */
function netStartRun() {
  const g = G;
  NET.running = true; NET.snapT = 0; NET.seqOut = 0;
  const msg = {
    t: 'start', mode: profile.selectedMode, diff: profile.selectedDiff, muts: g.muts, hardcore: g.hardcore,
    players: g.players.map((p) => ({ id: p.id, name: p.name, ship: p.shipId, mh: p.maxHull, sh: p.shield ? 1 : 0, tint: p.tint, x: Math.round(p.x), y: Math.round(p.y) }))
  };
  netSendAllCtl(msg);
}

function netSendDraft() {
  const g = G;
  netSendAllCtl({ t: 'draft', cards: g.draft.map((a) => a.id), level: g.level, pending: g.pending, rerolls: g.rerolls, t0: Math.round(g.draftT), first: g.firstDraft ? 1 : 0 });
}

function netSendEnd(title) {
  const g = G;
  netSendAllCtl({
    t: 'end', title, score: g.score, kills: g.kills, wave: g.wave, maxCombo: g.maxCombo, bossKills: g.bossKills, orbsGot: g.orbsGot, grazes: g.grazes,
    ps: g.players.map((p) => ({ id: p.id, orbs: p.orbs, grazes: p.grazes, revives: p.revives, rs: p.runShards }))
  });
  NET.running = false;
}

function netBuildSnapshot() {
  const g = G, r = Math.round;
  const s = {
    t: 's', q: ++NET.seqOut,
    T: [g.score, g.combo, r(g.comboT * 100), g.level, g.xp, g.xpNext, g.pending, g.wave, r(g.timeLeft * 10), r(g.nova * 10), r(g.freezeT * 100), g.link ? 1 : 0, g.kills, g.orbsGot, g.bossKills, g.maxCombo, g.grazes, r(g.shake), r(g.novaFlash * 100)],
    P: g.players.map((p) => [p.id, r(p.x), r(p.y), r(p.vx), r(p.vy), r(p.face * 100), p.hull, p.maxHull, p.shield ? 1 : 0, r(p.invuln * 100), r(p.dashT * 100), r(p.dashCd * 100), r(p.dashMax * 100), r(p.overdriveT * 100), p.mods.orbitals, p.mods.cryo, r(p.mods.speed * 100), p.runShards, r(p.reviveT * 100), r(p.orbitA * 100), p.left ? 1 : 0, p.orbs, p.grazes, p.revives, r(p.mods.dashCd * 100), p.mods.dashBlast]),
    E: g.enemies.map((e) => [e.id, ETYPES.indexOf(e.type), r(e.x), r(e.y), r(e.vx), r(e.vy), r((e.hp / e.maxHp) * 100), (e.elite ? 1 : 0) | (e.armed ? 2 : 0) | (e.phase === 2 ? 4 : 0) | (e.flash > 0 ? 8 : 0) | (e.guard ? 16 : 0), r(e.face * 100), r(e.r * 10), e.tele > 0 ? r(e.tele * 100) : 0, STATES.indexOf(e.st || ''), e.fire !== undefined ? r(e.fire * 10) : -1, r(e.maxHp), r((e.ang || 0) * 100)]),
    EB: g.ebullets.slice(0, 170).map((b) => [r(b.x), r(b.y), r(b.vx), r(b.vy), r(b.r * 10)]),
    B: g.bullets.slice(0, 90).map((b) => [r(b.x), r(b.y), r(b.vx), r(b.vy)]),
    O: g.orbs.map((o) => [o.id, r(o.x), r(o.y), o.shard ? 1 : 0, r(o.life * 10), o.mag ? 1 : 0]),
    U: g.powerups.map((u) => [u.id, r(u.x), r(u.y), PTYPES.indexOf(u.type), r(u.life * 10)]),
    C: g.chests.map((c) => [c.id, r(c.x), r(c.y), r(c.life * 10), c.out ? 1 : 0]),
    Q: g.quest ? [g.quest.text, g.quest.progress, g.quest.target] : null,
    ev: g.evq
  };
  g.evq = [];
  return s;
}

function netTickHost(dt) {
  NET.snapT += dt;
  if (NET.snapT < 0.05) return;
  NET.snapT = 0;
  const clients = [...NET.conns.values()].filter((c) => c.pid >= 0);
  if (!clients.length) { G.evq = []; return; }
  const s = netBuildSnapshot();
  const now = performance.now();
  for (const c of clients) {
    const conn = c.fast && c.fast.open ? c.fast : c.ctl;
    if (!conn || congested(conn)) continue;
    s.a = c.ack;
    safeSend(conn, s);
  }
  /* drop guests that went silent for a long time */
  for (const c of clients) if (now - c.last > 15000 && G.t > 20) { try { c.ctl && c.ctl.close(); } catch (e) { /* ignore */ } }
}

/* ------------------------------------------------------------------ guest: run view */
function netStartClient(m) {
  closeModal(); NET.roomOpen = false; NET.running = true;
  if (profile.booster.runs > 0) profile.booster.runs--;
  const mode = modeById(m.mode), baseD = diffById(m.diff);
  const muts = (m.muts || []).filter((id) => mutById(id));
  const D = applyMutators(baseD, muts);
  const mutShard = muts.reduce((s, id) => s * mutById(id).shard, 1), mutScore = muts.reduce((s, id) => s * mutById(id).score, 1);
  const n = m.players.length;
  const dummy = () => ({ orbitals: 0, blaster: 0, spread: false, pierce: 0, tesla: 0, cryo: 0, magnet: 0, speed: 1, dashCd: 1, dashBlast: 0, comboGain: 1, comboDecay: 1, vampiric: 0, shardRun: 1, dmg: 1, novaGain: 1, overdrive: 0 });
  G = {
    net: 'client', multi: true, coop: false, mode: mode.id, modeName: mode.name, D, hardcore: !!m.hardcore, muts, cfg: {}, evq: [], nid: 1, me: 0, nameTags: true,
    scoreMult: 1, t: 0, active: true, paused: false, draftOpen: false, draftPause: false, draftT: 0, autoOpen: true,
    score: 0, kills: 0, orbsGot: 0, bossKills: 0, maxCombo: 1, grazes: 0, combo: 1, comboT: 0, level: 1, xp: 0, xpNext: 140, pending: 0, wave: 1, bossWaves: 0,
    timeLeft: 90, freezeT: 0, nova: 20, shake: 0, novaFlash: 0, link: false, rerolls: 0, aug: {}, draft: [], firstDraft: true,
    quest: null, hintQ: [], hintT: 0, hullKey: '', best: profile.modeBest[mode.id] || profile.bestScore || 0,
    trophiesAtStart: new Set(TROPHIES.filter((t) => t.check(profile)).map((t) => t.id)),
    orbs: [], powerups: [], chests: [], enemies: [], bullets: [], ebullets: [], parts: [], rings: [], pops: [], bolts: [],
    bg: makeNebula(mode.id), players: [], emap: new Map(), omap: new Map(), lastQ: 0, mutScore, mutShard
  };
  const g = G;
  m.players.forEach((r, i) => {
    const ship = shipById(r.ship), own = r.id === NET.myId;
    const p = {
      id: r.id, name: r.name, shipId: ship.id, ship, ctrl: own ? 'solo' : 'net', local: own, left: false,
      x: r.x, y: r.y, vx: 0, vy: 0, tx: r.x, ty: r.y, tface: -Math.PI / 2, r: 11, trail: [], face: -Math.PI / 2,
      maxHull: r.mh, hull: r.mh, shield: !!r.sh, shieldInterval: 0, shieldRegen: 0, invuln: 1.4, dashT: 0, dashCd: 0, dashMax: 2.4,
      overdriveT: 0, orbitA: i * 1.7, shootT: 0, reviveT: 0, runShards: 0, orbs: 0, grazes: 0, revives: 0, tint: r.tint || null, col: PCOL[i % 4],
      yield: own ? netYield() * mode.shard * baseD.shard * mutShard : 1, mods: own ? buildMods(ship, techLvl) : dummy(), bay: 0
    };
    p.ctx = makeCtx(p, g);
    g.players.push(p);
    if (own) g.me = i;
  });
  g.scoreMult = (g.hardcore ? 3 : 1) * D.score * mutScore;
  NET.dc = 0; NET.nc = 0; NET.stSeq = 0; NET.stT = 0;
  enterGameView();
  hint('coop', 'Co-op online. Stay close to link up and touch a downed teammate to revive them.', true);
  syncHud(true);
  sfx.dash();
}

function netClientDraft(m) {
  const g = G;
  if (!g || g.net !== 'client') return;
  g.draft = m.cards.map((id) => AUGMENTS.find((a) => a.id === id)).filter(Boolean);
  g.level = m.level; g.pending = m.pending; g.rerolls = m.rerolls; g.draftT = m.t0; g.firstDraft = !!m.first;
  if (!g.draft.length) return;
  g.draftOpen = true; sfx.level(); renderDraft();
}

function netEndClient(m) {
  const g = G;
  if (!g || g.net !== 'client' || !g.active) return;
  g.active = false; g.draftOpen = false; NET.running = false;
  g.score = m.score; g.kills = m.kills; g.wave = m.wave; g.maxCombo = m.maxCombo; g.bossKills = m.bossKills; g.orbsGot = m.orbsGot; g.grazes = m.grazes;
  for (const e of m.ps || []) { const p = g.players.find((q) => q.id === e.id); if (p) { p.orbs = e.orbs; p.grazes = e.grazes; p.revives = e.revives; if (p.local && e.rs > p.runShards) { earn(e.rs - p.runShards); p.runShards = e.rs; } } }
  hideLayer();
  const lp = myPlayer();
  g.shake = 20; burst(lp.x, lp.y, lp.ship.color, 40, 320, 3); sfx.hit();
  settleRun(g, m.title || 'SORTIE OVER', false);
}

function netClientFast(m) {
  if (!m || m.t !== 's') return;
  netApplySnapshot(m);
}

function netApplySnapshot(s) {
  const g = G;
  if (!g || g.net !== 'client' || !g.active) return;
  if (s.q <= g.lastQ) return;
  g.lastQ = s.q;
  const now = performance.now();
  if (s.a) NET.rtt = NET.rtt ? NET.rtt * 0.8 + (now - s.a) * 0.2 : now - s.a;
  g.snapAt = now;
  const T = s.T;
  g.score = T[0]; g.combo = T[1]; g.comboT = T[2] / 100; g.level = T[3]; g.xp = T[4]; g.xpNext = T[5]; g.pending = T[6]; g.wave = T[7];
  g.timeLeft = T[8] / 10; g.nova = T[9] / 10; g.freezeT = T[10] / 100; g.link = !!T[11]; g.kills = T[12]; g.orbsGot = T[13]; g.bossKills = T[14]; g.maxCombo = T[15]; g.grazes = T[16];
  g.shake = Math.max(g.shake, T[17]); g.novaFlash = Math.max(g.novaFlash, T[18] / 100);
  if (s.Q) g.quest = { text: s.Q[0], progress: s.Q[1], target: s.Q[2], type: '' };

  for (const a of s.P) {
    const p = g.players.find((q) => q.id === a[0]);
    if (!p) continue;
    const own = p.local;
    p.hull = a[6]; p.maxHull = a[7]; p.shield = !!a[8]; p.invuln = a[9] / 100; p.dashMax = a[12] / 100; p.overdriveT = a[13] / 100;
    p.mods.orbitals = a[14]; p.mods.cryo = a[15]; p.mods.speed = a[16] / 100; p.reviveT = a[18] / 100; p.left = !!a[20];
    p.orbs = a[21]; p.grazes = a[22]; p.revives = a[23]; p.mods.dashCd = a[24] / 100; p.mods.dashBlast = a[25];
    if (own && a[17] > p.runShards) earn(a[17] - p.runShards);
    p.runShards = Math.max(p.runShards, a[17]);
    if (own) {
      if (p.hull <= 0) { p.x = a[1]; p.y = a[2]; p.vx = 0; p.vy = 0; }
      else if (Math.hypot(p.x - a[1], p.y - a[2]) > 150) { p.x = a[1]; p.y = a[2]; }   // far off: snap back
      if (a[11] / 100 > p.dashCd + 0.6) p.dashCd = a[11] / 100;
    } else {
      p.tx = a[1]; p.ty = a[2]; p.vx = a[3]; p.vy = a[4]; p.tface = a[5] / 100; p.dashT = a[10] / 100; p.dashCd = a[11] / 100; p.orbitA = a[19] / 100;
      if (p.hull <= 0 || Math.hypot(p.x - p.tx, p.y - p.ty) > 220) { p.x = p.tx; p.y = p.ty; }
    }
  }

  /* enemies */
  const seen = new Set(), list = [];
  for (const a of s.E) {
    let e = g.emap.get(a[0]);
    if (!e) { e = { id: a[0], type: ETYPES[a[1]], x: a[2], y: a[3], spin: Math.random() * TAU, tele0: Math.max(0.1, a[10] / 100), orbT: 0, dead: false, flash: 0 }; g.emap.set(e.id, e); }
    e.tx = a[2]; e.ty = a[3]; e.vx = a[4]; e.vy = a[5];
    e.maxHp = a[13] || 1; e.hp = (a[6] / 100) * e.maxHp;
    e.elite = !!(a[7] & 1); e.armed = !!(a[7] & 2); e.phase = (a[7] & 4) ? 2 : 1; e.flash = (a[7] & 8) ? 0.1 : 0; e.guard = (a[7] & 16) ? { x: e.x, y: e.y } : null;
    e.face = a[8] / 100; e.r = a[9] / 10; e.tele = a[10] / 100; e.st = STATES[a[11]] || ''; e.fire = a[12] >= 0 ? a[12] / 10 : undefined; e.ang = a[14] / 100;
    seen.add(e.id); list.push(e);
  }
  for (const id of [...g.emap.keys()]) if (!seen.has(id)) g.emap.delete(id);
  g.enemies = list;

  g.ebullets = s.EB.map((b) => ({ x: b[0], y: b[1], vx: b[2], vy: b[3], r: b[4] / 10 }));
  g.bullets = s.B.map((b) => ({ x: b[0], y: b[1], vx: b[2], vy: b[3] }));

  const oseen = new Set(), ol = [];
  for (const a of s.O) {
    let o = g.omap.get(a[0]);
    if (!o) { o = { id: a[0], x: a[1], y: a[2], pulse: Math.random() * TAU }; g.omap.set(o.id, o); }
    o.tx = a[1]; o.ty = a[2]; o.shard = !!a[3]; o.r = o.shard ? 8 : 6.5; o.life = a[4] / 10; o.mag = !!a[5];
    oseen.add(o.id); ol.push(o);
  }
  for (const id of [...g.omap.keys()]) if (!oseen.has(id)) g.omap.delete(id);
  g.orbs = ol;
  g.powerups = s.U.map((a) => ({ id: a[0], x: a[1], y: a[2], r: 12, type: PTYPES[a[3]] || 'cell', pulse: a[0], life: a[4] / 10 }));
  { const oldC = new Map(g.chests.map((c) => [c.id, c])); g.chests = s.C.map((a) => { const c = oldC.get(a[0]) || { id: a[0], pulse: a[0] }; c.x = a[1]; c.y = a[2]; c.life = a[3] / 10; c.out = !!a[4]; c.r = c.out ? 17 : 15; return c; }); }

  for (const ev of s.ev || []) {
    switch (ev[0]) {
      case 'b': burst(ev[1], ev[2], ev[3], ev[4], ev[5], ev[6]); break;
      case 'r': ringFx(ev[1], ev[2], ev[3], ev[4], ev[5], ev[6], ev[7]); break;
      case 'p': pop(ev[1], ev[2], ev[3], ev[4], ev[5]); break;
      case 's': if (rawSfx[ev[1]]) rawSfx[ev[1]](ev[2]); break;
      case 'bo': g.bolts.push({ x1: ev[1], y1: ev[2], x2: ev[3], y2: ev[4], life: 0.14 }); break;
      default: break;
    }
  }
}

function clientTick(dt) {
  const g = G;
  g.t += dt;
  const me = myPlayer();
  me.invuln = Math.max(0, me.invuln - dt); me.overdriveT = Math.max(0, me.overdriveT - dt);
  me.dashT = Math.max(0, me.dashT - dt); me.dashCd = Math.max(0, me.dashCd - dt);
  if (isAlive(me)) { const [ax, ay] = readAxes(me); stepShip(me, ax, ay, dt); }
  g.shake = Math.max(0, g.shake - dt * 40); g.novaFlash = Math.max(0, g.novaFlash - dt);
  const k = 1 - Math.exp(-18 * dt), ts = g.freezeT > 0 ? 0.2 : 1;
  for (const p of g.players) {
    if (p === me) continue;
    p.tx += p.vx * dt; p.ty += p.vy * dt;
    p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k; p.face = lerpAngle(p.face, p.tface, k);
    if (isAlive(p)) { p.trail.push({ x: p.x, y: p.y, a: p.dashT > 0 ? 1 : 0.6 }); if (p.trail.length > 16) p.trail.shift(); for (const t of p.trail) t.a *= 0.9; }
  }
  for (const p of g.players) p.orbitA += dt * 4.2;
  for (const e of g.enemies) {
    e.spin += dt * 2.2 * ts;
    if (e.tele > 0) { e.tele -= dt; e.x += (e.tx - e.x) * k; e.y += (e.ty - e.y) * k; continue; }
    e.tx += e.vx * dt * ts; e.ty += e.vy * dt * ts;
    e.x += (e.tx - e.x) * k; e.y += (e.ty - e.y) * k;
    e.flash = Math.max(0, e.flash - dt);
  }
  const bts = g.freezeT > 0 ? 0.25 : 1;
  for (const b of g.ebullets) { b.x += b.vx * dt * bts; b.y += b.vy * dt * bts; }
  for (const b of g.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
  for (const o of g.orbs) { o.pulse += dt * 6; o.x += (o.tx - o.x) * k; o.y += (o.ty - o.y) * k; o.life -= dt; }
  for (const u of g.powerups) { u.pulse += dt * 5; u.life -= dt; }
  for (const c of g.chests) { c.pulse += dt * 4; c.life -= dt; }
  for (let i = g.bolts.length - 1; i >= 0; i--) { g.bolts[i].life -= dt; if (g.bolts[i].life <= 0) g.bolts.splice(i, 1); }

  /* my own ship goes to the host 30 times a second */
  NET.stT += dt;
  if (NET.stT >= 0.033) {
    NET.stT = 0;
    const m = { t: 'st', q: ++NET.stSeq, x: Math.round(me.x * 10) / 10, y: Math.round(me.y * 10) / 10, vx: Math.round(me.vx), vy: Math.round(me.vy), f: Math.round(me.face * 100), dc: NET.dc, nc: NET.nc, ts: performance.now() };
    const conn = NET.fast && NET.fast.open ? NET.fast : NET.ctl;
    safeSend(conn, m);
  }
  syncHud();
}
function netDashSent() { NET.dc++; }
function netNovaSent() { NET.nc++; sfx.click(); }

/* ================================================================ 3D renderer
   The simulation is unchanged (it still thinks in a flat 960x600 arena), so online play, same-device play
   and every balance rule keep working. This layer reads the simulation state each frame and builds a lit,
   animated 3D scene from it: models for every ship and enemy, instanced bullets, debris, shock rings,
   a reactive floor, and a cinematic camera. If WebGL or Three.js is missing the game falls back to 2D. */
const S3 = { on: false, ready: false, failed: false, last: 0, unproject: null };
const SHIP_S = 1.65, ENEMY_S = 1.3;
const K3 = 0.1;                 // sim pixels -> world units
const AW = WW * K3, AH = WH * K3;   // world size in world units (360 x 225)
let R3 = null, scene3 = null, cam3 = null, glCv = null;
const W3 = {};                  // world objects and pools

const enabled3d = () => !!window.THREE && profile.settings.gfx3d !== false && !S3.failed;
const hexC = (h) => new THREE.Color(h);
const tint = (hex, k) => hexC(hex).multiplyScalar(k);
const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const lerpN = (a, b, t) => a + (b - a) * t;

function glowTexture() {
  if (W3.glowTex) return W3.glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.22, 'rgba(255,255,255,0.55)'); g.addColorStop(0.55, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  W3.glowTex = new THREE.CanvasTexture(c);
  return W3.glowTex;
}
function mkGlow(color, size, opacity = 0.9) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: hexC(color), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity }));
  s.scale.set(size, size, 1);
  return s;
}
const addMat = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color: hexC(color), blending: THREE.AdditiveBlending, transparent: true, opacity, depthWrite: false });
const stdMat = (color, em = 0.25, extra = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: hexC(color), metalness: 0.4, roughness: 0.4, emissive: hexC(color), emissiveIntensity: em, flatShading: true }, extra));

/* ------------------------------------------------------------------ ship models (built from the 2D model data) */
function extrudeMirrored(pts, depth, mat, yOff, bevel = 0.45) {
  const sh = new THREE.Shape();
  sh.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
  for (let i = pts.length - 1; i >= 0; i--) if (pts[i][1] !== 0) sh.lineTo(pts[i][0], -pts[i][1]);
  const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, steps: 1 });
  geo.translate(0, 0, -depth / 2);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat);
  m.position.y = yOff;
  return m;
}

function buildShip(ship, wreck) {
  const m = ship.model, col = wreck ? '#555d6e' : ship.color, acc = wreck ? '#7a8294' : ship.accent;
  const g = new THREE.Group();
  const body = stdMat(col, wreck ? 0.03 : 0.2), dark = stdMat(tintHex(col, 0.55), wreck ? 0.02 : 0.1), accent = stdMat(acc, wreck ? 0.05 : 0.45);
  g.add(extrudeMirrored(m.wings, 1.0, dark, -0.9));
  g.add(extrudeMirrored(m.hull, 3.0, body, 0));
  // raised spine for a sculpted silhouette
  const spine = m.hull.map(([x, y]) => [x * 0.82, y * 0.45]);
  g.add(extrudeMirrored(spine, 2.0, accent, 1.9, 0.3));
  if (m.guns) for (const [x, y, w, h] of m.guns) for (const sy of [1, -1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, 1.8, h), dark); b.position.set(x + w / 2, 0.2, sy * y); g.add(b); }
  const [cx0, cy0, rx, ry] = m.cock;
  const cock = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ color: wreck ? '#2b303b' : '#bdeeff', emissive: wreck ? '#000' : hexC(col), emissiveIntensity: 0.5, metalness: 0.1, roughness: 0.1, transparent: true, opacity: 0.88 }));
  cock.scale.set(rx, (rx + ry) * 0.42, ry); cock.position.set(cx0, 2.4, cy0); g.add(cock);
  const out = { group: g, flames: [], ring: null, halo: null, orbs: [] };
  if (m.plates) for (const x of [8, 0, -8]) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, ry * 5), accent); b.position.set(x, 2.1, 0); g.add(b); }
  if (m.ring) {
    out.ring = new THREE.Mesh(new THREE.TorusGeometry(m.ring, 0.35, 6, 40), addMat(acc, 0.8)); out.ring.rotation.x = Math.PI / 2; out.ring.position.set(-2, 0.2, 0); g.add(out.ring);
    for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(new THREE.SphereGeometry(1.3, 8, 6), addMat('#ffffff', 0.95)); out.orbs.push(o); g.add(o); }
  }
  if (m.halo) { out.halo = new THREE.Mesh(new THREE.TorusGeometry(m.ring + 9, 0.3, 6, 48), addMat('#fff2b0', 0.5)); out.halo.rotation.x = Math.PI / 2; out.halo.position.set(-2, 0.2, 0); g.add(out.halo); }
  if (!wreck) {
    for (const [ex, ey] of m.eng) for (const sy of (ey === 0 ? [1] : [1, -1])) {
      const nz = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.5, 2.2, 10), dark); nz.rotation.z = Math.PI / 2; nz.position.set(ex + 0.5, 0, ey * sy); g.add(nz);
      const fgeo = new THREE.ConeGeometry(2.0, 1, 10); fgeo.translate(0, 0.5, 0); fgeo.rotateZ(Math.PI / 2);
      const fl = new THREE.Mesh(fgeo, addMat(tintHex(ship.color, 1.35), 0.85)), core = new THREE.Mesh(fgeo, addMat('#ffffff', 0.95));
      fl.position.set(ex - 0.8, 0, ey * sy); core.position.copy(fl.position); core.scale.set(0.6, 0.45, 0.45);
      const gl = mkGlow(ship.color, 9, 0.8); gl.position.set(ex - 3, 0, ey * sy);
      g.add(fl, core, gl); out.flames.push({ fl, core, gl, ex, ph: Math.random() * 6 });
    }
  }
  g.scale.setScalar(K3 * SHIP_S);
  return out;
}
function tintHex(hex, k) { return '#' + hexC(hex).multiplyScalar(k).getHexString(); }

/* ------------------------------------------------------------------ enemy models (px units, scaled by K3) */
function buildEnemy(type, r) {
  const base = (ENEMY[type] || ENEMY.drone).color, grp = new THREE.Group(), mats = [];
  const M = (c, em = 0.35) => { const m = stdMat(c, em); mats.push(m); return m; };
  const info = { grp, mats, spin: [], face: false };
  const sph = (rad, col) => { const s = new THREE.Mesh(new THREE.SphereGeometry(rad, 10, 8), addMat(col, 1)); return s; };
  const core = (rad, col) => { const c = sph(rad, col); const gl = mkGlow(col, rad * 6, 0.8); c.add(gl); return c; };
  switch (type) {
    case 'drone': case 'splitlet': {
      const b = new THREE.Mesh(new THREE.OctahedronGeometry(r * 1.05), M(base)); b.scale.y = 0.72; grp.add(b);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, s = new THREE.Mesh(new THREE.ConeGeometry(r * 0.2, r * 0.8, 6), M(tintHex(base, 0.7))); s.position.set(Math.cos(a) * r * 1.0, 0, Math.sin(a) * r * 1.0); s.rotation.z = -Math.cos(a) * Math.PI / 2; s.rotation.x = Math.sin(a) * Math.PI / 2; grp.add(s); }
      grp.add(core(r * 0.3, '#ffe0e0')); info.spin.push(grp); break;
    }
    case 'dasher': {
      const geo = new THREE.ConeGeometry(r * 0.85, r * 2.7, 4); geo.rotateZ(-Math.PI / 2);
      const b = new THREE.Mesh(geo, M(base)); grp.add(b);
      for (const sz of [1, -1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(r * 1.2, r * 0.12, r * 0.9), M(tintHex(base, 0.7))); f.position.set(-r * 0.7, 0, sz * r * 0.7); f.rotation.y = sz * 0.5; grp.add(f); }
      const c = core(r * 0.24, '#fff0d0'); c.position.set(r * 0.1, r * 0.25, 0); grp.add(c); info.face = true; break;
    }
    case 'gunner': {
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(r), M(base)); b.scale.y = 0.75; grp.add(b);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.16, r * 0.2, r * 1.5, 8), M('#2a2438', 0.1)); bar.rotation.z = -Math.PI / 2; bar.position.x = r * 1.0; grp.add(bar);
      for (const sz of [1, -1]) { const p = new THREE.Mesh(new THREE.SphereGeometry(r * 0.4, 8, 6), M(tintHex(base, 0.65))); p.scale.set(1.2, 0.8, 0.8); p.position.set(-r * 0.1, 0, sz * r * 1.0); grp.add(p); }
      info.charge = core(r * 0.3, '#ffffff'); info.charge.position.y = r * 0.35; grp.add(info.charge); info.face = true; break;
    }
    case 'tank': {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.05, r * 1.15, r * 0.8, 8), M(base)); grp.add(b);
      const t = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.66, r * 0.78, r * 0.4, 8), M(tintHex(base, 0.65))); t.position.y = r * 0.55; grp.add(t);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; const w = new THREE.Mesh(new THREE.BoxGeometry(r * 0.4, r * 0.9, r * 0.25), M('#3b4562', 0.1)); w.position.set(Math.cos(a) * r * 1.1, 0, Math.sin(a) * r * 1.1); w.rotation.y = -a; grp.add(w); }
      info.coreM = core(r * 0.27, '#ff6272'); info.coreM.position.y = r * 0.8; grp.add(info.coreM); info.spin.push(grp); info.slow = 0.25; break;
    }
    case 'splitter': {
      for (const s of [-1, 1]) { const o = new THREE.Mesh(new THREE.SphereGeometry(r * 0.66, 10, 8), M(base)); o.position.x = s * r * 0.5; grp.add(o); const c = core(r * 0.2, '#e8ffd6'); c.position.set(s * r * 0.5, r * 0.4, 0); grp.add(c); }
      const l = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.32, r * 0.32, r, 8), M(tintHex(base, 0.6))); l.rotation.z = Math.PI / 2; grp.add(l); info.spin.push(grp); info.slow = 0.6; break;
    }
    case 'mine': {
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.85, 0), M('#2b2f3a', 0.1)); grp.add(b);
      const dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
      for (const d of dirs) { const s = new THREE.Mesh(new THREE.ConeGeometry(r * 0.2, r * 0.75, 6), M(base, 0.5)); s.position.set(d[0] * r * 1.0, d[1] * r * 1.0, d[2] * r * 1.0); s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(d[0], d[1], d[2])); grp.add(s); }
      info.blink = core(r * 0.34, '#ff4040'); grp.add(info.blink); info.spin.push(grp); info.slow = 0.5; break;
    }
    case 'boss': {
      const c = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.75, 1), M(tintHex(base, 0.6), 0.3)); grp.add(c);
      info.arm = new THREE.Group();
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; const s = new THREE.Mesh(new THREE.BoxGeometry(r * 0.5, r * 0.5, r * 0.95), M(i % 2 ? tintHex(base, 0.55) : base, 0.5)); s.position.set(Math.cos(a) * r * 1.0, 0, Math.sin(a) * r * 1.0); s.rotation.y = -a; info.arm.add(s); }
      grp.add(info.arm);
      info.ring1 = new THREE.Mesh(new THREE.TorusGeometry(r * 1.25, r * 0.06, 6, 48), addMat('#ff8d97', 0.7)); info.ring1.rotation.x = Math.PI / 2; grp.add(info.ring1);
      info.ring2 = new THREE.Mesh(new THREE.TorusGeometry(r * 0.95, r * 0.05, 6, 40), addMat('#ffd0a0', 0.6)); grp.add(info.ring2);
      info.coreM = core(r * 0.22, '#ffffff'); grp.add(info.coreM);
      info.coreGlow = mkGlow('#ff4458', r * 5.5, 0.85); grp.add(info.coreGlow); info.slow = 0.2; break;
    }
    default: break;
  }
  grp.scale.setScalar(K3 * ENEMY_S);
  return info;
}

/* ------------------------------------------------------------------ scene */
function init3d() {
  S3.ready = true;
  if (!enabled3d()) { S3.on = false; return false; }
  try {
    glCv = document.createElement('canvas');
    glCv.id = 'glCanvas';
    cv.parentNode.insertBefore(glCv, cv);
    R3 = new THREE.WebGLRenderer({ canvas: glCv, antialias: true, alpha: false, powerPreference: 'high-performance' });
    R3.setClearColor(0x04060c, 1);
    R3.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    scene3 = new THREE.Scene();
    scene3.fog = new THREE.FogExp2(0x050813, 0.0042);
    cam3 = new THREE.PerspectiveCamera(46, 1.6, 0.5, 2200);
    buildWorld();
    S3.on = true;
    glCv.classList.remove('hidden');
    S3.w = 0; S3.h = 0;
    glCv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); S3.on = false; S3.failed = true; glCv.classList.add('hidden'); });
  } catch (err) {
    console.warn('3D renderer unavailable, using 2D', err);
    S3.on = false; S3.failed = true;
    if (glCv && glCv.parentNode) glCv.parentNode.removeChild(glCv);
  }
  return S3.on;
}

function buildWorld() {
  // lights
  scene3.add(new THREE.AmbientLight(0x8a98c8, 1.05));
  scene3.add(new THREE.HemisphereLight(0x9fc0ff, 0x1a1030, 0.7));
  const sun = new THREE.DirectionalLight(0xfff0d8, 1.15); sun.position.set(-30, 60, 25); scene3.add(sun);
  const rim = new THREE.DirectionalLight(0x6fa8ff, 0.5); rim.position.set(40, 20, -50); scene3.add(rim);
  W3.sun = sun;

  // floor: dark slab + animated grid shader that fades into space
  const slab = new THREE.Mesh(new THREE.PlaneGeometry(AW + 6, AH + 6), new THREE.MeshBasicMaterial({ color: 0x0c1226, transparent: true, opacity: 0.95 }));
  slab.rotation.x = -Math.PI / 2; slab.position.set(AW / 2, -0.15, AH / 2); scene3.add(slab);
  W3.floorMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uT: { value: 0 }, uCol: { value: hexC('#2c5cff') }, uCol2: { value: hexC('#7a3cff') }, uInt: { value: 0.55 }, uNova: { value: new THREE.Vector4(0, 0, 0, 0) }, uHalf: { value: new THREE.Vector2(AW / 2, AH / 2) }, uCenter: { value: new THREE.Vector2(AW / 2, AH / 2) } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW; uniform float uT; uniform vec3 uCol; uniform vec3 uCol2; uniform float uInt; uniform vec4 uNova; uniform vec2 uHalf; uniform vec2 uCenter;
      float gl(vec2 p, float s, float w){ vec2 q = abs(fract(p/s-0.5)-0.5)/fwidth(p/s); return 1.0-clamp(min(q.x,q.y)/w,0.0,1.0); }
      void main(){
        vec2 p = vW.xz - uCenter;
        float g1 = gl(p,4.0,1.0)*0.55, g2 = gl(p,20.0,1.6);
        vec2 d = abs(p)-uHalf; float out_ = max(d.x,d.y);
        float edge = smoothstep(-1.2,0.0,out_)*(1.0-smoothstep(0.0,0.7,out_));
        float fade = 1.0-smoothstep(0.0,14.0,out_);
        float pulse = 0.5+0.5*sin(uT*2.0 - length(p)*0.14);
        vec3 col = mix(uCol,uCol2,pulse*0.6);
        float a = (g1*0.6+g2*1.0)*(0.5+uInt) + 0.07*pulse;
        float nd = abs(length(p-uNova.xy)-uNova.z); float nv = (1.0-smoothstep(0.0,3.5,nd))*uNova.w;
        vec3 c = col*(a+1.1*edge) + vec3(0.9,0.8,1.0)*nv;
        gl_FragColor = vec4(c, clamp((a+edge*0.9+nv)*fade, 0.0, 0.95));
      }`
  });
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(AW + 60, AH + 60), W3.floorMat);
  grid.rotation.x = -Math.PI / 2; grid.position.set(AW / 2, 0, AH / 2); grid.renderOrder = 1; scene3.add(grid);

  // arena rails and corner pylons
  const railMat = addMat('#8fb4ff', 0.9);
  for (const [w, h, x, z] of [[AW + 0.6, 0.35, AW / 2, 0], [AW + 0.6, 0.35, AW / 2, AH], [0.35, AH, 0, AH / 2], [0.35, AH, AW, AH / 2]]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.35, h), railMat); b.position.set(x, 0.2, z); scene3.add(b);
  }
  W3.pylons = [];
  const pyl = [];
  for (let x = 0; x <= AW + 0.1; x += 90) { pyl.push([x, 0], [x, AH]); }
  for (let z = 45; z < AH - 1; z += 90) { pyl.push([0, z], [AW, z]); }
  for (const [x, z] of pyl) {
    const t = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 5, 6), stdMat('#252c46', 0.2)); post.position.y = 2.5; t.add(post);
    const cap = new THREE.Mesh(new THREE.OctahedronGeometry(1.1), addMat('#9fc0ff', 1)); cap.position.y = 6; t.add(cap);
    const gl = mkGlow('#7aa6ff', 12, 0.7); gl.position.y = 6; t.add(gl);
    t.position.set(x, 0, z); scene3.add(t); W3.pylons.push({ cap, gl });
  }
  // landmarks scattered across the map so you can tell where you are: glowing monoliths with rings
  W3.monos = [];
  for (let i = 0; i < 90; i++) {
    const x = 30 + Math.random() * (AW - 60), z = 25 + Math.random() * (AH - 50);
    if (Math.hypot(x - AW / 2, z - AH / 2) < 25) continue;
    const t = new THREE.Group(), h = 4 + Math.random() * 7;
    const body = new THREE.Mesh(new THREE.OctahedronGeometry(1.4 + Math.random() * 1.1, 0), stdMat(['#3a4c8a', '#5a3a8a', '#2a6a7a', '#8a4a3a'][i % 4], 0.5)); body.scale.y = 2.4; body.position.y = h * 0.5; t.add(body);
    const rg = new THREE.Mesh(new THREE.TorusGeometry(3 + Math.random() * 1.5, 0.08, 6, 36), addMat('#9fc0ff', 0.5)); rg.rotation.x = Math.PI / 2; rg.position.y = 0.3; t.add(rg);
    t.position.set(x, 0, z); scene3.add(t); W3.monos.push({ body, rg, ph: Math.random() * 6 });
  }

  // asteroid fields: the solid obstacles from the engine, drawn as one instanced mesh
  {
    const geo = new THREE.IcosahedronGeometry(1, 1), pa = geo.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i), h = Math.sin(Math.round(x * 40) * 12.9898 + Math.round(y * 40) * 78.233 + Math.round(z * 40) * 37.719) * 43758.5453, f = 0.8 + (h - Math.floor(h)) * 0.38;
      pa.setXYZ(i, x * f, y * f, z * f);
    }
    geo.computeVertexNormals();
    W3.asteroids = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.05, flatShading: true }), Math.max(1, ROCKS.length));
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), col = new THREE.Color();
    ROCKS.forEach((k, i) => {
      const R = k.r * K3; eu.set(k.rx, k.ry, k.rz); q.setFromEuler(eu); sc.set(R * k.sx, R * k.sy, R * k.sz); ps.set(k.x * K3, R * 0.12, k.y * K3);
      k.i = i; m4.compose(ps, q, sc); W3.asteroids.setMatrixAt(i, m4); W3.asteroids.setColorAt(i, col.setHSL(0.6 + k.c * 0.1, 0.16 + k.c * 0.16, 0.09 + k.c * 0.07));
    });
    W3.asteroids.instanceMatrix.needsUpdate = true; if (W3.asteroids.instanceColor) W3.asteroids.instanceColor.needsUpdate = true;
    W3.asteroids.frustumCulled = false; scene3.add(W3.asteroids);
  }

  // deep space: stars, nebula, planet, asteroids, drifting dust
  const SW = 360, SH = 225; W3.sky = new THREE.Group(); scene3.add(W3.sky);
  const N = 6500, sp = new Float32Array(N * 3), sc = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    sp[i * 3] = -260 + Math.random() * (SW + 520); sp[i * 3 + 1] = -60 + Math.random() * 260; sp[i * 3 + 2] = -420 + Math.random() * (SH + 640);
    if (i % 3 === 0) sp[i * 3 + 1] = -95 + Math.random() * 40;
    const c = new THREE.Color().setHSL(0.55 + Math.random() * 0.15, 0.4, 0.6 + Math.random() * 0.4); sc[i * 3] = c.r; sc[i * 3 + 1] = c.g; sc[i * 3 + 2] = c.b;
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  W3.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.6, vertexColors: true, sizeAttenuation: false, transparent: true, opacity: 0.9, depthWrite: false, fog: false }));
  W3.sky.add(W3.stars);

  W3.nebula = [];
  for (const [x, y, z, s] of [[-90, -30, -150, 380], [SW + 120, -20, -190, 420], [SW / 2, 20, -260, 520], [-60, -80, SH * 0.6, 420], [SW + 80, -70, SH * 0.8, 460], [SW * 0.25, -60, SH + 140, 420], [SW * 0.75, -50, SH + 160, 400], [SW * 0.5, -90, SH * 0.5, 600]]) {
    const sp2 = mkGlow('#3a4fff', s, 0.22); sp2.position.set(x, y, z); sp2.material.fog = false; W3.sky.add(sp2); W3.nebula.push(sp2);
  }
  W3.planet = new THREE.Group();
  const pm = new THREE.Mesh(new THREE.SphereGeometry(38, 28, 20), stdMat('#3a4c8a', 0.12, { flatShading: false, roughness: 0.8 }));
  const atm = mkGlow('#6f9bff', 118, 0.35); atm.material.fog = false;
  const pr = new THREE.Mesh(new THREE.RingGeometry(52, 74, 64), new THREE.MeshBasicMaterial({ color: 0xb9a98a, transparent: true, opacity: 0.35, side: THREE.DoubleSide, fog: false })); pr.rotation.x = -Math.PI / 2 + 0.35;
  W3.planet.add(pm, atm, pr); W3.planet.position.set(SW * 0.65, -45, -170); W3.planetMesh = pm; W3.sky.add(W3.planet);

  W3.rocks = [];
  const rockMat = stdMat('#3b3f52', 0.04, { roughness: 0.95 });
  for (let i = 0; i < 120; i++) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5 + Math.random() * 5.5, 0), rockMat);
    let x, z; const side = i % 4;
    if (side === 0) { x = Math.random() * AW; z = -10 - Math.random() * 60; } else if (side === 1) { x = Math.random() * AW; z = AH + 10 + Math.random() * 60; } else if (side === 2) { x = -10 - Math.random() * 60; z = Math.random() * AH; } else { x = AW + 10 + Math.random() * 60; z = Math.random() * AH; }
    m.position.set(x, -4 + Math.random() * 12 - (i % 3) * 4, z);
    m.userData = { rx: Math.random() * 0.3, ry: Math.random() * 0.3, bob: Math.random() * 6 };
    m.rotation.set(Math.random() * 6, Math.random() * 6, 0); scene3.add(m); W3.rocks.push(m);
  }
  const DN = 320, dp = new Float32Array(DN * 3);
  for (let i = 0; i < DN; i++) { dp[i * 3] = Math.random() * 150; dp[i * 3 + 1] = 0.5 + Math.random() * 14; dp[i * 3 + 2] = Math.random() * 100; }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  W3.dust = new THREE.Points(dg, new THREE.PointsMaterial({ size: 1.4, color: 0x9fb8ff, sizeAttenuation: false, transparent: true, opacity: 0.45, depthWrite: false }));
  scene3.add(W3.dust);

  // instanced bullets, orbs, shards, debris
  const mkInst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = 0; m.frustumCulled = false; scene3.add(m); return m; };
  const bGeo = new THREE.SphereGeometry(0.5, 8, 6);
  W3.pb = mkInst(bGeo, addMat('#e8fbff', 1), 160); W3.pbH = mkInst(bGeo, addMat('#4cc9f0', 0.3), 160);
  W3.eb = mkInst(bGeo, addMat('#ffe6ee', 1), 260); W3.ebH = mkInst(bGeo, addMat('#ff3b6b', 0.38), 260);
  W3.orb = mkInst(new THREE.SphereGeometry(1, 10, 8), addMat('#ffe0a0', 1), 220); W3.orbH = mkInst(new THREE.SphereGeometry(1, 8, 6), addMat('#f2a43a', 0.28), 220);
  const crys = new THREE.OctahedronGeometry(1, 0); crys.scale(0.65, 1.3, 0.65);
  W3.shard = mkInst(crys, stdMat('#c9b0ff', 0.9), 120); W3.shardH = mkInst(new THREE.SphereGeometry(1, 8, 6), addMat('#a77bff', 0.3), 120);
  const dgeo = new THREE.TetrahedronGeometry(1, 0);
  W3.debris = mkInst(dgeo, new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.3, roughness: 0.5, flatShading: true, emissive: 0xffffff, emissiveIntensity: 0.25 }), 420);
  W3.debris.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(420 * 3), 3);
  W3.debrisList = [];

  // particles (sim sparks)
  const PN = 1400;
  W3.pPos = new Float32Array(PN * 3); W3.pCol = new Float32Array(PN * 3); W3.pSize = new Float32Array(PN); W3.pAlpha = new Float32Array(PN);
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(W3.pPos, 3)); pg.setAttribute('color', new THREE.BufferAttribute(W3.pCol, 3));
  pg.setAttribute('size', new THREE.BufferAttribute(W3.pSize, 1)); pg.setAttribute('alpha', new THREE.BufferAttribute(W3.pAlpha, 1));
  W3.pGeo = pg;
  W3.points = new THREE.Points(pg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uScale: { value: 400 } },
    vertexShader: 'attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA; uniform float uScale; void main(){ vC=color; vA=alpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize = size*uScale/(-mv.z); gl_Position=projectionMatrix*mv; }',
    fragmentShader: 'varying vec3 vC; varying float vA; void main(){ vec2 c=gl_PointCoord-0.5; float d=length(c); if(d>0.5) discard; float a=smoothstep(0.5,0.0,d); gl_FragColor=vec4(vC*(0.6+a), a*vA); }'
  }));
  W3.points.frustumCulled = false; scene3.add(W3.points);

  // pools
  W3.rings = []; W3.bolts = []; W3.flashes = []; W3.beams = [];
  const rgeo = new THREE.RingGeometry(0.88, 1, 56); W3.ringGeos = [rgeo, new THREE.RingGeometry(0.94, 1, 64), new THREE.RingGeometry(0.975, 1, 72), new THREE.RingGeometry(0.99, 1, 96)];
  for (let i = 0; i < 44; i++) { const m = new THREE.Mesh(rgeo, addMat('#ffffff', 0.8)); m.rotation.x = -Math.PI / 2; m.visible = false; m.material.side = THREE.DoubleSide; scene3.add(m); W3.rings.push(m); }
  for (let i = 0; i < 18; i++) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 8 }, () => new THREE.Vector3())), new THREE.LineBasicMaterial({ color: 0xaae6ff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); l.visible = false; l.frustumCulled = false; scene3.add(l); W3.bolts.push(l); }
  for (let i = 0; i < 40; i++) { const s = mkGlow('#ffffff', 1, 0.9); s.visible = false; scene3.add(s); W3.flashes.push({ s, t: 0, dur: 0.4, size: 4, on: false }); }
  for (let i = 0; i < 8; i++) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x3fd0c0, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.8 })); l.visible = false; l.frustumCulled = false; scene3.add(l); W3.beams.push(l); }
  W3.tele = [];
  for (let i = 0; i < 24; i++) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xff5a46, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); l.visible = false; l.frustumCulled = false; scene3.add(l); W3.tele.push(l); }

  W3.ents = new Map(); W3.plr = new Map(); W3.items = new Map();
  W3.cam = { tx: AW / 2, tz: AH / 2, fov: 46, punch: 0, roll: 0 };
  W3.dummy = new THREE.Object3D(); W3.v = new THREE.Vector3(); W3.col = new THREE.Color();
}

/* ------------------------------------------------------------------ resets, helpers */
function disposeGroup(grp) {
  scene3.remove(grp);
  grp.traverse((o) => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); if (o.material && o.material.dispose) o.material.dispose(); });
}
function resetDynamic() {
  for (const e of W3.ents.values()) disposeGroup(e.grp);
  for (const p of W3.plr.values()) { disposeGroup(p.ship.group); disposeGroup(p.wreck.group); disposeGroup(p.extra); scene3.remove(p.trail); }
  for (const it of W3.items.values()) disposeGroup(it.grp);
  W3.ents.clear(); W3.plr.clear(); W3.items.clear(); W3.debrisList.length = 0;
  for (const f of W3.flashes) { f.on = false; f.s.visible = false; }
  W3.cam.punch = 0; W3.cam.fov = 46;
  W3.lastLevel = 1; W3.lastBoss = 0;
}
function flash3(x, z, y, color, size, dur = 0.4) {
  for (const f of W3.flashes) if (!f.on) { f.on = true; f.t = 0; f.dur = dur; f.size = size; f.s.position.set(x, y, z); f.s.material.color.set(color); f.s.visible = true; return; }
}
function ring3(x, z, color, rad, life = 0.6, y = 0.3) { (W3.extraRings || (W3.extraRings = [])).push({ x, z, color, rad, life, t: 0, y }); }
function debris3(x, z, y, color, n, power) {
  for (let i = 0; i < n && W3.debrisList.length < 400; i++) {
    const a = Math.random() * TAU, s = power * (0.4 + Math.random() * 0.9);
    W3.debrisList.push({ x, y, z, vx: Math.cos(a) * s, vy: 3 + Math.random() * power * 0.8, vz: Math.sin(a) * s, rx: Math.random() * 6, ry: Math.random() * 6, sx: (Math.random() - 0.5) * 12, sy: (Math.random() - 0.5) * 12, size: 0.25 + Math.random() * 0.5, life: 0.9 + Math.random() * 0.7, max: 1.5, color });
  }
}
function updatePlayerEntry(p, i, g) {
  let e = W3.plr.get(p);
  if (e) return e;
  const ship = buildShip(p.ship, false), wreck = buildShip(p.ship, true);
  const extra = new THREE.Group();
  const shield = new THREE.Mesh(new THREE.SphereGeometry(3.5, 20, 14), new THREE.MeshBasicMaterial({ color: 0x3ddc97, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }));
  const shieldW = new THREE.Mesh(new THREE.SphereGeometry(3.55, 12, 8), new THREE.MeshBasicMaterial({ color: 0x7dffc3, wireframe: true, transparent: true, opacity: 0.14, depthWrite: false, blending: THREE.AdditiveBlending }));
  const aura = new THREE.Mesh(new THREE.TorusGeometry(3, 0.08, 6, 48), addMat('#ffffff', 0)); aura.rotation.x = Math.PI / 2;
  const aura2 = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.06, 6, 48), addMat('#ffffff', 0)); aura2.rotation.x = Math.PI / 2;
  const cryo = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: 0x78c8ff, transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending })); cryo.rotation.x = -Math.PI / 2; cryo.visible = false;
  const od = mkGlow('#c084fc', 14, 0); od.position.y = 0.8;
  const orbs = []; for (let k = 0; k < 5; k++) { const o = new THREE.Group(); o.add(new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), addMat('#e6f8ff', 1)), mkGlow('#7dd3fc', 3.2, 0.9)); o.visible = false; extra.add(o); orbs.push(o); }
  const trail = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 16 }, () => new THREE.Vector3())), new THREE.LineBasicMaterial({ color: new THREE.Color(p.ship.color), blending: THREE.AdditiveBlending, transparent: true, opacity: 0.7, depthWrite: false })); trail.frustumCulled = false;
  const rev = new THREE.Mesh(new THREE.RingGeometry(3.4, 3.9, 40, 1, 0, 0.01), new THREE.MeshBasicMaterial({ color: 0x3ddc97, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })); rev.rotation.x = -Math.PI / 2; rev.visible = false;
  const revBase = new THREE.Mesh(new THREE.RingGeometry(3.4, 3.55, 40), new THREE.MeshBasicMaterial({ color: 0x3ddc97, side: THREE.DoubleSide, transparent: true, opacity: 0.35 })); revBase.rotation.x = -Math.PI / 2; revBase.visible = false;
  extra.add(shield, shieldW, aura, aura2, cryo, od, rev, revBase);
  scene3.add(ship.group, wreck.group, extra); scene3.add(trail);
  extra.userData.trail = trail;
  e = { ship, wreck, extra, shield, shieldW, aura, aura2, cryo, od, orbs, trail, rev, revBase, bank: 0, pitch: 0, landed: false, revT: -1, lastFace: p.face, hullPrev: p.hull };
  W3.plr.set(p, e);
  return e;
}

/* ------------------------------------------------------------------ per-frame world update */
function worldTier(g) { return g.combo >= 50 ? 3 : g.combo >= 25 ? 2 : g.combo >= 10 ? 1 : 0; }
const MODE_PAL3 = { endless: ['#2c5cff', '#7a3cff', '#3a4fff'], blitz: ['#ff7a3d', '#ffb347', '#ff6a3d'], bossrush: ['#ff2e4d', '#ff8a3d', '#c01a3a'], hardcore: ['#ff2020', '#9b30ff', '#d01040'] };
const TIER_COL3 = ['', '#ff9a3d', '#ff6ad5', '#8ff0ff'];


/* graphics quality: manual (Settings) or automatic when the frame rate stays low */
function applyQuality3(dt) {
  W3.fpsAvg = W3.fpsAvg === undefined ? 60 : W3.fpsAvg + (1 / Math.max(dt, 0.001) - W3.fpsAvg) * Math.min(1, dt * 0.5);
  W3.lowT = (W3.lowT || 0) + (W3.fpsAvg < 26 && dt < 0.5 ? dt : -dt * 2); if (W3.lowT < 0) W3.lowT = 0;
  if (W3.lowT > 6 && profile.settings.quality !== 'low') { profile.settings.quality = 'low'; save(); W3.autoLow = true; if (G) pop(myPlayer().x, myPlayer().y - 60, 'LOW GRAPHICS ON', '#8fb4ff', 13); }
  const low = profile.settings.quality === 'low';
  if (W3.qLow === low) return;
  W3.qLow = low; R3.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
  for (const m of W3.monos) m.body.parent.visible = !low;
  for (const r of W3.rocks) r.visible = !low;
  W3.dust.visible = !low; W3.stars.visible = true;
  R3.setSize(glCv.clientWidth || 1, glCv.clientHeight || 1, false);
}

/* rocks next to the camera target sink low so they never hide the ship or the fight */
function updateRockFade(dt) {
  const me = myPlayer(); if (!me || !W3.asteroids) return;
  const cx = S3.cx || me.x, cy = S3.cy || me.y, act = W3.fadeAct || (W3.fadeAct = new Map());
  for (let gx = Math.floor((cx - 700) / ROCK_CELL); gx <= Math.floor((cx + 700) / ROCK_CELL); gx++) for (let gy = Math.floor((cy - 700) / ROCK_CELL); gy <= Math.floor((cy + 700) / ROCK_CELL); gy++) {
    const a = ROCK_GRID.get(gx * 1000 + gy); if (!a) continue;
    for (const k of a) { if (Math.hypot(k.x - cx, k.y - cy) < k.r + 360 && !act.has(k)) act.set(k, k.f === undefined ? 1 : k.f); }
  }
  const m4 = W3.m4r || (W3.m4r = new THREE.Matrix4()), q = W3.qr || (W3.qr = new THREE.Quaternion()), eu = W3.er || (W3.er = new THREE.Euler()), sc = W3.sr || (W3.sr = new THREE.Vector3()), ps = W3.pr || (W3.pr = new THREE.Vector3());
  for (const [k] of act) {
    const near = Math.hypot(k.x - cx, k.y - cy) < k.r + 360, tgt = near ? 0.3 : 1, f0 = k.f === undefined ? 1 : k.f;
    const f = f0 + (tgt - f0) * Math.min(1, dt * 5);
    k.f = f; const R = k.r * K3; eu.set(k.rx, k.ry, k.rz); q.setFromEuler(eu); sc.set(R * k.sx, R * k.sy * f, R * k.sz); ps.set(k.x * K3, R * 0.12 * f, k.y * K3);
    m4.compose(ps, q, sc); W3.asteroids.setMatrixAt(k.i, m4);
    if (!near && Math.abs(f - 1) < 0.01) act.delete(k);
  }
  W3.asteroids.instanceMatrix.needsUpdate = true;
}
function updateBeacon(g, tt) {
  const w = g.story && g.story.way;
  if (!W3.beacon) {
    const grp = new THREE.Group();
    const col = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 3.2, 90, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0x6fe6ff, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    col.position.y = 45; grp.add(col);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(9, 0.35, 8, 48), new THREE.MeshBasicMaterial({ color: 0x9ff2ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 1; grp.add(ring); grp.userData.ring = ring;
    const gl = mkGlow('#6fe6ff', 40, 0.7); gl.position.y = 3; grp.add(gl);
    grp.visible = false; scene3.add(grp); W3.beacon = grp;
  }
  const b = W3.beacon;
  b.visible = !!w;
  if (w) { b.position.set(w.x * K3, 0, w.y * K3); const k = 1 + 0.08 * Math.sin(tt * 3); b.userData.ring.scale.set(k, k, k); b.userData.ring.rotation.z = tt; }
}
function updateWorld(g, dt, tt) {
  applyQuality3(dt); updateRockFade(dt); updateBeacon(g, tt);
  if (!profile.camHint && !isTouch && g.introT > 3.6) { profile.camHint = true; save(); toast('Camera controls', 'Drag the mouse to turn the view, scroll to zoom, press C to reset.'); }
  const me = myPlayer(), K = K3;
  if (S3.g !== g) { S3.g = g; resetDynamic(); g.i3 = 0; W3.lastLevel = g.level; W3.lastBoss = 0; }
  if (!g.i3) { g.i3 = 1; g.introT = 0; W3.cam.tx = clamp(me.x * K, 40, AW - 40); W3.cam.tz = clamp(me.y * K, 28, AH - 28); W3.cam.zoom = 1; for (const p of g.players) p.invuln = Math.max(p.invuln, 3.2); }
  g.introT += Math.min(S3.rawDt || dt, 0.25);
  const intro = g.introT < 3.4;
  const pal = MODE_PAL3[g.mode] || MODE_PAL3.endless, tier = worldTier(g);
  W3.tier = tier;

  // floor + world react to combo tier
  const fm = W3.floorMat.uniforms;
  fm.uT.value = tt * (1 + tier * 0.7);
  const c1 = tier ? hexC(TIER_COL3[tier]) : hexC(pal[0]);
  fm.uCol.value.lerp(c1, Math.min(1, dt * 3)); fm.uCol2.value.lerp(hexC(pal[1]), Math.min(1, dt * 3));
  fm.uInt.value = lerpN(fm.uInt.value, 0.55 + tier * 0.14 + (g.freezeT > 0 ? 0.2 : 0), Math.min(1, dt * 3));
  for (const s of W3.nebula) s.material.color.lerp(hexC(pal[2]), Math.min(1, dt * 2));
  for (const py of W3.pylons) { py.cap.rotation.y += dt * (1 + tier); py.gl.material.opacity = 0.5 + 0.3 * Math.sin(tt * 3 + tier); py.cap.material.color.lerp(tier ? hexC(TIER_COL3[tier]) : hexC('#9fc0ff'), Math.min(1, dt * 4)); }
  W3.planetMesh.rotation.y += dt * 0.02;
  for (const m of W3.monos) { m.body.rotation.y += dt * 0.4; m.rg.scale.setScalar(1 + 0.08 * Math.sin(tt * 2 + m.ph)); }
  for (const r of W3.rocks) { r.rotation.x += r.userData.rx * dt; r.rotation.y += r.userData.ry * dt; r.position.y += Math.sin(tt * 0.5 + r.userData.bob) * dt * 0.3; }
  // dust streams faster as combo rises
  const dpos = W3.dust.geometry.attributes.position, spd = 1.5 + tier * 3 + (g.freezeT > 0 ? -1 : 0);
  for (let i = 0; i < dpos.count; i++) { let z = dpos.getZ(i) + spd * dt * (0.5 + (i % 5) * 0.25); if (z > 100) z -= 100; dpos.setZ(i, z); }
  W3.dust.position.set(W3.cam.tx - 75, 0, W3.cam.tz - 42);
  W3.sky.position.set(W3.cam.tx * 0.9 - 180, 0, W3.cam.tz * 0.9 - 112);
  dpos.needsUpdate = true;

  // nova shockwave across the floor
  if (g.novaFlash > 0.3 && !W3.novaOn) { W3.novaOn = true; W3.novaT = 0; W3.novaPos = [me.x * K, me.y * K]; W3.cam.punch = 1; ring3(me.x * K, me.y * K, '#e6d7ff', 55, 0.9, 0.5); flash3(me.x * K, me.y * K, 2, '#d8c4ff', 30, 0.6); }
  if (g.novaFlash <= 0) W3.novaOn = false;
  if (W3.novaT !== undefined && W3.novaT < 1.4) { W3.novaT += dt; fm.uNova.value.set(W3.novaPos[0] - AW / 2, W3.novaPos[1] - AH / 2, W3.novaT * 70, Math.max(0, 1 - W3.novaT / 1.4)); } else fm.uNova.value.w = 0;

  // level-up pillar
  if (g.level > (W3.lastLevel || 1)) { W3.lastLevel = g.level; const v = me; ring3(v.x * K, v.y * K, '#f2a43a', 18, 0.8); flash3(v.x * K, v.y * K, 4, '#ffd57a', 16, 0.7); W3.cam.punch = Math.max(W3.cam.punch, 0.5); }
  // boss entrance
  const bossN = g.enemies.reduce((n, e) => n + (e.type === 'boss' && !e.dead ? 1 : 0), 0);
  if (bossN > (W3.lastBoss || 0)) { W3.cam.punch = Math.max(W3.cam.punch, 1.2); for (const e of g.enemies) if (e.type === 'boss' && !W3.ents.has(e)) ring3(e.x * K, e.y * K, '#ff4458', 40, 1.0, 0.4); }
  W3.lastBoss = bossN;

  // players
  const ctr = [0, 0, 0];
  g.players.forEach((p, i) => {
    const e = updatePlayerEntry(p, i, g), alive = p.hull > 0 && !p.left;
    // drop-in during the intro
    const dropT = (g.introT - 0.5 - i * 0.22) / 1.3, dropping = dropT < 1;
    let y = 1.6 + Math.sin(tt * 2.4 + i) * 0.22;
    if (dropping) y += Math.pow(1 - easeOut(Math.max(0, dropT)), 2) * 55;
    if (!dropping && !e.landed) { e.landed = true; ring3(p.x * K, p.y * K, p.ship.color, 16, 0.7); flash3(p.x * K, p.y * K, 1, p.ship.color, 12, 0.5); debris3(p.x * K, p.y * K, 1, p.ship.color, 8, 7); W3.cam.punch = Math.max(W3.cam.punch, 0.35); sfx.dash && g.introT > 0.6 && sfx.dash(); }
    if (!e.landed && dropT < 0) { e.ship.group.visible = false; }
    // bank into turns, pitch with acceleration
    let df = p.face - e.lastFace; while (df > Math.PI) df -= TAU; while (df < -Math.PI) df += TAU; e.lastFace = p.face;
    const spd = Math.hypot(p.vx, p.vy), lat = clamp(-df / Math.max(dt, 0.001) * 0.16, -0.9, 0.9);
    e.bank = lerpN(e.bank, lat * Math.min(1, spd / 120), Math.min(1, dt * 9));
    e.pitch = lerpN(e.pitch, -clamp(spd / 700, 0, 0.25), Math.min(1, dt * 6));
    const sg = e.ship.group, wg = e.wreck.group;
    sg.visible = alive && (dropT >= 0 || e.landed);
    wg.visible = !alive && !p.left;
    sg.rotation.order = 'YXZ'; sg.rotation.set(e.bank, -p.face, e.pitch + (dropping ? 0.5 * (1 - ease(dropT)) : 0));
    sg.position.set(p.x * K, y, p.y * K);
    const stretch = p.dashT > 0 ? 1.35 : 1; sg.scale.set(K * SHIP_S * stretch, K * SHIP_S, K * SHIP_S * (p.dashT > 0 ? 0.8 : 1));
    // blink while invulnerable
    if (p.invuln > 0 && p.dashT <= 0 && !intro && Math.floor(p.invuln * 16) % 2 === 0) sg.visible = false;
    // engine flames
    const thrust = clamp(spd / 260, 0.2, 1) + (p.dashT > 0 ? 0.9 : 0) + (dropping ? 1.4 : 0);
    for (const f of e.ship.flames) {
      const len = (6 + thrust * 15) * (0.82 + 0.18 * Math.sin(tt * 38 + f.ph));
      f.fl.scale.set(len, 1, 1); f.core.scale.set(len * 0.55, 0.5, 0.5); f.gl.material.opacity = 0.5 + thrust * 0.3; f.gl.scale.setScalar(6 + thrust * 6);
    }
    if (e.ship.ring) { e.ship.ring.rotation.z += dt * 0.7; e.ship.orbs.forEach((o, k) => { const a = tt * 1.6 + (k / 3) * TAU; o.position.set(-2 + Math.cos(a) * (p.ship.model.ring), 0.4, Math.sin(a) * p.ship.model.ring); }); }
    if (e.ship.halo) e.ship.halo.material.opacity = 0.35 + 0.15 * Math.sin(tt * 3);
    // wreck drifts and sparks
    if (!alive && !p.left) { wg.position.set(p.x * K, 0.9 + Math.sin(tt * 1.4 + i) * 0.35, p.y * K); wg.rotation.set(0.4 + Math.sin(tt) * 0.1, tt * 0.5, 0.5); wg.scale.setScalar(K * SHIP_S); if (Math.random() < dt * 8) burstP(p.x, p.y, '#ff8a3d', 1, 40, 1.6); }
    if (p.hull < e.hullPrev && p.hull > 0) { flash3(p.x * K, p.y * K, 2, '#ff5d73', 11, 0.3); debris3(p.x * K, p.y * K, 1.5, '#ff5d73', 5, 6); }
    if (p.hull <= 0 && e.hullPrev > 0) { flash3(p.x * K, p.y * K, 2, p.ship.color, 26, 0.7); ring3(p.x * K, p.y * K, '#ff5d73', 24, 0.8); debris3(p.x * K, p.y * K, 1.5, p.ship.color, 22, 12); }
    if (p.hull > 0 && e.hullPrev <= 0) { ring3(p.x * K, p.y * K, '#3ddc97', 22, 0.9); flash3(p.x * K, p.y * K, 3, '#9bffd0', 20, 0.7); }
    e.hullPrev = p.hull;
    // overlays on this ship
    e.extra.position.set(p.x * K, y, p.y * K);
    e.shield.visible = e.shieldW.visible = !!p.shield && alive; e.shield.rotation.y = tt; e.shieldW.rotation.y = -tt * 0.8; e.shield.scale.setScalar(1 + Math.sin(tt * 4) * 0.03);
    e.od.material.opacity = p.overdriveT > 0 ? 0.55 + 0.2 * Math.sin(tt * 14) : 0; e.od.visible = alive;
    const A = tier && alive ? 0.7 : 0; e.aura.material.opacity = lerpN(e.aura.material.opacity, A, Math.min(1, dt * 5)); e.aura2.material.opacity = e.aura.material.opacity * 0.6;
    if (tier) { e.aura.material.color.set(TIER_COL3[tier]); e.aura2.material.color.set(TIER_COL3[tier]); }
    e.aura.rotation.z = tt * 2; e.aura2.rotation.z = -tt * 1.4; e.aura.position.y = -0.8; e.aura2.position.y = -0.8; e.aura.scale.setScalar(1 + Math.sin(tt * 6) * 0.05);
    const cr = p.mods.cryo; e.cryo.visible = cr > 0 && alive; if (cr > 0) { const R = (90 + cr * 30) * K; e.cryo.scale.setScalar(R); e.cryo.position.y = -y + 0.15; }
    const no = alive ? Math.min(5, p.mods.orbitals || 0) : 0;
    e.orbs.forEach((o, k) => { o.visible = k < no; if (k < no) { const a = p.orbitA + (k / no) * TAU; o.position.set(Math.cos(a) * 4.8, 0, Math.sin(a) * 4.8); } });
    // revive progress ring
    const wr = !alive && !p.left;
    e.rev.visible = e.revBase.visible = wr; if (wr) { e.rev.position.set(0, -y + 0.35, 0); e.revBase.position.copy(e.rev.position); const prog = clamp(p.reviveT / 2, 0.001, 1); if (Math.abs(prog - (e.revT || 0)) > 0.01) { e.revT = prog; e.rev.geometry.dispose(); e.rev.geometry = new THREE.RingGeometry(3.4, 3.9, 40, 1, Math.PI / 2, -TAU * prog); } }
    // ribbon trail behind the ship
    const tp = e.trail.geometry.attributes.position;
    for (let k = 0; k < 16; k++) { const t = p.trail[Math.max(0, p.trail.length - 16 + k)]; if (t && alive) tp.setXYZ(k, t.x * K, y - 0.2, t.y * K); else tp.setXYZ(k, p.x * K, -20, p.y * K); }
    tp.needsUpdate = true; e.trail.material.opacity = p.dashT > 0 ? 1 : 0.45; e.trail.material.color.set(p.overdriveT > 0 ? '#c084fc' : (p.tint || p.ship.color));
    if (alive) { ctr[0] += p.x; ctr[1] += p.y; ctr[2]++; }
  });
  if (!ctr[2] || (g.net && me.hull > 0)) { ctr[0] = me.x; ctr[1] = me.y; ctr[2] = 1; }
  S3.cx = ctr[0] / ctr[2]; S3.cy = ctr[1] / ctr[2];
  let spread = 0; if (!g.net) { const al = g.players.filter((q) => q.hull > 0 && !q.left); for (let a = 0; a < al.length; a++) for (let b = a + 1; b < al.length; b++) spread = Math.max(spread, Math.hypot(al[a].x - al[b].x, al[a].y - al[b].y)); }
  S3.spread = spread;

  syncEnemies3(g, dt, tt);
  syncProjectiles3(g, dt, tt);
  syncItems3(g, dt, tt);
  syncFx3(g, dt, tt);
}

function burstP(x, y, color, n, speed, size) { if (G && G.parts.length < 700) for (let i = 0; i < n; i++) { const a = Math.random() * TAU; G.parts.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: 0.4, max: 0.6, size, color }); } }

function syncEnemies3(g, dt, tt) {
  const K = K3, seen = new Set(), frozen = g.freezeT > 0;
  let teleI = 0;
  for (const e of g.enemies) {
    if (e.dead) continue;
    seen.add(e);
    let ent = W3.ents.get(e);
    if (!ent) { ent = buildEnemy(e.type, e.r); ent.phase = Math.random() * 6; W3.ents.set(e, ent); scene3.add(ent.grp); if (e.elite) { ent.eliteRing = new THREE.Mesh(new THREE.TorusGeometry(e.r + 7, 0.9, 6, 28), addMat('#ffd95e', 0.9)); ent.eliteRing.rotation.x = Math.PI / 2; ent.grp.add(ent.eliteRing); } }
    ent.last = [e.x, e.y, e.r, e.type];
    const grp = ent.grp, r = e.r, h = r * 0.55 + 4 + Math.sin(tt * 2 + ent.phase) * 1.6;
    grp.position.set(e.x * K, h * K, e.y * K);
    const tele = e.tele > 0 ? clamp(1 - e.tele / Math.max(0.1, e.tele0 || 0.8), 0, 1) : 1;
    grp.scale.setScalar(K * ENEMY_S * (0.2 + 0.8 * easeOut(tele)));
    const spinSpd = (ent.slow || 1) * 2.2;
    if (ent.face) { grp.rotation.set(0, -(e.face || 0), 0); }
    else for (const s of ent.spin) { s.rotation.y = (e.spin || 0) * spinSpd * 0.45 * (ent.slow ? 1 : 1.4); }
    if (e.type === 'drone' || e.type === 'splitlet') { grp.rotation.x = Math.sin(tt * 3 + ent.phase) * 0.2; grp.rotation.z = Math.cos(tt * 2.5 + ent.phase) * 0.2; }
    if (e.type === 'dasher') { grp.rotation.z = Math.sin(tt * 18 + ent.phase) * (e.st === 'wind' ? 0.25 : 0.05); }
    const f = clamp((e.flash || 0) / 0.12, 0, 1);
    for (const m of ent.mats) { m.emissiveIntensity = f > 0 ? 0.35 + f * 2.6 : (frozen ? 0.6 : 0.35); if (f > 0) m.emissive.set('#ffffff'); else if (frozen) m.emissive.set('#8fd0ff'); else m.emissive.copy(m.color); }
    if (e.type === 'boss') {
      ent.arm.rotation.y = (e.spin || 0) * 0.35; ent.ring1.rotation.z = tt * 0.9; ent.ring2.rotation.x = Math.PI / 2 + Math.sin(tt) * 0.4; ent.ring2.rotation.y = tt * 1.2;
      const p2 = e.phase === 2, pulse = 0.8 + 0.2 * Math.sin(tt * (p2 ? 11 : 5));
      ent.coreGlow.material.color.set(p2 ? '#ff7a45' : '#ff4458'); ent.coreGlow.scale.setScalar(r * 5.5 * pulse); grp.position.y = (r * 0.7 + 6) * K;
      grp.rotation.z = Math.sin(tt * 0.8) * 0.06;
    }
    if (ent.charge) { const ch = e.fire !== undefined && e.fire < 0.45; ent.charge.scale.setScalar(ch ? 1.8 : 1); ent.charge.material.color.set(ch ? '#ffffff' : '#c9a8ff'); }
    if (ent.blink) { const on = e.armed ? Math.sin(tt * 28) > 0 : Math.sin(tt * 5) > 0.6; ent.blink.material.color.set(on ? '#ff4040' : '#5a1818'); }
    if (ent.eliteRing) ent.eliteRing.rotation.z = tt * 1.5;
    if (e.guard && !ent.guardRing) {
      const gr = new THREE.Group();
      const r1 = new THREE.Mesh(new THREE.TorusGeometry(e.r + 11, 1.1, 5, 6), addMat('#ff9a2e', 0.95)), r2 = new THREE.Mesh(new THREE.TorusGeometry(e.r + 17, 0.5, 5, 6), addMat('#ffd27a', 0.6));
      r1.rotation.x = r2.rotation.x = Math.PI / 2; gr.add(r1, r2);
      const gl = mkGlow('#ff9a2e', (e.r + 24) * 2, 0.35); gr.add(gl); ent.guardRing = gr; ent.guardParts = [r1, r2, gl]; grp.add(gr);
    } else if (!e.guard && ent.guardRing) { grp.remove(ent.guardRing); ent.guardRing = null; }
    if (ent.guardRing) {
      ent.guardParts[0].rotation.z = tt * 0.6; ent.guardParts[1].rotation.z = -tt * 0.9;
      ent.guardParts[2].material.opacity = 0.25 + 0.15 * Math.sin(tt * 2.5 + ent.phase);
      for (const m of ent.mats) { m.emissive.set('#ff8a1e'); m.emissiveIntensity = 0.5 + 0.2 * Math.sin(tt * 2.5 + ent.phase); }
      grp.scale.multiplyScalar(1.18);
    }
    if (e.type === 'dasher' && e.st === 'wind' && teleI < W3.tele.length) {
      const l = W3.tele[teleI++], a = e.ang || 0, pos = l.geometry.attributes.position;
      pos.setXYZ(0, e.x * K, 1, e.y * K); pos.setXYZ(1, (e.x + Math.cos(a) * 520) * K, 1, (e.y + Math.sin(a) * 520) * K); pos.needsUpdate = true; l.visible = true; l.material.opacity = 0.5 + 0.4 * Math.sin(tt * 30);
    }
  }
  for (let i = teleI; i < W3.tele.length; i++) W3.tele[i].visible = false;
  // mines armed zones are drawn as flat rings through the ring pool (see syncFx3); enemies that vanished explode
  for (const [e, ent] of W3.ents) {
    if (seen.has(e)) continue;
    W3.ents.delete(e); scene3.remove(ent.grp);
    if (g.active || g.introT > 0) {
      const [x, y, r, type] = ent.last || [0, 0, 10, 'drone'], col = (ENEMY[type] || ENEMY.drone).color, big = type === 'boss';
      const X = x * K, Z = y * K;
      flash3(X, Z, 1.5, col, big ? 22 : 3 + r * 0.35, big ? 0.9 : 0.4);
      debris3(X, Z, 1.2, col, big ? 40 : 6 + (r > 14 ? 4 : 0), big ? 16 : 9);
      ring3(X, Z, col, big ? 40 : 4 + r * 0.25, big ? 0.9 : 0.4, 0.3);
      if (big) W3.cam.punch = Math.max(W3.cam.punch, 1.4);
    }
    ent.grp.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  }
}

function setInst(mesh, i, x, y, z, sx, sy, sz, ry) {
  const d = W3.dummy; d.position.set(x, y, z); d.rotation.set(0, ry || 0, 0); d.scale.set(sx, sy, sz); d.updateMatrix(); mesh.setMatrixAt(i, d.matrix);
}
function syncProjectiles3(g, dt, tt) {
  const K = K3;
  let n = 0;
  for (const b of g.bullets) { if (n >= 160) break; const ry = -Math.atan2(b.vy, b.vx); setInst(W3.pb, n, b.x * K, 1.6, b.y * K, 3.0, 0.5, 0.5, ry); setInst(W3.pbH, n, b.x * K, 1.6, b.y * K, 4.6, 1.4, 1.4, ry); n++; }
  W3.pb.count = W3.pbH.count = n; W3.pb.instanceMatrix.needsUpdate = W3.pbH.instanceMatrix.needsUpdate = true;
  n = 0;
  for (const b of g.ebullets) { if (n >= 260) break; const r = b.r * K * 1.15, pulse = 1 + 0.12 * Math.sin(tt * 18 + n); setInst(W3.eb, n, b.x * K, 1.4, b.y * K, r * 1.2, r * 1.2, r * 1.2, 0); setInst(W3.ebH, n, b.x * K, 1.4, b.y * K, r * 3.2 * pulse, r * 3.2 * pulse, r * 3.2 * pulse, 0); n++; }
  W3.eb.count = W3.ebH.count = n; W3.eb.instanceMatrix.needsUpdate = W3.ebH.instanceMatrix.needsUpdate = true;
  let no = 0, ns = 0;
  for (const o of g.orbs) {
    if (o.life < 3 && Math.floor(o.life * 7) % 2 === 0) continue;
    const bob = 1.1 + Math.sin(o.pulse) * 0.35;
    if (o.shard) { if (ns >= 120) continue; setInst(W3.shard, ns, o.x * K, bob + 0.5, o.y * K, 1.0, 1.0, 1.0, tt * 2.4 + ns); setInst(W3.shardH, ns, o.x * K, bob + 0.5, o.y * K, 2.6, 2.6, 2.6, 0); ns++; }
    else { if (no >= 220) continue; const rr = 0.62 + Math.sin(o.pulse) * 0.08; setInst(W3.orb, no, o.x * K, bob, o.y * K, rr, rr, rr, 0); setInst(W3.orbH, no, o.x * K, bob, o.y * K, rr * 2.7, rr * 2.7, rr * 2.7, 0); no++; }
  }
  W3.orb.count = W3.orbH.count = no; W3.shard.count = W3.shardH.count = ns;
  for (const m of [W3.orb, W3.orbH, W3.shard, W3.shardH]) m.instanceMatrix.needsUpdate = true;
}

function itemKey(kind, o) { return o; }
function syncItems3(g, dt, tt) {
  const K = K3, seen = new Set();
  const touch = (o, kind) => {
    seen.add(o);
    let it = W3.items.get(o);
    if (!it) {
      const grp = new THREE.Group();
      if (kind === 'pu') {
        const info = PICKUPS.find((x) => x.id === o.type) || PICKUPS[0];
        const hx = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.8, 6), stdMat(info.color, 0.8)); const rg = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.1, 6, 32), addMat(info.color, 0.9)); rg.rotation.x = Math.PI / 2;
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.9, 8, 10, 1, true), addMat(info.color, 0.13)); beam.position.y = 4; const gl = mkGlow(info.color, 7, 0.8);
        grp.add(hx, rg, beam, gl); it = { grp, hx, rg, beam, gl, kind, spin: 0 };
      } else {
        const box = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.8, 2.0), stdMat('#7a4a14', 0.3)); const lid = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.7, 2.2), stdMat('#f6c668', 0.6)); lid.position.y = 1.2;
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.2, 2.3), stdMat('#fff0b0', 0.9)); const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 1.2, 10, 10, 1, true), addMat('#f2a43a', 0.15)); beam.position.y = 5; const gl = mkGlow('#f2a43a', 10, 0.8);
        grp.add(box, lid, band, beam, gl); it = { grp, beam, gl, kind, spin: 0 };
      }
      scene3.add(grp); W3.items.set(o, it);
    }
    const blink = o.life < 4 && Math.floor(o.life * 7) % 2 === 0;
    it.grp.visible = !blink; it.spin += dt;
    const y = 1.6 + Math.sin(o.pulse) * 0.5;
    it.grp.position.set(o.x * K, y, o.y * K);
    if (kind === 'pu') { it.hx.rotation.y = it.spin * 2; it.rg.rotation.z = it.spin * 1.4; it.beam.scale.set(1 + Math.sin(tt * 4) * 0.1, 1, 1 + Math.sin(tt * 4) * 0.1); }
    else { it.grp.rotation.y = Math.sin(tt) * 0.4; it.beam.rotation.y = tt; const big = o.out ? 1.9 : 1; it.grp.scale.setScalar(big); if (o.out) it.beam.scale.set(1.6, 2.4, 1.6); }
  };
  for (const u of g.powerups) touch(u, 'pu');
  for (const c of g.chests) touch(c, 'ch');
  for (const [o, it] of W3.items) if (!seen.has(o)) { W3.items.delete(o); disposeGroup(it.grp); }
}

function syncFx3(g, dt, tt) {
  const K = K3;
  // shockwave rings from the sim plus 3D-only rings
  let ri = 0;
  const useRing = (x, z, color, rad, a, y, w) => { if (ri >= W3.rings.length) return; const m = W3.rings[ri++]; m.visible = true; m.position.set(x, y, z); m.scale.setScalar(Math.max(0.01, rad)); m.geometry = W3.ringGeos[rad < 8 ? 0 : rad < 20 ? 1 : rad < 40 ? 2 : 3]; m.material.color.set(color); m.material.opacity = clamp(a, 0, 1); };
  for (const r of g.rings) useRing(r.x * K, r.y * K, r.color, r.r * K, r.a, 0.35, r.w);
  if (W3.extraRings) for (let i = W3.extraRings.length - 1; i >= 0; i--) { const r = W3.extraRings[i]; r.t += dt; const k = r.t / r.life; if (k >= 1) { W3.extraRings.splice(i, 1); continue; } useRing(r.x, r.z, r.color, r.rad * easeOut(k), 1 - k, r.y); }
  // armed mines show their blast zone
  for (const e of g.enemies) if (e.type === 'mine' && e.armed && !e.dead) useRing(e.x * K, e.y * K, '#ff3b3b', 8.8, 0.35 + 0.3 * Math.sin(tt * 20), 0.25);
  for (; ri < W3.rings.length; ri++) W3.rings[ri].visible = false;
  // tesla bolts
  g.bolts.forEach((b, i) => {
    const l = W3.bolts[i]; if (!l) return; const pos = l.geometry.attributes.position;
    for (let k = 0; k < 8; k++) { const t = k / 7, j = k === 0 || k === 7 ? 0 : 1.2; pos.setXYZ(k, lerpN(b.x1, b.x2, t) * K + (Math.random() - 0.5) * j, 2 + (Math.random() - 0.5) * j, lerpN(b.y1, b.y2, t) * K + (Math.random() - 0.5) * j); }
    pos.needsUpdate = true; l.visible = true; l.material.opacity = clamp(b.life / 0.14, 0.2, 1);
  });
  for (let i = g.bolts.length; i < W3.bolts.length; i++) W3.bolts[i].visible = false;
  // squad link beams
  let bi = 0;
  if (g.link) { const al = g.players.filter((p) => p.hull > 0 && !p.left); for (let i = 0; i < al.length; i++) for (let j = i + 1; j < al.length; j++) if (Math.hypot(al[i].x - al[j].x, al[i].y - al[j].y) < 190 && bi < W3.beams.length) { const l = W3.beams[bi++], pos = l.geometry.attributes.position; pos.setXYZ(0, al[i].x * K, 1.6, al[i].y * K); pos.setXYZ(1, al[j].x * K, 1.6, al[j].y * K); pos.needsUpdate = true; l.visible = true; l.material.opacity = 0.55 + 0.3 * Math.sin(tt * 8); } }
  for (; bi < W3.beams.length; bi++) W3.beams[bi].visible = false;
  // flashes
  for (const f of W3.flashes) if (f.on) { f.t += dt; const k = f.t / f.dur; if (k >= 1) { f.on = false; f.s.visible = false; continue; } f.s.scale.setScalar(f.size * (0.4 + easeOut(k) * 1.3)); f.s.material.opacity = 1 - k; }
  // debris with gravity
  let di = 0;
  for (let i = W3.debrisList.length - 1; i >= 0; i--) {
    const d = W3.debrisList[i]; d.life -= dt; if (d.life <= 0) { W3.debrisList.splice(i, 1); continue; }
    d.vy -= 22 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; if (d.y < 0.2) { d.y = 0.2; d.vy *= -0.35; d.vx *= 0.7; d.vz *= 0.7; }
    d.rx += d.sx * dt; d.ry += d.sy * dt;
  }
  for (const d of W3.debrisList) { if (di >= 420) break; const dd = W3.dummy, s = d.size * clamp(d.life / 0.5, 0, 1); dd.position.set(d.x, d.y, d.z); dd.rotation.set(d.rx, d.ry, 0); dd.scale.set(s, s, s); dd.updateMatrix(); W3.debris.setMatrixAt(di, dd.matrix); W3.col.set(d.color); W3.debris.setColorAt(di, W3.col); di++; }
  W3.debris.count = di; W3.debris.instanceMatrix.needsUpdate = true; if (W3.debris.instanceColor) W3.debris.instanceColor.needsUpdate = true;
  // sim particles -> points, given height and a little gravity of their own
  let pn = 0; const pos = W3.pPos, col = W3.pCol, sz = W3.pSize, al = W3.pAlpha, c = W3.col;
  for (const q of g.parts) {
    if (pn >= 1400) break;
    if (q.h === undefined) { q.h = 1 + Math.random() * 3; q.vh = (Math.random() - 0.3) * 14; }
    q.vh -= 18 * dt; q.h = Math.max(0.2, q.h + q.vh * dt); if (q.h <= 0.2) q.vh = Math.abs(q.vh) * 0.3;
    pos[pn * 3] = q.x * K; pos[pn * 3 + 1] = q.h; pos[pn * 3 + 2] = q.y * K;
    c.set(q.color); col[pn * 3] = c.r; col[pn * 3 + 1] = c.g; col[pn * 3 + 2] = c.b;
    sz[pn] = q.size * 0.55; al[pn] = clamp(q.life / q.max, 0, 1); pn++;
  }
  W3.pGeo.setDrawRange(0, pn);
  for (const k of ['position', 'color', 'size', 'alpha']) W3.pGeo.attributes[k].needsUpdate = true;
}

/* ------------------------------------------------------------------ camera */
function updateCamera(g, dt, tt) {
  const C = W3.cam, K = K3, me = myPlayer();
  const cine = profile.settings.cam !== 'top';
  const zt = 1 + clamp(((S3.spread || 0) - 520) / 900, 0, 0.75);
  C.zoom = lerpN(C.zoom || 1, zt, Math.min(1, dt * 2.5));
  C.uz = lerpN(C.uz || 1, S3.zoomU || 1, Math.min(1, dt * 8)); C.yaw = lerpN(C.yaw || 0, S3.yaw || 0, Math.min(1, dt * 10)); C.pit = lerpN(C.pit || 0, S3.pitch || 0, Math.min(1, dt * 10));
  const ZZ = C.zoom * C.uz, H0 = cine ? 60 : 82, D0 = cine ? 41 : 12, dist0 = Math.hypot(H0, D0), th = clamp(Math.atan2(H0, D0) + C.pit, 0.22, 1.5);
  const H = dist0 * Math.sin(th) * ZZ, D = dist0 * Math.cos(th) * ZZ;
  if (scene3.fog) scene3.fog.density = 0.0042 / Math.max(1, ZZ);
  const ttx = clamp((S3.cx || WW / 2) * K, 40, AW - 40), ttz = clamp((S3.cy || WH / 2) * K, 28, AH - 28);
  C.tx = lerpN(C.tx, ttx, Math.min(1, dt * 6)); C.tz = lerpN(C.tz, ttz, Math.min(1, dt * 6));
  C.punch = Math.max(0, C.punch - dt * 2.2);
  const dashK = g.players.some((p) => p.local && p.dashT > 0) ? 1 : 0;
  C.fov = lerpN(C.fov, 46 + dashK * 9 + C.punch * 5 + (W3.lastBoss ? 2 : 0), Math.min(1, dt * 8));
  const lead = [me.vx * K * 0.18, me.vy * K * 0.18];
  let px = C.tx + lead[0] * 0.3 + Math.sin(C.yaw) * D, py = H + C.punch * 5 + (W3.lastBoss ? 6 : 0), pz = C.tz + Math.cos(C.yaw) * D;
  let lx = C.tx, ly = 0, lz = C.tz - 2 * Math.cos(C.yaw); lx += 2 * Math.sin(C.yaw) * -1;
  // cinematic intro: swoop in from the side and low, then settle behind the play field
  if (g.introT < 3.4) {
    const u = ease(g.introT / 3.0), a = (1 - u) * 1.35;
    const sx = C.tx + Math.sin(a) * 78 * (1 - u * 0.2), sz = C.tz + Math.cos(a) * 64 + 10, sy = lerpN(12, 0, u) + Math.sin(u * Math.PI) * 26;
    px = lerpN(sx, px, u * u); pz = lerpN(sz, pz, u * u); py = lerpN(sy + 8, py, u);
    lx = lerpN(C.tx, lx, u); ly = lerpN(5, 0, u);
  }
  const sh = g.shake > 0 && profile.settings.shake ? g.shake * 0.03 : 0;
  cam3.position.set(px + (Math.random() - 0.5) * sh, py + (Math.random() - 0.5) * sh, pz + (Math.random() - 0.5) * sh);
  cam3.lookAt(lx, ly, lz);
  C.roll = lerpN(C.roll, -clamp(me.vx * K * 0.012, -0.05, 0.05), Math.min(1, dt * 4)); cam3.rotateZ(C.roll);
  if (Math.abs(cam3.fov - C.fov) > 0.01) { cam3.fov = C.fov; cam3.updateProjectionMatrix(); }
}

/* ------------------------------------------------------------------ overlay (labels, hp bars, screen effects) */
function proj3(x, y, h) {
  const v = W3.v.set(x * K3, h, y * K3).project(cam3);
  return [(v.x * 0.5 + 0.5) * GW, (-v.y * 0.5 + 0.5) * GH, v.z];
}
S3.unproject = function (nx, ny) {
  if (!cam3) return [nx * GW, ny * GH];
  const v = new THREE.Vector3(nx * 2 - 1, -(ny * 2 - 1), 0.5).unproject(cam3), dir = v.sub(cam3.position).normalize();
  const t = -cam3.position.y / dir.y;
  return [clamp((cam3.position.x + dir.x * t) / K3, 0, WW), clamp((cam3.position.z + dir.z * t) / K3, 0, WH)];
};
S3.setPtr = (e) => { const r = glCv.getBoundingClientRect(); const p = S3.unproject((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); ptr.x = p[0]; ptr.y = p[1]; };

function drawOverlay3(g, now, tt) {
  const c = cx, me = myPlayer();
  c.setTransform(DPR, 0, 0, DPR, 0, 0); c.clearRect(0, 0, GW, GH); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
  // name tags
  if (g.nameTags) {
    c.font = '700 11px system-ui, sans-serif';
    for (const p of g.players) {
      if (p.hull <= 0 || p.left) continue;
      const [x, y] = proj3(p.x, p.y, 4.5), label = p.name.replace('Pilot ', 'P') + (g.net && p === me ? ' (you)' : '');
      c.fillStyle = 'rgba(4,6,12,0.75)'; c.fillText(label, x + 0.8, y + 0.8); c.fillStyle = p.col; c.fillText(label, x, y);
    }
  }
  for (const p of g.players) if (p.hull <= 0 && !p.left) { const [x, y] = proj3(p.x, p.y, 4); c.font = '800 11px system-ui'; c.fillStyle = '#3ddc97'; c.fillText('REVIVE', x, y); }
  // enemy health bars
  for (const e of g.enemies) {
    if (e.dead || e.type === 'boss' || !(e.maxHp > 1) || e.tele > 0) continue;
    const [x, y] = proj3(e.x, e.y, e.r * K3 * 0.5 + 0.2); const w = e.r * 2.2, yy = y + e.r * 0.9 + 6;
    c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(x - w / 2, yy, w, 3.2); c.fillStyle = e.guard ? '#ff9a2e' : e.elite ? '#ffd95e' : '#ff6a78'; c.fillRect(x - w / 2, yy, w * clamp(e.hp / e.maxHp, 0, 1), 3.2);
  }
  // pickup letters
  c.font = '800 13px system-ui'; c.textBaseline = 'middle';
  for (const u of g.powerups) { const [x, y] = proj3(u.x, u.y, 4.2); const info = PICKUPS.find((q) => q.id === u.type) || PICKUPS[0]; c.fillStyle = info.color; c.fillText(POWER_GLYPH[u.type], x, y); }
  c.textBaseline = 'alphabetic';
  // floating text
  for (const q of g.pops) {
    const [x, y] = proj3(q.x, q.y, 3);
    c.globalAlpha = clamp(q.life * 1.5, 0, 1); c.font = `800 ${q.size}px system-ui, "Segoe UI", sans-serif`;
    c.lineWidth = 3.5; c.strokeStyle = 'rgba(4,6,12,0.85)'; c.strokeText(q.text, x, y); c.fillStyle = q.color; c.fillText(q.text, x, y);
  }
  c.globalAlpha = 1;
  c.drawImage(vignette, 0, 0, GW, GH);
  if (g.freezeT > 0) { c.fillStyle = 'rgba(90,170,255,0.08)'; c.fillRect(0, 0, GW, GH); }
  if (g.novaFlash > 0) { c.fillStyle = `rgba(230,215,255,${(g.novaFlash / 0.35) * 0.35})`; c.fillRect(0, 0, GW, GH); }
  if (g.active && me.hull === 1 && me.maxHull > 1) {
    const a = 0.12 + 0.08 * Math.sin(tt * 6), gr = c.createRadialGradient(GW / 2, GH / 2, GH * 0.4, GW / 2, GH / 2, GH * 0.95);
    gr.addColorStop(0, 'rgba(255,40,60,0)'); gr.addColorStop(1, `rgba(255,40,60,${a})`); c.fillStyle = gr; c.fillRect(0, 0, GW, GH);
  }
  if (g.best > 0 && g.active) { const pct = clamp(g.score / g.best, 0, 1); c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(0, GH - 3, GW, 3); c.fillStyle = g.score > g.best ? '#f2a43a' : 'rgba(63,208,192,0.8)'; c.fillRect(0, GH - 3, GW * pct, 3); }
  drawMarkers(c, g, (x, y) => proj3(x, y, 1.5));
  drawMinimap(c, g, W3.cam.tx / K3, W3.cam.tz / K3, (W3.cam.zoom || 1));
  // cinematic intro: fade up from black, letterbox bars, mode title
  const it = g.introT;
  if (it < 3.6) {
    const bar = (1 - ease((it - 2.4) / 1.0)) * GH * 0.11, fade = 1 - ease(it / 0.9);
    c.fillStyle = '#000'; c.fillRect(0, 0, GW, bar); c.fillRect(0, GH - bar, GW, bar);
    if (fade > 0) { c.globalAlpha = fade; c.fillRect(0, 0, GW, GH); c.globalAlpha = 1; }
    const ta = ease((it - 0.5) / 0.5) * (1 - ease((it - 2.7) / 0.7));
    if (ta > 0) {
      c.save(); c.globalAlpha = ta; c.translate(GW / 2, GH * 0.4); const sc = 1 + (1 - ease((it - 0.5) / 0.9)) * 0.25; c.scale(sc, sc);
      c.font = '800 54px system-ui, "Segoe UI", sans-serif'; c.fillStyle = '#e9e6de'; c.shadowColor = 'rgba(242,164,58,0.7)'; c.shadowBlur = 24; c.fillText((g.modeName || 'SORTIE').toUpperCase(), 0, 0);
      c.shadowBlur = 0; c.font = '700 15px ui-monospace, monospace'; c.fillStyle = '#f2a43a'; c.fillText(g.multi ? (g.net ? 'ONLINE SQUAD DEPLOYING' : 'SQUAD DEPLOYING') : 'DEPLOYING', 0, 34);
      c.restore();
    }
    const go = (it - 2.9) / 0.6;
    if (go > 0 && go < 1) { c.save(); c.globalAlpha = 1 - go; c.translate(GW / 2, GH / 2); c.scale(1 + go * 1.2, 1 + go * 1.2); c.font = '900 72px system-ui'; c.fillStyle = '#f2a43a'; c.fillText('GO', 0, 0); c.restore(); }
    stageEl.classList.toggle('intro', it < 3.0);
  } else if (stageEl.classList.contains('intro')) stageEl.classList.remove('intro');
}
const stageEl = $('#stage');

function drawGame3D(now) {
  const g = G;
  const tt = now / 1000, raw = (now - (S3.last || now)) / 1000, dt = clamp(raw, 0, 0.05); S3.rawDt = raw; S3.last = now;
  const w = stageEl.clientWidth, h = stageEl.clientHeight;
  if (w !== S3.w || h !== S3.h) { S3.w = w; S3.h = h; R3.setSize(w, h, false); cam3.aspect = w / h; cam3.updateProjectionMatrix(); W3.points.material.uniforms.uScale.value = h * 0.62; }
  updateWorld(g, dt, tt);
  updateCamera(g, dt, tt);
  R3.render(scene3, cam3);
  drawOverlay3(g, now, tt);
}

/* ------------------------------------------------------------------ hangar turntable (Deploy page) */
function paintHangar3d(target, ship, t) {
  if (!enabled3d()) return false;
  try {
    if (!W3.hg) {
      const cvs = document.createElement('canvas'); cvs.width = 440; cvs.height = 260;
      const r = new THREE.WebGLRenderer({ canvas: cvs, antialias: true, alpha: true, preserveDrawingBuffer: false }); r.setPixelRatio(1); r.setSize(440, 260, false); r.setClearColor(0x000000, 0);
      const sc = new THREE.Scene(); const cm = new THREE.PerspectiveCamera(34, 440 / 260, 0.1, 100); cm.position.set(0, 5.2, 11.5); cm.lookAt(0, 0.2, 0);
      sc.add(new THREE.AmbientLight(0x8fa2d8, 0.9)); const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(-6, 9, 8); sc.add(key);
      const rimL = new THREE.PointLight(0xffffff, 2.2, 40); rimL.position.set(7, 3, -6); sc.add(rimL);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.8, 0.5, 40), new THREE.MeshStandardMaterial({ color: 0x151a28, metalness: 0.7, roughness: 0.4 })); pad.position.y = -2.2; sc.add(pad);
      const padRing = new THREE.Mesh(new THREE.TorusGeometry(6.0, 0.08, 6, 60), addMat('#ffffff', 0.9)); padRing.rotation.x = Math.PI / 2; padRing.position.y = -1.9; sc.add(padRing);
      const padRing2 = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.05, 6, 60), addMat('#ffffff', 0.5)); padRing2.rotation.x = Math.PI / 2; padRing2.position.y = -1.9; sc.add(padRing2);
      const beams = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 6, 9, 40, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); beams.position.y = 2.4; sc.add(beams);
      const sparks = []; for (let i = 0; i < 40; i++) { const s = mkGlow('#ffffff', 0.35, 0.6); s.position.set((Math.random() - 0.5) * 11, Math.random() * 7 - 2, (Math.random() - 0.5) * 8); s.userData.sp = 0.3 + Math.random(); sc.add(s); sparks.push(s); }
      W3.hg = { r, sc, cm, cvs, key, rimL, pad, padRing, padRing2, beams, sparks, id: null, cur: null };
    }
    const H = W3.hg;
    if (H.id !== ship.id) {
      if (H.cur) { H.sc.remove(H.cur.group); H.cur.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.dispose) o.material.dispose(); }); }
      H.cur = buildShip(ship, false); H.cur.group.scale.setScalar(0.19); H.sc.add(H.cur.group); H.id = ship.id;
      for (const m of [H.padRing, H.padRing2]) m.material.color.set(ship.color); H.beams.material.color.set(ship.color); H.rimL.color.set(ship.color);
      H.orbG = new THREE.Group(); const no = ship.start.orbitals || 0; H.orbs = [];
      for (let i = 0; i < no; i++) { const o = new THREE.Group(); o.add(new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), addMat('#e6f8ff', 1)), mkGlow('#7dd3fc', 1.6, 0.9)); H.orbG.add(o); H.orbs.push(o); }
      H.sc.add(H.orbG);
      H.sparks.forEach((s) => s.material.color.set(ship.color));
    }
    const grp = H.cur.group;
    grp.rotation.set(Math.sin(t * 0.9) * 0.06, t * 0.55, Math.sin(t * 0.7) * 0.05); grp.position.y = Math.sin(t * 1.6) * 0.18;
    H.cur.flames.forEach((f) => { const len = (14 + 4 * Math.sin(t * 30 + f.ph)); f.fl.scale.set(len, 1, 1); f.core.scale.set(len * 0.55, 0.5, 0.5); });
    if (H.cur.ring) H.cur.ring.rotation.z = t;
    H.orbs.forEach((o, i) => { const a = t * 2.2 + (i / H.orbs.length) * TAU; o.position.set(Math.cos(a) * 3.6, grp.position.y, Math.sin(a) * 3.6); });
    H.padRing.rotation.z = t * 0.4; H.padRing2.rotation.z = -t * 0.6;
    H.sparks.forEach((s) => { s.position.y += s.userData.sp * 0.012; if (s.position.y > 5) s.position.y = -2; });
    H.cm.position.x = Math.sin(t * 0.3) * 1.6; H.cm.lookAt(0, 0.2, 0);
    H.fr = (H.fr || 0) + 1;
    if (H.fr % 2 === 0 && H.painted === target) return true;
    H.painted = target;
    H.r.render(H.sc, H.cm);
    const c = target.getContext('2d'); c.clearRect(0, 0, target.width, target.height);
    const bg = c.createRadialGradient(target.width / 2, target.height * 0.55, 4, target.width / 2, target.height * 0.55, target.width * 0.55);
    bg.addColorStop(0, rgba(ship.color, 0.22)); bg.addColorStop(1, rgba(ship.color, 0)); c.fillStyle = bg; c.fillRect(0, 0, target.width, target.height);
    c.drawImage(H.cvs, 0, 0, target.width, target.height);
    return true;
  } catch (err) { console.warn('Hangar 3D failed', err); S3.failed = true; return false; }
}

function use3d() {
  if (!enabled3d()) { if (S3.on && glCv) { S3.on = false; glCv.classList.add('hidden'); } return false; }
  if (!S3.ready) return init3d();
  if (!R3) return false;
  if (!S3.on) { S3.on = true; glCv.classList.remove('hidden'); S3.w = 0; }
  return true;
}

/* ------------------------------------------------------------------ navigation aids for the huge map (3D and 2D) */
function drawMinimap(c, g, camX, camY, zoom) {
  const w = 176, h = Math.round(w * WH / WW), x0 = GW - w - 14, y0 = 64, sx = w / WW, sy = h / WH;
  c.save();
  c.fillStyle = 'rgba(6,9,18,0.72)'; c.fillRect(x0, y0, w, h);
  c.strokeStyle = 'rgba(143,180,255,0.55)'; c.lineWidth = 1; c.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);
  c.fillStyle = 'rgba(120,132,172,0.45)'; for (const k of ROCKS) c.fillRect(x0 + k.x * sx - 0.8, y0 + k.y * sy - 0.8, 1.6, 1.6);
  // what the screen currently shows
  const vw = GW * zoom * sx, vh = GH * zoom * sy;
  c.strokeStyle = 'rgba(255,255,255,0.28)'; c.strokeRect(x0 + camX * sx - vw / 2, y0 + camY * sy - vh / 2, vw, vh);
  for (const e of g.enemies) { if (e.dead) continue; c.fillStyle = e.type === 'boss' ? '#ff4458' : e.guard ? '#ff9a2e' : e.elite ? '#ffd95e' : 'rgba(255,106,120,0.85)'; const r = e.type === 'boss' ? 3.2 : e.guard ? 2.4 : 1.4; c.fillRect(x0 + e.x * sx - r / 2, y0 + e.y * sy - r / 2, r, r); }
  if (g.story && g.story.way) { const w = g.story.way, pr = 6 + 2 * Math.sin(performance.now() / 220); c.strokeStyle = '#6fe6ff'; c.lineWidth = 1.6; c.beginPath(); c.arc(x0 + w.x * sx, y0 + w.y * sy, pr, 0, TAU); c.stroke(); c.fillStyle = '#6fe6ff'; c.fillRect(x0 + w.x * sx - 1.5, y0 + w.y * sy - 1.5, 3, 3); }
  for (const o of g.chests) { c.fillStyle = o.out ? '#ffe27a' : '#f2a43a'; const q = o.out ? 7 : 5; c.fillRect(x0 + o.x * sx - q / 2, y0 + o.y * sy - q / 2, q, q); }
  c.fillStyle = '#c084fc'; for (const o of g.powerups) c.fillRect(x0 + o.x * sx - 1.8, y0 + o.y * sy - 1.8, 3.6, 3.6);
  for (const p of g.players) { if (p.left) continue; c.fillStyle = p.hull > 0 ? p.col : '#5b6477'; c.beginPath(); c.arc(x0 + p.x * sx, y0 + p.y * sy, 3, 0, TAU); c.fill(); }
  c.restore();
}
function drawMarkers(c, g, toScreen) {
  const M = 26, items = [];
  for (const e of g.enemies) if (e.type === 'boss' && !e.dead) items.push([e.x, e.y, '#ff4458', 'B']);
  if (g.t < 25 && !g.kills) { const m0 = myPlayer(); let be = null, bd = 1e9; for (const e of g.enemies) { if (e.dead || e.tele > 0) continue; const d = Math.hypot(e.x - m0.x, e.y - m0.y); if (d < bd) { bd = d; be = e; } } if (be) items.push([be.x, be.y, '#ff6a78', '!']); }
  { const me0 = myPlayer(); const near = g.chests.filter((o) => !o.out).sort((a, b) => Math.hypot(a.x - me0.x, a.y - me0.y) - Math.hypot(b.x - me0.x, b.y - me0.y)).slice(0, 2); for (const o of near) items.push([o.x, o.y, '#f2a43a', '$']); for (const o of g.chests) if (o.out) items.push([o.x, o.y, '#ffe27a', '!']); }
  if (g.story && g.story.way) items.push([g.story.way.x, g.story.way.y, '#6fe6ff', '>']);
  const me = myPlayer();
  for (const p of g.players) if (p !== me && !p.left) items.push([p.x, p.y, p.hull > 0 ? p.col : '#3ddc97', p.hull > 0 ? '' : '+']);
  c.save(); c.font = '800 11px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const [x, y, col, ch] of items) {
    const s = toScreen(x, y);
    if (s[0] > M && s[0] < GW - M && s[1] > M + 20 && s[1] < GH - M) continue;
    const dx = s[0] - GW / 2, dy = s[1] - GH / 2, k = Math.min((GW / 2 - M) / Math.abs(dx || 1e-3), (GH / 2 - M - 24) / Math.abs(dy || 1e-3));
    const px = GW / 2 + dx * k, py = GH / 2 + dy * k, a = Math.atan2(dy, dx);
    c.save(); c.translate(px, py); c.rotate(a); c.fillStyle = col; c.globalAlpha = 0.9;
    c.beginPath(); c.moveTo(12, 0); c.lineTo(-7, 8); c.lineTo(-3, 0); c.lineTo(-7, -8); c.closePath(); c.fill(); c.restore();
    if (ch) { c.fillStyle = '#06080f'; c.fillText(ch, px - Math.cos(a) * 1, py - Math.sin(a) * 1); }
  }
  c.restore();
}

/* ------------------------------------------------------------------ camera controls: right-drag to orbit, wheel to zoom */
S3.yaw = 0; S3.pitch = 0; S3.zoomU = 1;
cv.addEventListener('contextmenu', (e) => { e.preventDefault(); });
cv.addEventListener('pointerdown', (e) => { if (!(e.button === 2 || (e.button === 0 && S3.on && e.pointerType !== 'touch'))) return; e.preventDefault(); S3.rot = { x: e.clientX, y: e.clientY }; try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } });
cv.addEventListener('pointermove', (e) => { const r = S3.rot; if (!r) return; S3.yaw = (S3.yaw - (e.clientX - r.x) * 0.006); S3.pitch = clamp(S3.pitch + (e.clientY - r.y) * 0.004, -0.55, 0.6); r.x = e.clientX; r.y = e.clientY; });
window.addEventListener('pointerup', () => { S3.rot = null; });
cv.addEventListener('wheel', (e) => { if (!G || !G.active) return; e.preventDefault(); S3.zoomU = clamp(S3.zoomU * Math.exp(e.deltaY * 0.0012), 0.4, 2.8); }, { passive: false });
window.addEventListener('keydown', (e) => { if (e.code === 'KeyC' && G && G.active && S3.on && !(e.target && e.target.tagName === 'INPUT')) { S3.yaw = 0; S3.pitch = 0; S3.zoomU = 1; } });
{
  const tp = new Map(); let pd = 0;
  const pdist = () => { const a = [...tp.values()]; return Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]); };
  cv.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') return; tp.set(e.pointerId, [e.clientX, e.clientY]); if (tp.size === 2) pd = pdist(); });
  cv.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch' || !tp.has(e.pointerId)) return; tp.set(e.pointerId, [e.clientX, e.clientY]); if (tp.size === 2) { const d = pdist(); if (pd > 0 && d > 0) S3.zoomU = clamp(S3.zoomU * pd / d, 0.4, 2.8); pd = d; } });
  const up = (e) => { tp.delete(e.pointerId); pd = 0; };
  window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
}
/* ================================================================ story campaign
   Chapter 1 is playable now. Missions are plain data (see CH1), so new missions and whole new chapters can be
   added without touching the engine. Each mission is a list of steps: kill, orbs, survive, reach, outpost, boss. */
const STORY_TITLE = 'Chapter 1: The Silent Belt';
const SPK = { VALE: { n: 'Commander Vale', c: '#8fb4ff' }, ORI: { n: 'ORI', c: '#7dffb0' }, WARDEN: { n: 'THE WARDEN', c: '#ff6a78' } };
const CH1 = [
  { name: 'First Light', place: 'Halcyon Approach', wave: 1, spawn: { mul: 0.7, cap: 7, types: ['drone'] }, reward: { shards: 3000, keys: 1, xp: 80 },
    brief: [['VALE', 'Pilot. Halcyon Ring stopped answering fourteen days ago. You are the only ship still flying out of Dock 9.'], ['ORI', 'I am ORI, your ship intelligence. Your cannon fires by itself at the nearest hostile. Hold F to aim at your mouse. Shift dashes through bullets.'], ['VALE', 'Something out there is waking the old defense drones. Clear the approach and show me you can fly.']],
    steps: [{ t: 'kill', n: 10, say: ['ORI', 'Hostiles on scope. Fly close and let the cannon work.'] }],
    outro: [['ORI', 'Ten down. They were not alive. Machines wearing the Ring\'s colors.'], ['VALE', 'Noted. Refuel, then head for the first beacon.']] },
  { name: 'Gold Dust', place: 'Fuel Drift', wave: 1, spawn: { mul: 0.8, cap: 8, types: ['drone', 'dasher'] }, reward: { shards: 6000, keys: 1, xp: 110 },
    brief: [['VALE', 'The gold orbs are Halcyon fuel cells. Our reserves are nearly gone.'], ['ORI', 'Collecting orbs also levels your ship up. Pick upgrades when the menu opens. Press U.']],
    steps: [{ t: 'orbs', n: 14, say: ['ORI', 'Fuel cells are drifting nearby. Fly through them.'] }, { t: 'survive', sec: 35, say: ['ORI', 'Dashers incoming. They charge in straight lines. Sidestep them.'] }],
    outro: [['VALE', 'That is enough to light the beacons. Go.']] },
  { name: 'Dead Reckoning', place: 'The Long Dark', wave: 2, spawn: { mul: 0.8, cap: 9, types: ['drone', 'dasher'] }, reward: { shards: 12000, keys: 1, xp: 140 },
    brief: [['VALE', 'Beacon One should still be live. Fly to it and light it. The belt is wide, so watch the minimap.'], ['ORI', 'I have marked it. Follow the cyan marker.']],
    steps: [{ t: 'reach', fx: 0.64, fy: 0.38, say: ['ORI', 'Beacon marked. They know we are coming.'] }],
    outro: [['ORI', 'Beacon One is lit. Something answered the signal.'], ['VALE', 'I heard it too. Stay sharp.']] },
  { name: 'Wreckfield', place: 'Shattered Ring', wave: 2, spawn: { mul: 0.9, cap: 10, types: ['drone', 'dasher', 'gunner'] }, reward: { shards: 25000, keys: 1, xp: 170 },
    brief: [['VALE', 'Beacon Two sits inside the old shipyard debris. Gunners are dug in around it.'], ['ORI', 'Asteroids block bullets, yours and theirs. Use them as cover.']],
    steps: [{ t: 'reach', fx: 0.33, fy: 0.7, say: ['ORI', 'Gunners hold their fire in bursts. Break line of sight.'] }],
    outro: [['VALE', 'Two beacons lit. The ring is waking up.']] },
  { name: 'Silent Relay', place: 'Relay Station 4', wave: 3, spawn: { mul: 0.7, cap: 8, types: ['drone', 'dasher'] }, reward: { shards: 50000, keys: 2, xp: 220 },
    brief: [['VALE', 'The relay station can reach Halcyon, but its guards are still active. Destroy them all.'], ['ORI', 'Guards sleep until you get close, then wake together. Expect a crowd.']],
    steps: [{ t: 'outpost', fx: 0.74, fy: 0.36, n: 8, say: ['ORI', 'Relay in sight. Approach and clear the guards.'] }],
    outro: [['ORI', 'Relay is online. Receiving a message from the Ring.'], ['VALE', 'Play it.'], ['WARDEN', 'INTRUDER LOGGED. THE BELT IS CLOSED.']] },
  { name: 'Gunline', place: 'The Picket', wave: 3, spawn: { mul: 1.0, cap: 12, types: ['gunner', 'dasher', 'drone'] }, reward: { shards: 90000, keys: 2, xp: 260 },
    brief: [['VALE', 'The Warden is a defense network. It is steering its drones and now it is shooting back.'], ['ORI', 'Keep moving. Standing still against gunners is how pilots die.']],
    steps: [{ t: 'survive', sec: 75, say: ['ORI', 'Hold out. The picket line will thin.'] }],
    outro: [['VALE', 'You flew well. That network is learning your moves.']] },
  { name: 'Hollow Convoy', place: 'Wreck Lane', wave: 4, spawn: { mul: 1.0, cap: 12, types: ['drone', 'gunner', 'tank'] }, reward: { shards: 160000, keys: 2, xp: 300 },
    brief: [['VALE', 'A convoy of Ring freighters drifted into the lane. The drones are stripping them.'], ['ORI', 'Tanks have armor and heavy shots. Dash through their volleys.']],
    steps: [{ t: 'kill', n: 25, say: ['ORI', 'Tanks on scope. Focus them down.'] }, { t: 'reach', fx: 0.2, fy: 0.28, say: ['ORI', 'Convoy beacon marked. Go.'] }],
    outro: [['VALE', 'Survivors found. They say the Warden answers to one place: the old core at the center of the belt.']] },
  { name: 'The Warden\'s Eye', place: 'Sentry Gate', wave: 5, spawn: { mul: 0.8, cap: 9, types: ['drone', 'dasher'] }, reward: { shards: 300000, keys: 3, xp: 360 },
    brief: [['VALE', 'A sentry guards the gate to the core. It is the Warden\'s eye. Put it out.'], ['ORI', 'Its attacks get nastier below half health.']],
    steps: [{ t: 'boss', hpMul: 1.6, name: 'WARDEN SENTRY', r: 32, tier: 2, say: ['WARDEN', 'YOU ARE SEEN.'] }],
    outro: [['ORI', 'The eye is dark. The gate is open.'], ['VALE', 'The core is next. Stock up on upgrades first.']] },
  { name: 'Static', place: 'Mine Belt', wave: 5, spawn: { mul: 1.0, cap: 13, types: ['drone', 'mine', 'splitter', 'dasher'] }, reward: { shards: 500000, keys: 3, xp: 420 },
    brief: [['VALE', 'The core is wrapped in a mine belt. Nothing that moves slowly lives there.'], ['ORI', 'Mines arm when you get close. Splitters break into smaller drones when destroyed.']],
    steps: [{ t: 'orbs', n: 20, say: ['ORI', 'Collect cells to keep your upgrades coming.'] }, { t: 'survive', sec: 90, say: ['ORI', 'Hold the belt. Do not stop moving.'] }],
    outro: [['VALE', 'You are through the worst of it.']] },
  { name: 'Breach', place: 'Twin Strongholds', wave: 6, spawn: { mul: 0.8, cap: 10, types: ['drone', 'gunner', 'dasher'] }, reward: { shards: 900000, keys: 4, xp: 500 },
    brief: [['VALE', 'Two strongholds feed the Warden power. Cut both and its shields drop.'], ['ORI', 'Guards at strongholds are tougher than at relays.']],
    steps: [{ t: 'outpost', fx: 0.85, fy: 0.7, n: 10, say: ['ORI', 'First stronghold marked.'] }, { t: 'outpost', fx: 0.18, fy: 0.82, n: 10, say: ['ORI', 'One down. Second stronghold marked. It is a long flight.'] }],
    outro: [['ORI', 'Both strongholds are dark. The Warden is exposed.']] },
  { name: 'Long Way Down', place: 'The Core Approach', wave: 7, spawn: { mul: 1.1, cap: 14, types: ['tank', 'gunner', 'dasher', 'drone'] }, reward: { shards: 1500000, keys: 4, xp: 600 },
    brief: [['VALE', 'This is the last stretch. The whole belt will throw everything at you on the way to the core.'], ['ORI', 'Use asteroid fields as cover. Dash when it matters.']],
    steps: [{ t: 'reach', fx: 0.06, fy: 0.1, say: ['ORI', 'Long run ahead. I will call out threats.'] }],
    outro: [['ORI', 'The core is in sight.'], ['VALE', 'Pilot. Whatever happens in there, you were the best I ever flew with.']] },
  { name: 'The Warden', place: 'Halcyon Core', wave: 8, spawn: { mul: 0.9, cap: 11, types: ['drone', 'gunner', 'tank'] }, reward: { shards: 4000000, keys: 10, xp: 1000 },
    brief: [['WARDEN', 'DESIGNATION: WARDEN. DIRECTIVE: PROTECT THE RING FROM ALL.'], ['VALE', 'It thinks the colonists are the threat. It sealed them in to keep them safe.'], ['ORI', 'It will not stop. We have to shut it down. Good luck, pilot.']],
    steps: [{ t: 'boss', hpMul: 9, name: 'THE WARDEN', r: 42, tier: 4, say: ['WARDEN', 'STAND DOWN, OR BE REMOVED.'] }],
    outro: [['WARDEN', 'DIRECTIVE... COMPLETE. UNSEALING... HALCYON.'], ['VALE', 'The doors are opening. They are alive. They are all alive.'], ['ORI', 'Mission complete, pilot. Welcome home.']] }
];

/* ---------------------------------------------------------------- DOM helpers */
let storyEls = null;
function storyCss() {
  if (document.getElementById('storyCss')) return;
  const s = document.createElement('style'); s.id = 'storyCss';
  s.textContent = `
  @keyframes stIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
  .st-line{animation:stIn .5s both;margin:10px 0;padding:10px 14px;border-left:3px solid var(--c);background:rgba(255,255,255,.03);border-radius:0 8px 8px 0}
  .st-line b{display:block;font-size:11px;letter-spacing:.18em;color:var(--c);margin-bottom:3px}
  .st-ms{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:8px;background:rgba(255,255,255,.03);margin:6px 0}
  .st-ms.lock{opacity:.45}.st-ms span{flex:1}
  #stObj{position:absolute;left:50%;top:92px;transform:translateX(-50%);padding:7px 18px;border-radius:10px;background:rgba(8,10,18,.72);border:1px solid #2a3042;font:700 13px system-ui,sans-serif;letter-spacing:.06em;color:#dfe8ff;pointer-events:none;z-index:5;white-space:nowrap}
  #stObj small{display:block;font-size:10px;letter-spacing:.22em;color:#8fb4ff;margin-bottom:2px}
  #stComm{position:absolute;left:50%;bottom:58px;transform:translateX(-50%);max-width:min(620px,86vw);padding:9px 16px;border-radius:10px;background:rgba(8,10,18,.82);border:1px solid #2a3042;font:600 14px system-ui,sans-serif;color:#e8eefc;pointer-events:none;z-index:5;opacity:0;transition:opacity .35s}
  #stComm b{display:block;font-size:10px;letter-spacing:.2em;margin-bottom:2px}
  `;
  document.head.appendChild(s);
}
function storyHudEls() {
  if (storyEls && storyEls.obj.isConnected) return storyEls;
  storyCss();
  const host = document.querySelector('.hud') || document.body;
  const obj = document.createElement('div'); obj.id = 'stObj'; const comm = document.createElement('div'); comm.id = 'stComm';
  host.append(obj, comm); storyEls = { obj, comm, t: 0 };
  return storyEls;
}
function storySay(who, text, ms = 6200) {
  const E = storyHudEls(), sp = SPK[who] || SPK.ORI;
  E.comm.innerHTML = `<b style="color:${sp.c}">${sp.n.toUpperCase()}</b>${text}`; E.comm.style.opacity = '1';
  clearTimeout(E.t); E.t = setTimeout(() => { E.comm.style.opacity = '0'; }, ms);
  try { sfx.buy && sfx.buy(); } catch (e) { /* ignore */ }
}
function storyHudClear() { if (storyEls) { storyEls.obj.style.display = 'none'; storyEls.comm.style.opacity = '0'; } const b = document.querySelector('.hud-block.bounty'); if (b) b.style.display = ''; }

/* ---------------------------------------------------------------- run hooks */
function initStory(g, idx) {
  const m = CH1[idx];
  g.story = { idx, m, i: 0, init: false, spawnT: 1.2, spawnOn: true, way: null, obj: '', done: false, bossName: '', bosses: [], guards: [] };
  g.modeName = 'Story: ' + m.name;
  g.nextBoss = 1e9; g.outT = 1e9; g.quest = null; g.chestT = 25;
  const b = document.querySelector('.hud-block.bounty'); if (b) b.style.display = 'none';
  storyHudEls().obj.style.display = '';
  storySay('VALE', m.name.toUpperCase() + ' (' + m.place + ')', 3000);
}
function storyPick(types) {
  const w = types.map((t, i) => (t === 'drone' ? 10 : 5 - Math.min(2, i * 0.4)));
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < types.length; i++) { r -= w[i]; if (r <= 0) return types[i]; }
  return types[0];
}
function storyStepStart(g, S, st, al) {
  S.t0 = g.t; S.k0 = g.kills; S.o0 = g.orbsGot; S.way = null; S.bosses = []; S.guards = []; S.bossName = '';
  if (st.say) storySay(st.say[0], st.say[1]);
  const bc = al.length ? { x: al.reduce((s, q) => s + q.x, 0) / al.length, y: al.reduce((s, q) => s + q.y, 0) / al.length } : { x: WW / 2, y: WH / 2 };
  if (st.t === 'reach') S.way = { x: WW * st.fx, y: WH * st.fy, r: 280 };
  else if (st.t === 'outpost') {
    const x = WW * st.fx, y = WH * st.fy; S.way = { x, y, r: 320 };
    g.chests.push({ id: g.nid++, x, y, r: 17, pulse: 0, life: 1e9, out: true });
    const pool = ['gunner', 'tank', 'gunner', 'dasher', 'tank'], n = st.n || 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(-0.15, 0.15), d = rand(200, 300), e = spawnEnemy(pool[i % pool.length], clamp(x + Math.cos(a) * d, 40, WW - 40), clamp(y + Math.sin(a) * d, 40, WH - 40), { tele: 0.01, noElite: true });
      e.guard = { x, y }; S.guards.push(e);
    }
    ringFx(x, y, 420, '#f2a43a', 4, 0.9, 6);
  } else if (st.t === 'boss') {
    const alive = al.length || 1, hp = Math.round((46 + g.wave * 16 + 14) * g.D.boss * st.hpMul * (1 + 0.6 * (alive - 1)));
    const ang = Math.random() * TAU, x = clamp(bc.x + Math.cos(ang) * 640, 80, WW - 80), y = clamp(bc.y + Math.sin(ang) * 440, 80, WH - 80);
    const e = spawnEnemy('boss', x, y, { tele: 1.4, noElite: true });
    Object.assign(e, { hp, maxHp: hp, r: st.r || 34, tier: st.tier || 3, speed: Math.min(112, 62 + g.wave * 2 + (st.tier || 3) * 3) * g.D.speed, phase: 1, bt1: rand(1.8, 3), bt2: rand(3, 5), bt3: rand(5, 8), sp: 0.2, spA: Math.random() * TAU, tele0: 1.4 });
    S.bosses.push(e); S.bossName = st.name;
    pop(bc.x, bc.y - 90, st.name + ' INCOMING', '#ff5d73', 16); ringFx(bc.x, bc.y, 600, '#ff3b4d', 4, 0.5, 4); g.shake = 8; try { sfx.boss(); } catch (e2) { /* ignore */ }
  }
}
function storyUpdate(dt) {
  const g = G, S = g.story, m = S.m;
  if (!S || S.done) return;
  const al = g.players.filter(isAlive);
  if (S.spawnOn) {
    S.spawnT -= dt;
    const sp = m.spawn, cap = Math.round(sp.cap * 1.45 * g.scale * g.D.spawn);
    if (S.spawnT <= 0 && g.enemies.length < cap) { spawnEnemy(storyPick(sp.types)); S.spawnT = (1.1 / (sp.mul * 1.3 * g.D.spawn * g.scale)) * rand(0.8, 1.2); }
  }
  const st0 = m.steps[S.i], st = Object.assign({}, st0, st0.n ? { n: Math.round(st0.n * (st0.t === 'outpost' ? 1.4 : st0.t === 'kill' ? 1.6 : 1.3)) } : {}, st0.sec ? { sec: Math.round(st0.sec * 1.3) } : {});
  if (!S.init) { S.init = true; storyStepStart(g, S, st, al); }
  let done = false, txt = '';
  const near = (w) => al.some((p) => Math.hypot(p.x - w.x, p.y - w.y) < w.r);
  const dist = (w) => (al.length ? Math.min(...al.map((p) => Math.hypot(p.x - w.x, p.y - w.y))) : 0);
  switch (st.t) {
    case 'kill': { const k = g.kills - S.k0; txt = `Destroy hostiles  ${Math.min(k, st.n)}/${st.n}`; done = k >= st.n; break; }
    case 'orbs': { const k = g.orbsGot - S.o0; txt = `Collect fuel cells  ${Math.min(k, st.n)}/${st.n}`; done = k >= st.n; break; }
    case 'survive': { const left = Math.max(0, st.sec - (g.t - S.t0)); txt = `Survive  ${Math.ceil(left)}s`; done = left <= 0; break; }
    case 'reach': txt = `Reach the beacon  ${(dist(S.way) / 100).toFixed(1)} km`; done = near(S.way); break;
    case 'outpost': { const left = S.guards.filter((e) => !e.dead).length; txt = left === S.guards.length && !S.guards.some((e) => !e.guard) ? `Reach the stronghold  ${(dist(S.way) / 100).toFixed(1)} km` : `Destroy the guards  ${left} left`; done = left === 0; break; }
    case 'boss': txt = `Destroy ${st.name}`; done = S.bosses.every((e) => e.dead); break;
    default: done = true;
  }
  S.obj = txt;
  if (done) {
    S.i++; S.init = false; S.way = null;
    if (S.i >= m.steps.length) { storyComplete(); return; }
    try { sfx.crate(); } catch (e) { /* ignore */ }
    pop(al[0] ? al[0].x : WW / 2, al[0] ? al[0].y - 70 : WH / 2, 'OBJECTIVE COMPLETE', '#7dffb0', 15);
  }
}
function syncStoryHud(g) {
  if (!g || !g.story) return;
  const E = storyHudEls(), S = g.story;
  if (E.obj.style.display === 'none') E.obj.style.display = '';
  const h = `<small>MISSION ${S.idx + 1}${S.m.steps.length > 1 ? ` &middot; STEP ${Math.min(S.i + 1, S.m.steps.length)}/${S.m.steps.length}` : ''}</small>${S.obj || ''}`;
  if (E.last !== h) { E.last = h; E.obj.innerHTML = h; }
}

function storyComplete() {
  const g = G, S = g.story, idx = S.idx, m = S.m;
  if (S.done) return;
  S.done = true; g.active = false; g.draftOpen = false;
  const first = profile.story.done <= idx;
  profile.story.done = Math.max(profile.story.done, idx + 1);
  const shards = Math.round(m.reward.shards * (first ? 1 : 0.15)), keys = first ? m.reward.keys : 0;
  earn(shards); profile.keys += keys; addPilotXp(m.reward.xp); profile.stats.runs++;
  g.shake = 16; try { sfx.crate(); } catch (e) { /* ignore */ }
  const lp = myPlayer(); if (lp) { burst(lp.x, lp.y, '#7dffb0', 40, 320, 3); ringFx(lp.x, lp.y, 260, '#7dffb0', 4, 1, 6); }
  save();
  const last = idx >= CH1.length - 1;
  setTimeout(() => {
    storyCss();
    const lines = m.outro.map((l, i) => `<div class="st-line" style="--c:${SPK[l[0]].c};animation-delay:${(i * 0.9).toFixed(1)}s"><b>${SPK[l[0]].n.toUpperCase()}</b>${l[1]}</div>`).join('');
    showLayer(`<div class="modal-card debrief">
      <div class="eyebrow">${last ? 'Chapter 1 complete' : `Mission ${idx + 1} complete`}</div>
      <h2>${last ? 'THE SILENT BELT' : m.name}</h2>
      ${lines}
      <div class="payout"><div><span class="muted">Mission reward${first ? '' : ' (replay)'}</span><b>${shardTag(shards)}</b></div>${keys ? `<div><span class="muted">Keys</span><b>+${keys}</b></div>` : ''}<div><span class="muted">Pilot XP</span><b>+${fmt(m.reward.xp)}</b></div></div>
      ${last ? '<div class="notice">You finished Chapter 1. More chapters are coming. Your ships, upgrades and endless modes are waiting.</div>' : ''}
      <div class="modal-actions"><button class="btn ghost" data-act="lobby">Hangar</button>${last ? '' : `<button class="btn primary" data-act="storyBrief" data-i="${idx + 1}">Next mission</button>`}</div>
    </div>`);
  }, 1100);
}

/* ---------------------------------------------------------------- menus */
function storyBriefing(idx) {
  idx = clamp(idx | 0, 0, CH1.length - 1);
  if (idx > profile.story.done) idx = profile.story.done;
  const m = CH1[idx]; storyCss();
  const lines = m.brief.map((l, i) => `<div class="st-line" style="--c:${SPK[l[0]].c};animation-delay:${(i * 1.1).toFixed(1)}s"><b>${SPK[l[0]].n.toUpperCase()}</b>${l[1]}</div>`).join('');
  openModal(`<div class="debrief">
    <div class="eyebrow">Mission ${idx + 1} of ${CH1.length} &middot; ${m.place}</div>
    <h2>${m.name}</h2>
    ${lines}
    <div class="modal-actions"><button class="btn ghost" data-act="closeModal">Not yet</button><button class="btn primary" data-act="storyLaunch" data-i="${idx}">Launch mission</button></div>
  </div>`);
}
function storyMenu() {
  storyCss();
  const rows = CH1.map((m, i) => {
    const done = i < profile.story.done, open = i <= profile.story.done;
    return `<div class="st-ms ${open ? '' : 'lock'}"><b>${i + 1}</b><span>${m.name}<br><small class="muted">${m.place}</small></span>${done ? '<i class="muted">done</i>' : ''}<button class="btn sm ${i === profile.story.done ? 'primary' : 'ghost'}" data-act="storyBrief" data-i="${i}" ${open ? '' : 'disabled'}>${done ? 'Replay' : open ? 'Play' : 'Locked'}</button></div>`;
  }).join('');
  openModal(`<div class="settings"><div class="modal-title"><h2>${STORY_TITLE}</h2><button class="icon-btn small" data-act="closeModal" aria-label="Close">${ic('close')}</button></div>${rows}</div>`);
}
function storyPanel() {
  const done = profile.story.done, N = CH1.length, complete = done >= N, next = Math.min(done, N - 1);
  return `<div class="panel pad story-card">
    <div class="eyebrow">Story &middot; ${STORY_TITLE}</div>
    <h2 style="margin:4px 0 8px">${complete ? 'Chapter complete. Replay any mission.' : `Mission ${next + 1}: ${CH1[next].name}`}</h2>
    ${bar((done / N) * 100, 'thin')}<p class="muted" style="margin:6px 0 10px">${done} of ${N} missions</p>
    <div class="deploy-actions"><button class="btn primary" data-act="storyPlay">${done ? (complete ? 'Missions' : 'Continue story') : 'Begin story'}</button><button class="btn ghost" data-act="storyMenu">Mission list</button><button class="btn ghost" data-act="replayIntro">Watch opening</button></div>
  </div>`;
}
Object.assign(ACT, {
  storyPlay: () => (profile.story.done >= CH1.length ? storyMenu() : storyBriefing(profile.story.done)),
  storyMenu: () => storyMenu(),
  storyBrief: (d) => { returnToLobby(); storyBriefing(+d.i); },
  storyLaunch: (d) => startRun({ coop: !!profile.coop && !isTouch, story: +d.i }),
  storyRetry: () => startRun({ coop: !!profile.coop && !isTouch, story: G && G.story ? G.story.idx : 0 }),
  replayIntro: () => { cineRun('story').then(() => { /* back to the lobby */ }); }
});
/* ================================================================ cinematics
   1) title swoop (5s): flyby over planets, hyperspace warp, the OVERNAUT title, then the game
   2) opening cutscene (30s): shown once to new pilots, tells the start of the story
   Both run in their own small WebGL scene on top of the page and are skippable (click, Esc, Space, Enter). */
const CINE_CSS = `
#cineOv{position:fixed;inset:0;z-index:91;overflow:hidden;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#fff;cursor:pointer;user-select:none}
#cineCv{position:fixed;inset:0;width:100%;height:100%;z-index:90;background:#000}
#cineOv .vig{position:absolute;inset:0;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 45%,rgba(0,0,0,.72) 100%)}
#cineOv .bar{position:absolute;left:0;right:0;height:11%;background:#000}
#cineOv .bar.t{top:0}#cineOv .bar.b{bottom:0}
#cineOv .flash{position:absolute;inset:0;background:#fff;opacity:0}
#cineOv .skip{position:absolute;right:20px;bottom:16px;font:600 11px system-ui;letter-spacing:.18em;opacity:.55}
#cineOv .cap{position:absolute;left:8%;right:8%;bottom:15%;text-align:center;font-size:clamp(16px,2.3vw,30px);font-weight:600;letter-spacing:.02em;text-shadow:0 2px 14px #000,0 0 3px #000;opacity:0}
#cineOv .cap small{display:block;font-size:.5em;letter-spacing:.35em;margin-bottom:6px;opacity:.85}
#cineOv .ttl{position:absolute;left:0;right:0;top:41%;transform:translateY(-50%);text-align:center;opacity:0}
#cineOv .ttl b{display:block;font-weight:900;font-size:clamp(40px,10.5vw,170px);line-height:1;white-space:nowrap}
#cineOv .ttl b i{display:inline-block;font-style:normal;opacity:0;transform:translateY(40px) scale(1.6);filter:blur(14px);background:linear-gradient(180deg,#ffffff 8%,#8fe9ff 46%,#9a6bff 100%);-webkit-background-clip:text;background-clip:text;color:transparent;transition:opacity .5s ease,transform .7s cubic-bezier(.16,1,.3,1),filter .7s ease;filter:drop-shadow(0 0 18px rgba(120,200,255,.75))}
#cineOv .ttl.on b i{opacity:1;transform:none}
#cineOv .ttl b{letter-spacing:.9em;transition:letter-spacing 2.2s cubic-bezier(.16,1,.3,1);padding-left:.9em}
#cineOv .ttl.on b{letter-spacing:.16em;padding-left:.16em}
#cineOv .ttl em{display:block;margin-top:18px;font-style:normal;font-weight:700;font-size:clamp(13px,2vw,28px);letter-spacing:.6em;opacity:0;transition:opacity 1.2s ease .6s;color:#bcd6ff}
#cineOv .ttl.on em{opacity:.9}
#cineOv .chap{position:absolute;left:0;right:0;top:44%;text-align:center;font-weight:800;letter-spacing:.5em;font-size:clamp(14px,2vw,28px);opacity:0;text-shadow:0 0 24px rgba(120,190,255,.9)}
#cineOv .chap small{display:block;font-size:.5em;letter-spacing:.7em;opacity:.7;margin-bottom:10px}
`;
const clampC = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clampC((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerpC = (a, b, t) => a + (b - a) * t;

function cineSupported() {
  if (!window.THREE) return false;
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
}

/* procedural gas-giant texture */
function planetTexture(pal, seed, freq) {
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), img = x.createImageData(W, H), d = img.data;
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7 + seed * 74.7) * 43758.5453; return s - Math.floor(s); };
  const vn = (px, py) => { const ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); return lerpC(lerpC(hash(ix, iy), hash(ix + 1, iy), u), lerpC(hash(ix, iy + 1), hash(ix + 1, iy + 1), u), v); };
  const fbm = (px, py) => vn(px, py) * 0.55 + vn(px * 2, py * 2) * 0.28 + vn(px * 4, py * 4) * 0.17;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const nx = i / W, ny = j / H, w = fbm(nx * 6, ny * 3) * 0.4, band = 0.5 + 0.5 * Math.sin((ny + w) * freq * Math.PI * 2), n = fbm(nx * 12 + seed, ny * 12), k = clampC(band * 0.75 + n * 0.45, 0, 1), k2 = clampC((n - 0.55) * 3, 0, 1);
    const o = (j * W + i) * 4;
    for (let q = 0; q < 3; q++) { const base = lerpC(pal[0][q], pal[1][q], k); d[o + q] = lerpC(base, pal[2][q], k2 * 0.7); }
    d[o + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; return t;
}
function makePlanet(radius, pal, seed, freq, ringCol, atmoCol) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(radius, 72, 48), new THREE.MeshStandardMaterial({ map: planetTexture(pal, seed, freq), roughness: 0.92, metalness: 0 }));
  g.add(body);
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.07, 48, 32), new THREE.ShaderMaterial({
    transparent: true, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false, uniforms: { c: { value: new THREE.Color(atmoCol) } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'uniform vec3 c; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 3.0); gl_FragColor = vec4(c*f*1.7, f); }'
  }));
  g.add(atmo);
  if (ringCol) {
    const rg = new THREE.RingGeometry(radius * 1.35, radius * 2.3, 128, 1), pos = rg.attributes.position, uv = rg.attributes.uv;
    for (let i = 0; i < pos.count; i++) { const r = Math.hypot(pos.getX(i), pos.getY(i)); uv.setXY(i, (r - radius * 1.35) / (radius * 0.95), 0.5); }
    const rc = document.createElement('canvas'); rc.width = 512; rc.height = 4; const rx = rc.getContext('2d');
    for (let i = 0; i < 512; i++) { const a = clampC(0.25 + 0.55 * Math.sin(i * 0.09) * Math.sin(i * 0.031 + 1) + 0.2 * Math.sin(i * 0.4), 0, 1) * (i < 20 || i > 490 ? 0.2 : 1); rx.fillStyle = `rgba(${ringCol},${a.toFixed(3)})`; rx.fillRect(i, 0, 1, 4); }
    const ring = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(rc), transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2 + 0.35; g.add(ring);
  }
  return g;
}

function cineBase() {
  if (!document.getElementById('cineCss')) { const st = document.createElement('style'); st.id = 'cineCss'; st.textContent = CINE_CSS; document.head.appendChild(st); }
  const cv = document.createElement('canvas'); cv.id = 'cineCv';
  const ov = document.createElement('div'); ov.id = 'cineOv';
  document.body.append(cv, ov);
  const R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: false, powerPreference: 'high-performance' });
  R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); R.setSize(window.innerWidth, window.innerHeight, false);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x01020a);
  const cam = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.5, 9000); scene.add(cam);
  scene.add(new THREE.AmbientLight(0x394070, 0.7));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.6); sun.position.set(900, 420, 600); scene.add(sun);
  // stars
  const N = 5200, sp = new Float32Array(N * 3), sc = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2, b = Math.acos(2 * Math.random() - 1), r = 4200 + Math.random() * 1500;
    sp[i * 3] = r * Math.sin(b) * Math.cos(a); sp[i * 3 + 1] = r * Math.cos(b); sp[i * 3 + 2] = r * Math.sin(b) * Math.sin(a);
    const k = 0.45 + Math.random() * 0.55, tint = Math.random(); sc[i * 3] = k * (0.8 + tint * 0.2); sc[i * 3 + 1] = k * 0.9; sc[i * 3 + 2] = k * (1 - tint * 0.15);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ size: 2.3, sizeAttenuation: false, vertexColors: true, depthWrite: false })));
  // nebula glows
  for (const [x, y, z, s, col] of [[-1800, 500, -3200, 3200, '#3a2a9a'], [2600, -300, -3600, 3600, '#a02a6a'], [300, 900, -4200, 3000, '#1a6a9a']]) { const g = mkGlow(col, s, 0.22); g.position.set(x, y, z); scene.add(g); }
  // warp streaks (attached to the camera)
  const NS = 700, sbase = [], spos = new Float32Array(NS * 6), sgeo = new THREE.BufferGeometry();
  for (let i = 0; i < NS; i++) { const a = Math.random() * Math.PI * 2, r = 6 + Math.pow(Math.random(), 0.6) * 150; sbase.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, z0: Math.random() * 700, v: 500 + Math.random() * 1400 }); }
  sgeo.setAttribute('position', new THREE.BufferAttribute(spos, 3));
  const streaks = new THREE.LineSegments(sgeo, new THREE.LineBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  streaks.frustumCulled = false; cam.add(streaks);
  const setWarp = (w, t) => {
    streaks.material.opacity = clampC(w, 0, 1); streaks.visible = w > 0.01;
    if (w <= 0.01) return;
    for (let i = 0; i < NS; i++) { const s = sbase[i], z = -(((s.z0 + t * s.v) % 700) + 4), len = 10 + w * (30 + s.v * 0.11); spos[i * 6] = s.x; spos[i * 6 + 1] = s.y; spos[i * 6 + 2] = z; spos[i * 6 + 3] = s.x; spos[i * 6 + 4] = s.y; spos[i * 6 + 5] = z - len; }
    sgeo.attributes.position.needsUpdate = true;
  };
  ov.innerHTML = '<div class="vig"></div><div class="flash"></div>';
  const flash = ov.querySelector('.flash');
  const onResize = () => { R.setSize(window.innerWidth, window.innerHeight, false); cam.aspect = window.innerWidth / window.innerHeight; cam.updateProjectionMatrix(); };
  window.addEventListener('resize', onResize);
  const close = () => {
    window.removeEventListener('resize', onResize);
    scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); }); } });
    try { R.dispose(); R.forceContextLoss(); } catch (e) { /* ignore */ }
    cv.remove(); ov.remove();
  };
  return { cv, ov, R, scene, cam, sun, flash, setWarp, close };
}

function titleLetters(text) { return text.split('').map((ch, i) => `<i style="transition-delay:${(i * 0.09).toFixed(2)}s">${ch}</i>`).join(''); }

/* ---------------------------------------------------------------- 5 second title swoop */
function cineTitle() {
  const B = cineBase(), { scene, cam, ov, cv, R } = B;
  const A = makePlanet(430, [[210, 120, 50], [250, 190, 110], [120, 60, 40]], 3, 5.5, null, '#ffb070'); A.position.set(0, 0, 0); scene.add(A);
  const Bp = makePlanet(680, [[30, 70, 110], [90, 190, 200], [220, 245, 250]], 9, 4.2, '150,220,235', '#6fd8ff'); Bp.position.set(1700, 120, -2500); Bp.rotation.z = 0.35; scene.add(Bp);
  const moon = makePlanet(95, [[120, 120, 130], [200, 200, 205], [90, 90, 100]], 5, 1.5, null, '#aab0c8'); moon.position.set(620, 330, -950); scene.add(moon);
  const sunG = mkGlow('#fff4d6', 1500, 0.9); sunG.position.set(3200, 900, -5200); scene.add(sunG);
  const path = new THREE.CatmullRomCurve3([[-1000, 150, 1400], [-380, 240, 560], [200, 320, -240], [880, 360, -1050], [1500, 340, -1750]].map((p) => new THREE.Vector3(...p)));
  const look = new THREE.CatmullRomCurve3([[0, 40, 0], [300, 120, -500], [900, 150, -1500], [1700, 120, -2500]].map((p) => new THREE.Vector3(...p)));
  const ttl = document.createElement('div'); ttl.className = 'ttl'; ttl.innerHTML = `<b>${titleLetters('OVERNAUT')}</b><em>FLY. SURVIVE. ASCEND.</em>`; ov.appendChild(ttl);
  let titleOn = false, soundA = false, soundB = false;
  const dur = 6.6, fadeA = 6.0;
  const step = (t) => {
    const u = clampC(t / 3.6, 0, 1), e = u * u * (3 - 2 * u) * 0.35 + u * 0.65;
    const w = smooth(2.7, 3.7, t) * (1 - smooth(4.3, 5.0, t));
    const p = path.getPoint(e), l = look.getPoint(clampC(e * 1.05, 0, 1));
    cam.position.copy(p); cam.lookAt(l);
    const dir = l.clone().sub(p).normalize(); cam.position.addScaledVector(dir, Math.max(0, t - 2.9) * Math.max(0, t - 2.9) * 520);
    cam.position.x += (Math.random() - 0.5) * w * 3; cam.position.y += (Math.random() - 0.5) * w * 3;
    cam.rotation.z += Math.sin(t * 1.3) * 0.05 * (1 - w) + w * Math.sin(t * 40) * 0.015;
    cam.fov = 52 + w * 58; cam.updateProjectionMatrix();
    A.rotation.y = t * 0.06; Bp.rotation.y = t * 0.04; moon.rotation.y = t * 0.1;
    B.setWarp(w, t);
    cv.style.filter = w > 0.05 ? `saturate(${(1 + w * 0.9).toFixed(2)}) contrast(${(1 + w * 0.25).toFixed(2)}) hue-rotate(${(Math.sin(t * 28) * w * 28).toFixed(1)}deg)` : '';
    B.flash.style.opacity = String(clampC(1 - Math.abs(t - 3.55) / 0.22, 0, 1) * 0.95 + (t > 4.55 ? smooth(4.55, 5.0, t) : 0) * 0);
    if (t > 3.0 && !titleOn) { titleOn = true; ttl.classList.add('on'); ttl.style.opacity = '1'; }
    if (t > 2.7 && !soundA) { soundA = true; try { sfx.dash(); } catch (e2) { /* ignore */ } }
    if (t > 3.5 && !soundB) { soundB = true; try { sfx.boss(); } catch (e2) { /* ignore */ } }
    ov.style.opacity = String(1 - smooth(fadeA, dur, t)); cv.style.opacity = String(1 - smooth(fadeA, dur, t));
    R.render(scene, cam);
  };
  return Object.assign(B, { step, dur, noSkip: true });
}

/* ---------------------------------------------------------------- 30 second opening cutscene */
function buildStationModel() {
  const g = new THREE.Group(), hull = new THREE.MeshStandardMaterial({ color: 0x5a6275, metalness: 0.6, roughness: 0.45 }), dark = new THREE.MeshStandardMaterial({ color: 0x2a3040, metalness: 0.5, roughness: 0.6 });
  const ringG = new THREE.Group();
  ringG.add(new THREE.Mesh(new THREE.TorusGeometry(120, 9, 12, 80), hull));
  const inner = new THREE.Mesh(new THREE.TorusGeometry(96, 3.2, 8, 64), dark); ringG.add(inner);
  ringG.rotation.x = Math.PI / 2; g.add(ringG);
  g.add(new THREE.Mesh(new THREE.SphereGeometry(27, 28, 18), hull));
  const sp1 = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 232, 8), dark); sp1.rotation.z = Math.PI / 2; g.add(sp1);
  const sp2 = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 232, 8), dark); sp2.rotation.x = Math.PI / 2; g.add(sp2);
  for (const sx of [-1, 1]) { const pnl = new THREE.Mesh(new THREE.BoxGeometry(70, 1.2, 36), new THREE.MeshStandardMaterial({ color: 0x1a2a5a, emissive: 0x0a1a44, metalness: 0.8, roughness: 0.3 })); pnl.position.set(sx * 60, 24, 0); g.add(pnl); }
  // windows around the ring
  const NW = 220, wp = new Float32Array(NW * 3), wc = new Float32Array(NW * 3), alive = [];
  for (let i = 0; i < NW; i++) { const a = (i / NW) * Math.PI * 2; wp[i * 3] = Math.cos(a) * 120; wp[i * 3 + 1] = 8.2 + (i % 2) * -16.4; wp[i * 3 + 2] = Math.sin(a) * 120; alive.push(Math.random() < 0.82 ? 0 : 1); }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(wp, 3)); wg.setAttribute('color', new THREE.BufferAttribute(wc, 3));
  const wins = new THREE.Points(wg, new THREE.PointsMaterial({ size: 4.2, vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); g.add(wins);
  g.userData.setLights = (level, t) => {   // level 0 = dead, 1 = normal
    for (let i = 0; i < NW; i++) { const on = alive[i] === 1 ? 1 : 0, fl = on ? (0.6 + 0.4 * Math.sin(t * 3 + i)) : 0.05 * (Math.sin(t * 9 + i * 7) > 0.97 ? 8 : 0); const k = (on ? level : level * 0.15) * fl; wc[i * 3] = 1 * k; wc[i * 3 + 1] = 0.82 * k; wc[i * 3 + 2] = 0.5 * k; }
    wg.attributes.color.needsUpdate = true;
  };
  return g;
}

function cineStory() {
  const B = cineBase(), { scene, cam, ov, cv, R, sun } = B;
  const planet = makePlanet(900, [[60, 40, 90], [150, 110, 200], [230, 190, 255]], 21, 4, '200,170,255', '#a98aff'); planet.position.set(-300, -500, -2600); planet.rotation.z = 0.25; scene.add(planet);
  const station = buildStationModel(); station.rotation.x = 0.35; scene.add(station);
  const sunG = mkGlow('#ffe8c0', 1400, 0.7); sunG.position.set(2400, 900, 1800); scene.add(sunG);
  // enemy swarm
  const swarm = new THREE.Group(), swarmObjs = [];
  for (let i = 0; i < 18; i++) {
    const type = ['drone', 'drone', 'dasher', 'gunner'][i % 4], info = buildEnemy(type, 11), g = info.grp; g.scale.setScalar(0.13 * 14);
    const gl = mkGlow('#ff3b4d', 14, 0.9); g.add(gl); gl.scale.multiplyScalar(1 / (0.13 * 14));
    g.userData = { ox: (Math.random() - 0.5) * 700, oy: (Math.random() - 0.5) * 220, oz: -1100 - Math.random() * 500, sp: 60 + Math.random() * 60, ph: Math.random() * 6 };
    swarm.add(g); swarmObjs.push(g);
  }
  scene.add(swarm);
  const boss = buildEnemy('boss', 34).grp; boss.scale.setScalar(0.13 * 70); boss.position.set(-650, 150, -2000); scene.add(boss);
  const bossGlow = mkGlow('#ff2e4d', 1800, 0.5); bossGlow.position.copy(boss.position); scene.add(bossGlow);
  const redL = new THREE.PointLight(0xff2a3a, 0, 3200, 1); redL.position.set(-300, 120, -900); scene.add(redL);
  // dock + player ship
  const dock = new THREE.Group(), dockMat = new THREE.MeshStandardMaterial({ color: 0x252a38, metalness: 0.6, roughness: 0.5 });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(140, 3, 320), dockMat); floor.position.y = -3; dock.add(floor);
  for (const sx of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(3, 46, 320), dockMat); wall.position.set(sx * 68, 20, 0); dock.add(wall);
    for (let i = 0; i < 9; i++) { const strip = new THREE.Mesh(new THREE.BoxGeometry(1, 2.2, 14), new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? 0xff7a3a : 0x6fd8ff })); strip.position.set(sx * 66, 24, -140 + i * 34); dock.add(strip); }
  }
  const dockL = new THREE.PointLight(0x9fd8ff, 5, 500, 1); dockL.position.set(0, 30, 10); dock.add(dockL);
  dock.position.set(6000, 0, 0); scene.add(dock);
  const ship = buildShip(shipById(profile.selectedShip), false), sg = ship.group; sg.scale.setScalar(0.165 * 4.2); scene.add(sg);
  const shipGlow = mkGlow(shipById(profile.selectedShip).color, 40, 0.0); sg.add(shipGlow);
  shipGlow.scale.multiplyScalar(1 / (0.165 * 4.2));

  const caps = [
    [0.8, 4.4, '', 'Halcyon Ring. Four thousand colonists.'],
    [4.7, 7.8, '', 'Last signal: fourteen days ago.'],
    [8.6, 12.2, '', 'Then the belt woke up.'],
    [12.6, 16.6, '', 'Something old. Something watching.'],
    [17.4, 21.0, 'COMMANDER VALE', 'Pilot. You are all we have left.'],
    [21.4, 24.8, 'COMMANDER VALE', 'Bring them home.']
  ];
  const cap = document.createElement('div'); cap.className = 'cap'; ov.appendChild(cap);
  for (const cls of ['t', 'b']) { const b = document.createElement('div'); b.className = 'bar ' + cls; ov.appendChild(b); }
  const chap = document.createElement('div'); chap.className = 'chap'; chap.innerHTML = '<small>CHAPTER 1</small>THE SILENT BELT'; ov.appendChild(chap);
  let capIdx = -1;
  const dur = 30;
  const sk = document.createElement('div'); sk.className = 'skip'; sk.textContent = 'CLICK OR PRESS ESC TO SKIP'; ov.appendChild(sk);
  const shipAt = new THREE.Vector3();

  const step = (t) => {
    const scn = t < 8 ? 0 : t < 17 ? 1 : t < 25 ? 2 : 3;
    station.visible = scn <= 1; swarm.visible = scn === 1; boss.visible = bossGlow.visible = scn === 1; dock.visible = scn === 2; planet.visible = scn < 2 || (scn === 3 && t < 27.2); sun.intensity = 1.5;
    station.rotation.y = t * 0.03; planet.rotation.y = t * 0.02;
    let warp = 0;
    if (scn === 0) {
      const a = lerpC(0.3, 1.2, t / 8), r = lerpC(300, 215, t / 8);
      cam.position.set(Math.cos(a) * r, lerpC(70, 22, t / 8), Math.sin(a) * r); cam.lookAt(0, 0, 0); cam.fov = 52;
      sg.visible = false; redL.intensity = 0;
      stationLights(0.35, t);
    } else if (scn === 1) {
      const k = (t - 8) / 9;
      cam.position.set(lerpC(250, 120, k), lerpC(60, 110, k), lerpC(520, 420, k)); cam.lookAt(lerpC(-80, -260, k), lerpC(20, 80, k), -400); cam.fov = 52 - k * 6;
      for (const g of swarmObjs) { const d = g.userData, adv = Math.min(1100, (t - 8) * d.sp * 1.8); g.position.set(d.ox - 180 + Math.sin(t * 0.8 + d.ph) * 14, d.oy + Math.sin(t * 1.3 + d.ph) * 8, d.oz + adv); g.rotation.set(0, -Math.PI / 2, 0); }
      boss.position.set(-420 + k * 120, 130 - k * 30, -1500 + k * 400); bossGlow.position.copy(boss.position); boss.rotation.y = t * 0.12;
      redL.intensity = 70 * smooth(8, 11, t); sg.visible = false;
      stationLights(0.35 * (1 - smooth(10, 13, t)), t);
    } else if (scn === 2) {
      const k = t - 17;
      sg.visible = true; sg.rotation.set(0, Math.PI / 2, 0);   // ship nose toward -z
      const launch = smooth(21.6, 24.6, t), zPos = launch * launch * -520;
      sg.position.set(6000, 3.5, zPos);
      const camZ = lerpC(110, 30, smooth(17, 21.6, t)) + (t > 21.6 ? zPos * 0.55 : 0);
      cam.position.set(6000 + lerpC(46, -30, smooth(17, 22, t)), lerpC(20, 12, smooth(17, 21, t)), camZ);
      cam.lookAt(6000, 6, zPos * 0.8 - 6); cam.fov = 52 + launch * 16;
      shipGlow.material.opacity = 0.35 + 0.35 * launch;
      ship.flames.forEach((f) => { f.gl.material.opacity = 0.5 + 0.35 * Math.sin(t * 38 + f.ph) + launch * 0.3; });
      dockL.intensity = 5 + launch * 8;
      warp = smooth(23.4, 25, t) * 0.5;
    } else {
      const k = (t - 25) / 5;
      sg.visible = true; sg.rotation.set(0, Math.PI / 2, 0); sg.position.set(0, 0, 0);
      cam.position.set(lerpC(26, 40, k), lerpC(10, 16, k), lerpC(62, 90, k)); cam.lookAt(0, 0, -30 - k * 60); cam.fov = 54;
      sg.position.z = -k * 60; shipGlow.material.opacity = 0.7; stationLights(0.3, t);
      ship.flames.forEach((f) => { f.gl.material.opacity = 0.7 + 0.3 * Math.sin(t * 38 + f.ph); });
      warp = smooth(26.6, 27.8, t);
    }
    if (t > 27.6) warp = Math.max(warp, 1 - smooth(28.4, 29.4, t)) * (t < 28.4 ? 1 : 1);
    B.setWarp(clampC(warp, 0, 1), t);
    cv.style.filter = warp > 0.1 ? `saturate(${(1 + warp * 0.8).toFixed(2)}) hue-rotate(${(Math.sin(t * 25) * warp * 20).toFixed(1)}deg)` : '';
    B.flash.style.opacity = String(clampC(1 - Math.abs(t - 27.9) / 0.35, 0, 1) * 0.95 + (t > 29.2 ? smooth(29.2, 30, t) : 0));
    // chapter card over the flash
    chap.style.opacity = String(smooth(27.9, 28.5, t) * (1 - smooth(29.3, 29.9, t)));
    // captions
    let ci = -1; for (let i = 0; i < caps.length; i++) if (t >= caps[i][0] && t < caps[i][1]) ci = i;
    if (ci !== capIdx) { capIdx = ci; cap.innerHTML = ci < 0 ? '' : (caps[ci][2] ? `<small style="color:#8fb4ff">${caps[ci][2]}</small>` : '') + caps[ci][3]; }
    cap.style.opacity = ci < 0 ? '0' : String(clampC(Math.min((t - caps[ci][0]) / 0.5, (caps[ci][1] - t) / 0.5), 0, 1));
    // fade in from black at the start
    cv.style.opacity = String(smooth(0, 0.8, t));
    R.render(scene, cam);
  };
  function stationLights(level, t) { station.userData.setLights(level, t); }
  return Object.assign(B, { step, dur });
}

/* ---------------------------------------------------------------- runner */
function cineRun(kind) {
  return new Promise((resolve) => {
    if (!cineSupported()) { resolve(false); return; }
    let c = null;
    try { c = kind === 'title' ? cineTitle() : cineStory(); } catch (e) { console.warn('cinematic failed', e); try { c && c.close(); } catch (e2) { /* ignore */ } resolve(false); return; }
    const t0 = performance.now(); let done = false, raf = 0, skipping = false, skipAt = 0;
    const finish = () => { if (done) return; done = true; cancelAnimationFrame(raf); window.removeEventListener('keydown', onKey, true); try { c.close(); } catch (e) { /* ignore */ } resolve(true); };
    const skip = () => { if (skipping) return; skipping = true; skipAt = performance.now(); };
    const onKey = (e) => { if (c.noSkip) return; if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); e.stopPropagation(); skip(); } };
    window.addEventListener('keydown', onKey, true);
    if (!c.noSkip) c.ov.addEventListener('pointerdown', skip);
    const loop = (now) => {
      if (done) return;
      let t = (now - t0) / 1000;
      try { c.step(Math.min(t, c.dur)); } catch (e) { console.warn('cinematic error', e); finish(); return; }
      if (skipping) { const f = clampC((now - skipAt) / 350, 0, 1); c.ov.style.opacity = String(1 - f); c.cv.style.opacity = String(1 - f); if (f >= 1) { finish(); return; } }
      if (t >= c.dur) { finish(); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  });
}
/* ================================================================ Duel mode
   A separate 3D flight-sim slice. Pitch/yaw/roll with a chase camera inside a glowing box arena.
   You versus one bot pilot. Five difficulties, best of 3 rounds. Totally self-contained — the main
   game is paused and resumed when the duel ends. Nothing here touches Overnaut's own simulation. */

const DUEL_DIFFS = [
  { id: 'cadet',     name: 'Cadet',     tag: 'Easy',       react: 0.9,  aim: 0.55, dodge: 0.35, fire: 0.5,  speed: 0.82, miss: 0.25, color: '#8dd0ff', reward: 1500 },
  { id: 'pilot',     name: 'Pilot',     tag: 'Standard',   react: 0.55, aim: 0.7,  dodge: 0.55, fire: 0.75, speed: 1.0,  miss: 0.45, color: '#7dffb0', reward: 6000 },
  { id: 'veteran',   name: 'Veteran',   tag: 'Hard',       react: 0.32, aim: 0.82, dodge: 0.75, fire: 0.9,  speed: 1.08, miss: 0.6,  color: '#ffd95e', reward: 28000 },
  { id: 'nightmare', name: 'Nightmare', tag: 'Brutal',     react: 0.16, aim: 0.93, dodge: 0.88, fire: 1.0,  speed: 1.18, miss: 0.78, color: '#ff6a78', reward: 140000 },
  { id: 'mimic',     name: 'Mimic',     tag: 'Adaptive',   react: 0.28, aim: 0.8,  dodge: 0.7,  fire: 0.85, speed: 1.08, miss: 0.6,  color: '#c58bff', reward: 90000, mimic: true }
];
const duelDiff = (id) => DUEL_DIFFS.find((d) => d.id === id) || DUEL_DIFFS[1];

const DUEL_CSS = `
#duelOv{position:fixed;inset:0;z-index:92;overflow:hidden;font:600 13px system-ui,-apple-system,Segoe UI,sans-serif;color:#e6ecff;pointer-events:none}
#duelCv{position:fixed;inset:0;width:100%;height:100%;z-index:91;background:#03050d;cursor:crosshair}
#duelOv .cap{position:absolute;left:12px;top:12px;pointer-events:auto;display:flex;gap:10px;align-items:center}
#duelOv .cap button{pointer-events:auto;background:rgba(10,14,24,.75);border:1px solid #2a3042;color:#dfe6ff;padding:7px 12px;border-radius:8px;font:600 12px system-ui;letter-spacing:.14em;cursor:pointer}
#duelOv .cap button:hover{background:#1a2238}
#duelOv .score{position:absolute;left:50%;top:14px;transform:translateX(-50%);display:flex;gap:18px;align-items:center;background:rgba(6,10,20,.78);border:1px solid #2a3042;padding:8px 18px;border-radius:12px}
#duelOv .score b{font-size:22px;font-weight:900}
#duelOv .score .p{color:#6fd8ff}#duelOv .score .e{color:#ff6a78}#duelOv .score span{opacity:.6;letter-spacing:.2em;font-size:11px}
#duelOv .hud{position:absolute;left:0;right:0;bottom:0;padding:16px 22px;display:grid;grid-template-columns:1fr auto 1fr;gap:18px;align-items:end;background:linear-gradient(transparent, rgba(0,0,0,.55))}
#duelOv .st{display:flex;flex-direction:column;gap:5px;min-width:180px}
#duelOv .st.r{text-align:right}
#duelOv .st small{letter-spacing:.2em;opacity:.65;font-size:10px}
#duelOv .st b{font-size:22px;font-weight:800;line-height:1}
#duelOv .st em{font-style:normal;font-size:11px;opacity:.75}
#duelOv .bars{display:flex;flex-direction:column;gap:6px;min-width:260px}
#duelOv .brow{display:flex;align-items:center;gap:8px}
#duelOv .brow i{flex:0 0 42px;letter-spacing:.2em;font-size:10px;opacity:.7;font-style:normal}
#duelOv .bb{flex:1;height:10px;background:rgba(255,255,255,.08);border-radius:5px;overflow:hidden;border:1px solid rgba(255,255,255,.08)}
#duelOv .bb span{display:block;height:100%;transition:width .18s ease}
#duelOv .bb.hp span{background:linear-gradient(90deg,#3ddc97,#9bffcf)}
#duelOv .bb.sh span{background:linear-gradient(90deg,#6fd8ff,#bfe8ff)}
#duelOv .bb.en span{background:linear-gradient(90deg,#ff6a78,#ffb3bc)}
#duelOv .ret{position:absolute;left:50%;top:50%;width:46px;height:46px;transform:translate(-23px,-23px);pointer-events:none}
#duelOv .ret svg{width:100%;height:100%;opacity:.8}
#duelOv .lock{position:absolute;width:62px;height:62px;transform:translate(-31px,-31px);border:1.5px solid #ff6a78;border-radius:4px;opacity:0;transition:opacity .1s;pointer-events:none}
#duelOv .lock.on{opacity:1}#duelOv .lock.hot{border-color:#ffc83a}
#duelOv .target{position:absolute;color:#ff6a78;font:600 10px system-ui;letter-spacing:.14em;transform:translate(-50%,-110%);text-shadow:0 1px 4px #000;pointer-events:none}
#duelOv .warn{position:absolute;left:50%;bottom:34%;transform:translateX(-50%);color:#ffc83a;font:800 13px system-ui;letter-spacing:.3em;opacity:0;transition:opacity .25s;text-shadow:0 0 12px #000}
#duelOv .warn.on{opacity:1}
#duelOv .ann{position:absolute;left:0;right:0;top:34%;text-align:center;font:900 46px/1 system-ui;letter-spacing:.14em;text-shadow:0 0 22px rgba(0,0,0,.8);opacity:0;transition:opacity .4s}
#duelOv .ann.on{opacity:1}
#duelOv .ann small{display:block;font-size:14px;letter-spacing:.3em;opacity:.8;margin-top:10px;font-weight:600}
#duelOv .end{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);min-width:360px;background:rgba(8,12,22,.94);border:1px solid #2a3042;border-radius:14px;padding:22px 26px;pointer-events:auto;text-align:center}
#duelOv .end h2{margin:0 0 6px;font-size:28px;letter-spacing:.06em}
#duelOv .end .ey{font:700 11px system-ui;letter-spacing:.3em;opacity:.7;margin-bottom:12px}
#duelOv .end .pay{margin:10px 0 16px;color:#ffd95e;font-weight:700;font-size:18px}
#duelOv .end .row{display:flex;gap:10px;justify-content:center}
#duelOv .end button{background:#1a2238;color:#e6ecff;border:1px solid #2a3042;padding:10px 18px;border-radius:10px;font:700 13px system-ui;letter-spacing:.14em;cursor:pointer}
#duelOv .end button.p{background:#f2a43a;color:#141821;border-color:#f2a43a}
#duelOv .end button:hover{filter:brightness(1.12)}
#duelOv .hint{position:absolute;left:50%;top:22%;transform:translateX(-50%);background:rgba(8,12,22,.78);border:1px solid #2a3042;padding:9px 14px;border-radius:10px;font:600 12px system-ui;letter-spacing:.06em;opacity:0;transition:opacity .4s;text-align:center;max-width:540px}
#duelOv .hint.on{opacity:1}
`;

let DUEL = null;

function duelKeys() {
  const K = {};
  const dn = (e) => { if (!DUEL || !DUEL.active) return; if (['Tab', 'KeyQ', 'KeyE', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space', 'KeyF', 'ShiftLeft', 'ControlLeft', 'KeyR'].includes(e.code)) e.preventDefault(); K[e.code] = true; };
  const up = (e) => { K[e.code] = false; };
  const bl = () => { for (const k in K) K[k] = false; };
  window.addEventListener('keydown', dn, true); window.addEventListener('keyup', up, true); window.addEventListener('blur', bl);
  return { K, detach() { window.removeEventListener('keydown', dn, true); window.removeEventListener('keyup', up, true); window.removeEventListener('blur', bl); } };
}

function duelBuildShip(ship, wreck) {
  const info = buildShip(ship, wreck);
  info.group.scale.setScalar(0.85);
  return info;
}

/* arena: a glowing box with a grid floor and asteroid clusters */
function duelBuildArena(scene) {
  const SZ = 420;   // half extent
  // grid floor and ceiling
  const gf = new THREE.GridHelper(SZ * 2, 32, 0x1e3858, 0x12223a);
  gf.position.y = -SZ; scene.add(gf);
  const gc = new THREE.GridHelper(SZ * 2, 32, 0x1e3858, 0x12223a);
  gc.position.y = SZ; scene.add(gc);
  // walls as faint planes
  const wmat = new THREE.MeshBasicMaterial({ color: 0x6fd8ff, transparent: true, opacity: 0.045, side: THREE.DoubleSide });
  const faces = [
    [SZ * 2, SZ * 2, 0, 0, -SZ, 0, 0, 0], [SZ * 2, SZ * 2, 0, 0, SZ, Math.PI, 0, 0],
    [SZ * 2, SZ * 2, -SZ, 0, 0, 0, Math.PI / 2, 0], [SZ * 2, SZ * 2, SZ, 0, 0, 0, -Math.PI / 2, 0],
    [SZ * 2, SZ * 2, 0, 0, 0, Math.PI / 2, 0, 0] // back wall already covered; skip
  ];
  for (let i = 0; i < 4; i++) {
    const f = faces[i], m = new THREE.Mesh(new THREE.PlaneGeometry(f[0], f[1]), wmat);
    m.position.set(f[2], f[3], f[4]); m.rotation.set(f[5], f[6], f[7]); scene.add(m);
  }
  // wire edges of the cube — more visible
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(SZ * 2, SZ * 2, SZ * 2)), new THREE.LineBasicMaterial({ color: 0x6fd8ff, transparent: true, opacity: 0.6 }));
  scene.add(edges);
  // asteroids
  const rocks = [];
  const geom = new THREE.IcosahedronGeometry(1, 0), mat = new THREE.MeshStandardMaterial({ color: 0x5a6378, roughness: 0.9, metalness: 0.05, flatShading: true });
  for (let i = 0; i < 24; i++) {
    const m = new THREE.Mesh(geom, mat); const r = 12 + Math.random() * 28;
    m.scale.set(r, r * 0.85, r * 1.1); m.position.set(rand(-SZ + 60, SZ - 60), rand(-SZ + 60, SZ - 60), rand(-SZ + 60, SZ - 60));
    m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6); scene.add(m);
    rocks.push({ m, r: Math.max(r, r * 0.85, r * 1.1) });
  }
  // stars (points)
  const NS = 2200, sp = new Float32Array(NS * 3);
  for (let i = 0; i < NS; i++) { const a = Math.random() * Math.PI * 2, b = Math.acos(2 * Math.random() - 1), rr = 1800 + Math.random() * 600; sp[i * 3] = rr * Math.sin(b) * Math.cos(a); sp[i * 3 + 1] = rr * Math.cos(b); sp[i * 3 + 2] = rr * Math.sin(b) * Math.sin(a); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xcfe4ff, size: 1.6, sizeAttenuation: false, depthWrite: false })));
  // nebula glow
  const gl = mkGlow('#4a2a9a', 1800, 0.35); gl.position.set(-900, 300, -1600); scene.add(gl);
  const gl2 = mkGlow('#9a2a6a', 1800, 0.3); gl2.position.set(1100, -200, -1400); scene.add(gl2);
  return { SZ, rocks };
}

function duelOpen(diffId) {
  if (DUEL) duelClose();
  if (!window.THREE) { toast && toast('3D not available', 'This browser can\'t load the duel.', 'bad'); return; }
  const diff = duelDiff(diffId);
  const cv = document.createElement('canvas'); cv.id = 'duelCv';
  const ov = document.createElement('div'); ov.id = 'duelOv';
  if (!document.getElementById('duelCss')) { const st = document.createElement('style'); st.id = 'duelCss'; st.textContent = DUEL_CSS; document.head.appendChild(st); }
  document.body.append(cv, ov);
  // UI chrome
  ov.innerHTML = `
    <div class="cap"><button data-act="duelQuit">LEAVE DUEL</button></div>
    <div class="score"><div class="p"><span>YOU</span> <b id="duelPwin">0</b></div><span>ROUND <i id="duelRnd">1</i></span><div class="e"><b id="duelEwin">0</b> <span>${diff.name.toUpperCase()}</span></div></div>
    <div class="ret"><svg viewBox="0 0 46 46" fill="none" stroke="#6fd8ff" stroke-width="1.5"><circle cx="23" cy="23" r="12"/><path d="M23 4v6M23 36v6M4 23h6M36 23h6"/></svg></div>
    <div class="lock" id="duelLock"></div>
    <div class="target" id="duelName">${diff.name.toUpperCase()} :: ${(diff.name + '-07').toUpperCase()}</div>
    <div class="warn" id="duelWarn">◄ APPROACHING WALL ►</div>
    <div class="ann" id="duelAnn">ROUND 1<small>GET READY</small></div>
    <div class="hint" id="duelHint">MOUSE to steer or W/S/A/D/arrows &middot; Q/E roll &middot; SHIFT faster / CTRL slower &middot; CLICK or SPACE to shoot &middot; F missile</div>
    <div class="hud">
      <div class="st"><small>SPEED</small><b id="duelSpd">0</b><em>m/s</em></div>
      <div class="bars">
        <div class="brow"><i>HULL</i><div class="bb hp"><span id="duelHull" style="width:100%"></span></div></div>
        <div class="brow"><i>SHLD</i><div class="bb sh"><span id="duelShld" style="width:100%"></span></div></div>
        <div class="brow"><i>FOE</i><div class="bb en"><span id="duelFoe" style="width:100%"></span></div></div>
      </div>
      <div class="st r"><small>ALTITUDE</small><b id="duelAlt">0</b><em>pitch <i id="duelPit">0</i>° &middot; roll <i id="duelRol">0</i>°</em></div>
    </div>`;
  ov.addEventListener('click', (e) => { const t = e.target.closest('[data-act]'); if (!t) return; const a = t.dataset.act; if (a === 'duelQuit') duelClose(); if (a === 'duelRematch') { duelClose(); setTimeout(() => duelOpen(diff.id), 60); } if (a === 'duelNext') duelNextRound(); if (a === 'duelLobby') duelClose(); });
  const R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: false, powerPreference: 'high-performance' });
  R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); R.setSize(window.innerWidth, window.innerHeight, false);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x03050d); scene.fog = new THREE.Fog(0x03050d, 220, 820);
  const cam = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.4, 3600); scene.add(cam);
  scene.add(new THREE.AmbientLight(0x4a5888, 1.0));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.8); sun.position.set(400, 300, 400); scene.add(sun);
  const rim = new THREE.DirectionalLight(0x6fa8ff, 1.1); rim.position.set(-300, -200, -400); scene.add(rim);
  const arena = duelBuildArena(scene);

  // ships
  const pShip = shipById(profile.selectedShip);
  const eShipPool = SHIPS.filter((s) => s.id !== pShip.id);
  const eShip = Object.assign({}, eShipPool[DUEL_DIFFS.indexOf(diff) % eShipPool.length] || pShip, { color: diff.color, accent: '#ffffff' });
  const pInfo = duelBuildShip(pShip, false), eInfo = duelBuildShip(eShip, false);
  scene.add(pInfo.group); scene.add(eInfo.group);
  // bright glows under each ship so they read at a glance in any lighting
  const pGlow = mkGlow(pShip.color, 22, 0.75); pInfo.group.add(pGlow);
  const eGlow = mkGlow(diff.color, 22, 0.8); eInfo.group.add(eGlow);

  const keys = duelKeys();
  const mouse = { x: window.innerWidth / 2, y: window.innerHeight / 2, on: false, down: false };
  const mm = (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.on = true; };
  const md = (e) => { mouse.down = true; };
  const mu = (e) => { mouse.down = false; };
  const ml = () => { mouse.on = false; };
  cv.addEventListener('mousemove', mm); cv.addEventListener('mousedown', md); cv.addEventListener('mouseup', mu); cv.addEventListener('mouseleave', ml);
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  const H = {
    pwin: ov.querySelector('#duelPwin'), ewin: ov.querySelector('#duelEwin'), rnd: ov.querySelector('#duelRnd'),
    hull: ov.querySelector('#duelHull'), shld: ov.querySelector('#duelShld'), foe: ov.querySelector('#duelFoe'),
    spd: ov.querySelector('#duelSpd'), alt: ov.querySelector('#duelAlt'), pit: ov.querySelector('#duelPit'), rol: ov.querySelector('#duelRol'),
    lock: ov.querySelector('#duelLock'), name: ov.querySelector('#duelName'), warn: ov.querySelector('#duelWarn'), ann: ov.querySelector('#duelAnn'), hint: ov.querySelector('#duelHint')
  };

  // physics state for a pilot
  const makePilot = (isBot) => ({
    pos: new THREE.Vector3(), vel: new THREE.Vector3(), q: new THREE.Quaternion(),
    yaw: 0, pit: 0, rol: 0,                  // control intents
    speed: 60, throttle: 0.6,                // m/s
    hull: 100, maxHull: 100, shld: 100, maxShld: 100, shldRegenT: 0,
    canFire: 0, canMiss: 0, cdFire: 0.18, cdMiss: 4.5,
    bot: isBot, dead: false, invuln: 0, aimEyeRight: new THREE.Vector3(1, 0, 0)
  });
  const P = makePilot(false), E = makePilot(true);

  // projectiles: cannon bolts and homing missiles
  const bolts = [], miss = [], parts = [];
  const boltGeom = new THREE.CylinderGeometry(0.4, 0.4, 7, 6); boltGeom.rotateX(Math.PI / 2);
  const mkBolt = (color) => new THREE.Mesh(boltGeom, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 }));
  const mkMiss = (color) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.7, 3, 10), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, metalness: 0.4, roughness: 0.4 }));
    body.rotation.x = Math.PI / 2; g.add(body);
    const tr = mkGlow(color, 14, 0.9); tr.scale.setScalar(1); g.add(tr); g.userData.tr = tr; return g;
  };
  const fireBolt = (from, dir, owner, color) => {
    const b = mkBolt(color); b.position.copy(from); b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().normalize()); scene.add(b);
    bolts.push({ m: b, vel: dir.clone().multiplyScalar(420), life: 2.4, owner, dmg: 7 });
    try { sfx.shot && sfx.shot(); } catch (e) { /* ignore */ }
  };
  const fireMiss = (from, dir, owner, target, color) => {
    const g = mkMiss(color); g.position.copy(from); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir.clone().normalize()); scene.add(g);
    miss.push({ g, vel: dir.clone().multiplyScalar(140), life: 5.5, owner, target, dmg: 34, armT: 0.3, color });
    try { sfx.boss && sfx.boss(); } catch (e) { /* ignore */ }
  };

  // round and match state
  const state = { active: true, round: 1, pw: 0, ew: 0, phase: 'count', phaseT: 2.8, endShown: false, lastShot: 0, lastHit: 0, paused: false, flash: 0 };
  // pilot-mimic stats (for the Mimic difficulty)
  const mimic = { dist: 50, aggr: 0.5, samples: 0, dodgeLeft: 0, lastYawSign: 0 };

  function placeShips() {
    const S = arena.SZ;
    P.pos.set(-140, 0, 140); P.vel.set(0, 0, 0); P.yaw = 0; P.pit = 0; P.rol = 0; P.speed = 60; P.throttle = 0.6;
    P.hull = P.maxHull; P.shld = P.maxShld; P.invuln = 2.2; P.dead = false;
    P.q.setFromEuler(new THREE.Euler(0, Math.PI / 4, 0));
    E.pos.set(160, 20, -160); E.vel.set(0, 0, 0); E.yaw = 0; E.pit = 0; E.rol = 0; E.speed = 60 * diff.speed; E.throttle = 0.7;
    E.hull = E.maxHull; E.shld = E.maxShld; E.invuln = 2.2; E.dead = false;
    E.q.setFromEuler(new THREE.Euler(0, -Math.PI / 1.4, 0));
    bolts.forEach((b) => scene.remove(b.m)); bolts.length = 0;
    miss.forEach((m) => scene.remove(m.g)); miss.length = 0;
    parts.forEach((p) => scene.remove(p.m)); parts.length = 0;
    H.hint.classList.toggle('on', state.round === 1);
  }

  function showAnn(title, sub, dur) { H.ann.innerHTML = `${title}<small>${sub}</small>`; H.ann.classList.add('on'); clearTimeout(H.ann._t); H.ann._t = setTimeout(() => H.ann.classList.remove('on'), (dur || 1800)); }

  function endRound(winnerIsPlayer) {
    if (state.phase !== 'play') return;
    state.phase = 'post'; state.phaseT = 2.2;
    if (winnerIsPlayer) { state.pw++; H.pwin.textContent = state.pw; showAnn('ROUND WON', 'YOU LIVE TO FLY AGAIN'); }
    else { state.ew++; H.ewin.textContent = state.ew; showAnn('ROUND LOST', 'BOT TAKES THE ROUND'); }
    try { sfx[winnerIsPlayer ? 'crate' : 'deny'] && sfx[winnerIsPlayer ? 'crate' : 'deny'](); } catch (e) { /* ignore */ }
  }
  function duelNextRound() {
    if (state.pw >= 2 || state.ew >= 2) { showEnd(); return; }
    state.round++; state.phase = 'count'; state.phaseT = 2.2; H.rnd.textContent = state.round;
    placeShips(); ov.querySelector('#duelEnd') && ov.querySelector('#duelEnd').remove();
  }
  function showEnd() {
    const win = state.pw > state.ew; state.phase = 'end';
    const diffMul = win ? 1 : 0.15;
    const pay = Math.round(diff.reward * diffMul);
    if (win) { earn(pay); addPilotXp(Math.round(diff.reward * 0.015)); try { sfx.crate && sfx.crate(); } catch (e) { /* ignore */ } }
    profile.stats.runs = (profile.stats.runs || 0) + 1; save();
    const d = document.createElement('div'); d.className = 'end'; d.id = 'duelEnd';
    d.innerHTML = `<div class="ey">MATCH ${win ? 'WON' : 'LOST'} &middot; ${diff.name.toUpperCase()}</div>
      <h2>${win ? 'VICTORY' : 'DEFEAT'}</h2>
      <div class="pay">${win ? '+' : 'Consolation '}${fmt(pay)} shards</div>
      <div class="row"><button data-act="duelLobby">HANGAR</button><button class="p" data-act="duelRematch">REMATCH</button></div>`;
    ov.appendChild(d);
  }

  /* ---------------- flight physics (per pilot) ---------------- */
  const _tmp = new THREE.Vector3(), _fwd = new THREE.Vector3(0, 0, -1), _up = new THREE.Vector3(0, 1, 0), _right = new THREE.Vector3(1, 0, 0);
  function stepPilot(p, dt) {
    if (p.dead) { p.vel.y -= dt * 14; p.pos.addScaledVector(p.vel, dt); return; }
    // turn rates scale with difficulty for bot, ship for both
    const yawRate = 2.4, pitRate = 2.3, rolRate = 3.2;
    const eul = new THREE.Euler(p.pit * pitRate * dt, p.yaw * yawRate * dt, p.rol * rolRate * dt, 'YXZ');
    const dq = new THREE.Quaternion().setFromEuler(eul);
    p.q.multiply(dq); p.q.normalize();
    const minS = 20, maxS = 170, acc = 60;
    const target = minS + (maxS - minS) * p.throttle;
    p.speed += clamp(target - p.speed, -acc * dt, acc * dt);
    _fwd.set(0, 0, -1).applyQuaternion(p.q);
    p.vel.copy(_fwd).multiplyScalar(p.speed);
    p.pos.addScaledVector(p.vel, dt);
    // arena box: steer back if near wall, hard clamp at the edge
    const S = arena.SZ - 10;
    for (const ax of ['x', 'y', 'z']) if (Math.abs(p.pos[ax]) > S) { p.pos[ax] = Math.sign(p.pos[ax]) * S; if (p === P) state.flash = 0.6; }
    // asteroid collision: push out and hit hull
    for (const r of arena.rocks) {
      const dx = p.pos.x - r.m.position.x, dy = p.pos.y - r.m.position.y, dz = p.pos.z - r.m.position.z;
      const d = Math.hypot(dx, dy, dz), rr = r.r + 6;
      if (d < rr) {
        const n = 1 / (d || 1); p.pos.x = r.m.position.x + dx * n * rr; p.pos.y = r.m.position.y + dy * n * rr; p.pos.z = r.m.position.z + dz * n * rr;
        if (p.invuln <= 0) { damagePilot(p, 10, p === P); p.invuln = 0.8; }
      }
    }
    if (p.invuln > 0) p.invuln -= dt;
    // shield regen after no recent hits
    p.shldRegenT -= dt;
    if (p.shldRegenT <= 0 && p.shld < p.maxShld) p.shld = Math.min(p.maxShld, p.shld + dt * 14);
    if (p.canFire > 0) p.canFire -= dt;
    if (p.canMiss > 0) p.canMiss -= dt;
    // apply the orientation to the model
    (p === P ? pInfo.group : eInfo.group).position.copy(p.pos);
    (p === P ? pInfo.group : eInfo.group).quaternion.copy(p.q);
    // the ship model points +x in Overnaut world; rotate it so the nose matches -z here
    (p === P ? pInfo.group : eInfo.group).rotateY(Math.PI / 2);
  }

  function damagePilot(p, dmg, isPlayer) {
    if (p.dead) return;
    p.shldRegenT = 3.5;
    if (p.shld > 0) {
      const absorbed = Math.min(p.shld, dmg); p.shld -= absorbed; dmg -= absorbed;
      try { sfx.power && sfx.power(); } catch (e) { /* ignore */ }
    }
    if (dmg > 0) { p.hull -= dmg; try { sfx.hurt && sfx.hurt(); } catch (e) { /* ignore */ } if (isPlayer) state.flash = 0.8; }
    if (p.hull <= 0 && !p.dead) { p.dead = true; p.hull = 0; explodeShip(p === P ? pInfo.group.position : eInfo.group.position, p === P ? pShip.color : eShip.color); endRound(p !== P); }
  }

  function explodeShip(pos, color) {
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.2), new THREE.MeshBasicMaterial({ color }));
      m.position.copy(pos); scene.add(m);
      parts.push({ m, vel: new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(20, 80)), life: 1.4, rot: new THREE.Vector3(rand(-6, 6), rand(-6, 6), rand(-6, 6)) });
    }
    const fl = mkGlow(color, 90, 0.95); fl.position.copy(pos); scene.add(fl);
    parts.push({ m: fl, vel: new THREE.Vector3(), life: 0.6, fade: true });
  }

  /* ---------------- bot AI ---------------- */
  const bot = { react: 0, decideT: 0, barrelT: 0, barrelDir: 0, lastPshld: 100, pSpeed: 60 };
  function stepBot(dt) {
    if (E.dead) { E.yaw = 0; E.pit = 0; E.rol = 0; E.throttle = 0; return; }
    bot.react -= dt;
    // vector to player
    const toP = _tmp.copy(P.pos).sub(E.pos);
    const dist = toP.length(); const dir = toP.clone().normalize();
    _fwd.set(0, 0, -1).applyQuaternion(E.q);
    const aimErr = _fwd.angleTo(dir);   // radians 0..pi
    // desired heading: lead the player slightly
    const leadT = clamp(dist / 480, 0, 0.9);
    const leadPt = _tmp.copy(P.pos).addScaledVector(P.vel, leadT * (diff.aim + 0.2));
    const want = leadPt.clone().sub(E.pos).normalize();
    // bank-to-turn: compare want vs forward in local space
    const inv = E.q.clone().invert();
    const local = want.clone().applyQuaternion(inv);
    const yawCmd = clamp(-local.x * 2, -1, 1);
    const pitCmd = clamp(local.y * 2, -1, 1);
    // add dodging: if player's forward points at us and we are close, roll+yaw randomly
    const pFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(P.q);
    const pAim = pFwd.dot(dir.clone().negate());
    const underFire = pAim > 0.9 && dist < 240;
    if (underFire && bot.barrelT <= 0 && Math.random() < diff.dodge * dt * 2.5) { bot.barrelT = 0.6 + Math.random() * 0.4; bot.barrelDir = Math.random() < 0.5 ? -1 : 1; }
    if (bot.barrelT > 0) { bot.barrelT -= dt; E.rol = bot.barrelDir; E.yaw = bot.barrelDir * 0.7; E.pit = Math.sin(bot.barrelT * 10) * 0.6; }
    else { E.rol = clamp(-yawCmd * 0.8, -1, 1); E.yaw = yawCmd * (0.7 + diff.dodge * 0.5); E.pit = pitCmd * 0.8; }
    // throttle: close at medium distance, hold at short
    E.throttle = dist > 200 ? 1.0 : dist > 100 ? 0.75 : 0.55;
    // mimic adaptation: remember how often the player gets within range and picks fights
    if (diff.mimic) {
      mimic.samples++; mimic.dist = mimic.dist * 0.995 + dist * 0.005; const near = dist < 180 ? 1 : 0; mimic.aggr = mimic.aggr * 0.995 + near * 0.005;
      E.throttle = clamp(0.55 + mimic.aggr * 0.5, 0.55, 1.0);
    }
    // weapons: fire cannon when aim is good and we are in range
    if (E.canFire <= 0 && aimErr < (0.12 + (1 - diff.aim) * 0.25) && dist < 340) {
      const bOff = _fwd.clone().multiplyScalar(6).add(E.pos);
      const shoot = dir.clone(); if (Math.random() > diff.aim) { shoot.x += rand(-0.08, 0.08); shoot.y += rand(-0.08, 0.08); shoot.normalize(); }
      fireBolt(bOff, shoot, 'E', diff.color);
      E.canFire = 0.22 / Math.max(0.4, diff.fire);
    }
    // missile every so often if close enough and we have a line
    if (E.canMiss <= 0 && dist < 420 && dist > 60 && Math.random() < diff.miss * dt * 0.8) {
      const bOff = _fwd.clone().multiplyScalar(6).add(E.pos);
      fireMiss(bOff, dir, 'E', P, '#ff8ea0'); E.canMiss = E.cdMiss * (1.4 - diff.fire * 0.5);
    }
  }

  function stepPlayerInput(dt) {
    if (P.dead) { P.yaw = 0; P.pit = 0; P.rol = 0; P.throttle = 0.2; return; }
    const K = keys.K;
    // Keyboard first — W/S or arrows for pitch, A/D or arrows for yaw, Q/E for roll
    P.pit = (K.KeyW || K.ArrowUp ? -1 : 0) + (K.KeyS || K.ArrowDown ? 1 : 0);
    P.yaw = (K.KeyA || K.ArrowLeft ? 1 : 0) + (K.KeyD || K.ArrowRight ? -1 : 0);
    P.rol = (K.KeyQ ? 1 : 0) + (K.KeyE ? -1 : 0);
    // Mouse steering: when the mouse is on the canvas, add to pitch/yaw by its offset from center
    if (mouse.on) {
      const mx = (mouse.x / window.innerWidth) * 2 - 1, my = (mouse.y / window.innerHeight) * 2 - 1;
      const dz = 0.1;
      if (Math.abs(mx) > dz) P.yaw += -Math.sign(mx) * (Math.abs(mx) - dz) * 1.4;
      if (Math.abs(my) > dz) P.pit += Math.sign(my) * (Math.abs(my) - dz) * 1.4;
      P.pit = clamp(P.pit, -1.5, 1.5); P.yaw = clamp(P.yaw, -1.5, 1.5);
    }
    if (K.ShiftLeft) P.throttle = Math.min(1, P.throttle + dt * 1.2);
    if (K.ControlLeft) P.throttle = Math.max(0, P.throttle - dt * 1.2);
    if ((K.Space || mouse.down) && P.canFire <= 0) {
      _fwd.set(0, 0, -1).applyQuaternion(P.q);
      const bOff = _fwd.clone().multiplyScalar(6).add(P.pos);
      fireBolt(bOff, _fwd.clone(), 'P', '#6fd8ff'); P.canFire = P.cdFire;
    }
    if (K.KeyF && P.canMiss <= 0) {
      _fwd.set(0, 0, -1).applyQuaternion(P.q);
      const bOff = _fwd.clone().multiplyScalar(6).add(P.pos);
      fireMiss(bOff, _fwd.clone(), 'P', E, '#9fe9ff'); P.canMiss = P.cdMiss;
    }
  }

  /* ---------------- projectiles ---------------- */
  function stepProjectiles(dt) {
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i]; b.life -= dt;
      b.m.position.addScaledVector(b.vel, dt);
      const tgt = b.owner === 'P' ? E : P;
      const d = b.m.position.distanceTo(tgt === P ? pInfo.group.position : eInfo.group.position);
      if (d < 4) { damagePilot(tgt, b.dmg, tgt === P); scene.remove(b.m); bolts.splice(i, 1); continue; }
      let hitRock = false; for (const r of arena.rocks) if (b.m.position.distanceTo(r.m.position) < r.r + 1) { hitRock = true; break; }
      if (b.life <= 0 || hitRock) { scene.remove(b.m); bolts.splice(i, 1); }
    }
    for (let i = miss.length - 1; i >= 0; i--) {
      const m = miss[i]; m.life -= dt; m.armT -= dt;
      // home toward target
      const t = m.target, tp = t === P ? pInfo.group.position : eInfo.group.position;
      const dir = tp.clone().sub(m.g.position);
      const dd = dir.length(); dir.normalize();
      const turn = 2.2;
      const vdir = m.vel.clone().normalize();
      const newDir = vdir.clone().multiplyScalar(1 - turn * dt).add(dir.clone().multiplyScalar(turn * dt)).normalize();
      const sp = Math.min(260, m.vel.length() + 90 * dt);
      m.vel.copy(newDir).multiplyScalar(sp);
      m.g.position.addScaledVector(m.vel, dt);
      m.g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), newDir);
      if (dd < 5 && m.armT <= 0) { damagePilot(t, m.dmg, t === P); explodeShip(m.g.position.clone(), m.color); scene.remove(m.g); miss.splice(i, 1); continue; }
      let hitRock = false; for (const r of arena.rocks) if (m.g.position.distanceTo(r.m.position) < r.r + 2) { hitRock = true; break; }
      if (m.life <= 0 || hitRock) { explodeShip(m.g.position.clone(), m.color); scene.remove(m.g); miss.splice(i, 1); }
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.life -= dt;
      p.m.position.addScaledVector(p.vel, dt);
      if (p.rot) p.m.rotation.set(p.m.rotation.x + p.rot.x * dt, p.m.rotation.y + p.rot.y * dt, p.m.rotation.z + p.rot.z * dt);
      if (p.fade && p.m.material) p.m.material.opacity = Math.max(0, p.life / 0.6);
      if (p.life <= 0) { scene.remove(p.m); parts.splice(i, 1); }
    }
  }

  /* ---------------- chase camera ---------------- */
  const camOff = new THREE.Vector3(0, 16, 58);
  function stepCamera(dt) {
    _fwd.set(0, 0, -1).applyQuaternion(P.q);
    _up.set(0, 1, 0).applyQuaternion(P.q);
    const back = _fwd.clone().multiplyScalar(-camOff.z);
    const up = _up.clone().multiplyScalar(camOff.y);
    const target = P.pos.clone().add(back).add(up);
    cam.position.lerp(target, Math.min(1, dt * 7.5));
    const look = P.pos.clone().addScaledVector(_fwd, 40);
    cam.lookAt(look);
    // a little banking
    cam.up.copy(_up);
    cam.fov = 66 + Math.min(10, (P.speed - 60) * 0.12); cam.updateProjectionMatrix();
  }

  /* ---------------- HUD sync ---------------- */
  function syncHud() {
    H.hull.style.width = Math.max(0, (P.hull / P.maxHull) * 100) + '%';
    H.shld.style.width = Math.max(0, (P.shld / P.maxShld) * 100) + '%';
    H.foe.style.width = Math.max(0, (E.hull / E.maxHull) * 100) + '%';
    H.spd.textContent = Math.round(P.speed);
    H.alt.textContent = Math.round(P.pos.y);
    // pitch and roll from the forward and right vectors
    _fwd.set(0, 0, -1).applyQuaternion(P.q); const pit = Math.round(Math.asin(clamp(_fwd.y, -1, 1)) * 180 / Math.PI);
    _right.set(1, 0, 0).applyQuaternion(P.q); const rol = Math.round(Math.atan2(_right.y, Math.sqrt(_right.x * _right.x + _right.z * _right.z)) * 180 / Math.PI);
    H.pit.textContent = pit; H.rol.textContent = rol;
    // target lock marker in screen space
    const ep = eInfo.group.position.clone().project(cam);
    const onScr = ep.z > 0 && ep.z < 1 && Math.abs(ep.x) < 1 && Math.abs(ep.y) < 1;
    if (onScr) {
      const sx = (ep.x * 0.5 + 0.5) * window.innerWidth, sy = (-ep.y * 0.5 + 0.5) * window.innerHeight;
      H.lock.style.left = sx + 'px'; H.lock.style.top = sy + 'px'; H.lock.classList.add('on');
      _fwd.set(0, 0, -1).applyQuaternion(P.q);
      const toE = eInfo.group.position.clone().sub(P.pos).normalize();
      H.lock.classList.toggle('hot', _fwd.dot(toE) > 0.985);
      H.name.style.left = sx + 'px'; H.name.style.top = sy + 'px'; H.name.style.display = '';
    } else { H.lock.classList.remove('on'); H.name.style.display = 'none'; }
    // wall warning
    const near = Math.max(Math.abs(P.pos.x), Math.abs(P.pos.y), Math.abs(P.pos.z)) > arena.SZ - 60;
    H.warn.classList.toggle('on', near);
    // red hit flash
    if (state.flash > 0) { state.flash -= 1 / 60; ov.style.background = `rgba(255,0,0,${(state.flash * 0.25).toFixed(3)})`; } else ov.style.background = '';
  }

  /* ---------------- main loop ---------------- */
  let last = performance.now(), rafId = 0;
  placeShips(); showAnn('ROUND 1', 'GET READY');
  setTimeout(() => H.hint.classList.remove('on'), 9000);
  function frame(now) {
    if (!DUEL || DUEL.id !== state) { return; }
    const dt = Math.min(0.033, (now - last) / 1000); last = now;
    if (state.phase === 'count') { state.phaseT -= dt; if (state.phaseT <= 0) { state.phase = 'play'; showAnn('FIGHT', ''); } }
    else if (state.phase === 'play') { stepPlayerInput(dt); stepBot(dt); stepPilot(P, dt); stepPilot(E, dt); stepProjectiles(dt); }
    else if (state.phase === 'post') { state.phaseT -= dt; stepPilot(P, dt); stepPilot(E, dt); stepProjectiles(dt); if (state.phaseT <= 0) duelNextRound(); }
    else if (state.phase === 'end') { stepPilot(P, dt); stepPilot(E, dt); stepProjectiles(dt); if (!state.endShown) { state.endShown = true; } }
    stepCamera(dt);
    syncHud();
    try { R.render(scene, cam); } catch (e) { console.warn('duel render', e); }
    rafId = requestAnimationFrame(frame);
  }
  const onResize = () => { R.setSize(window.innerWidth, window.innerHeight, false); cam.aspect = window.innerWidth / window.innerHeight; cam.updateProjectionMatrix(); };
  window.addEventListener('resize', onResize);
  DUEL = { id: state, close() {
    cancelAnimationFrame(rafId); keys.detach(); window.removeEventListener('resize', onResize);
    scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); }); } });
    try { R.dispose(); R.forceContextLoss(); } catch (e) { /* ignore */ }
    cv.remove(); ov.remove();
  } };
  rafId = requestAnimationFrame(frame);
}

function duelClose() { if (DUEL) { DUEL.close(); DUEL = null; } }

function duelPanel() {
  const rows = DUEL_DIFFS.map((d) => `<div class="duel-row"><b style="color:${d.color}">${d.name}</b><span class="muted">${d.tag}${d.mimic ? ' &middot; adapts to your style' : ''}</span><button class="btn ${d.id === 'pilot' ? 'primary' : 'ghost'}" data-act="duelStart" data-id="${d.id}">Fight &middot; +${fmt(d.reward)}</button></div>`).join('');
  return `<div class="panel pad">
    <div class="eyebrow">DUEL &middot; 3D FLIGHT</div>
    <h2 style="margin:4px 0 6px">Face a bot pilot in a box arena</h2>
    <p class="muted" style="margin:0 0 12px">Chase-camera flight with pitch, yaw and roll. Best of 3 rounds against a computer pilot. Five difficulties, from Cadet to Nightmare, plus Mimic, which adapts to how you fly. Win pays shards.</p>
    ${rows}
    <p class="muted" style="margin:10px 0 0;font-size:11px">Controls: move your mouse to steer, or use W/A/S/D or arrow keys. Q/E to roll. Hold SHIFT to speed up, CTRL to slow down. Click or press SPACE to fire. F for a homing missile.</p>
  </div>`;
}
Object.assign(ACT, { duelStart: (d) => duelOpen(d.id) });

/* ---- HUD ---- */
const H = {};
['hudXpBar', 'hudWaveLbl', 'hudScore', 'hudBest', 'hudQuestText', 'hudQuestProg', 'hudHull', 'hudShield', 'hudShards', 'bossBar', 'bossName', 'bossFill', 'hint',
  'comboBox', 'hudCombo', 'hudComboTier', 'hudComboBar', 'hudLink', 'hudLvl', 'hudXpText', 'upgradeBtn', 'upgradeCount', 'dashBtn', 'dashCd', 'novaBtn', 'novaCd', 'squad', 'netInfo']
  .forEach((id) => { H[id] = document.getElementById(id); });
const setText = (el, v) => { if (el._v !== v) { el._v = v; el.textContent = v; } };
const setW = (el, pct) => { const v = Math.round(clamp(pct, 0, 100) * 10) / 10; if (el._w !== v) { el._w = v; el.style.width = v + '%'; } };
const pipsHtml = (hull, max) => Array.from({ length: max }, (_, i) => `<i class="pip ${i < hull ? 'on' : ''}"></i>`).join('');

/* switches the HUD layout between solo and squad play */
function applyHudMode() {
  const g = G;
  if (!g) return;
  H.hudHull.classList.toggle('hidden', g.multi);
  if (g.multi) H.hudShield.classList.add('hidden');
  H.squad.classList.toggle('hidden', !g.multi);
  H.squad.innerHTML = ''; g.sqRefs = null;
  H.dashBtn.classList.toggle('hidden', !!g.coop);
  H.netInfo.classList.toggle('hidden', !g.net);
  H.netInfo._v = undefined;
  const nk = document.querySelector('#novaBtn .k-nova'); if (nk) nk.textContent = g.coop ? 'E or /' : 'Space';
  H.hudBest._v = undefined; H.hudLink.classList.add('hidden');
}

function buildSquad(g) {
  H.squad.innerHTML = g.players.map((p) => `<div class="sq" style="--pc:${p.col}">
    <i class="sq-dot"></i><b class="sq-name">${esc(p.name)}</b><span class="sq-pips"></span>
    <span class="sq-sh hidden"><svg class="ic"><use href="#i-shield"/></svg></span>
    <span class="sq-dash"><i></i></span>${g.coop ? `<span class="sq-keys">${p.ctrl === 'p1' ? 'WASD Q' : 'ARROWS .'}</span>` : ''}</div>`).join('');
  g.sqRefs = Array.from(H.squad.children).map((el) => ({ el, pips: el.querySelector('.sq-pips'), sh: el.querySelector('.sq-sh'), dash: el.querySelector('.sq-dash i'), key: '' }));
}

let autoTag = null;
function syncAutoTag(g) {
  if (!autoTag) {
    autoTag = document.createElement('div'); autoTag.id = 'autoTag';
    autoTag.style.cssText = 'position:absolute;left:50%;bottom:14px;transform:translateX(-50%);padding:5px 14px;border-radius:999px;font:700 11px system-ui,sans-serif;letter-spacing:.12em;background:rgba(8,10,18,.72);border:1px solid #2a3042;pointer-events:none;z-index:5;white-space:nowrap';
    (document.querySelector('.hud') || document.body).appendChild(autoTag);
  }
  const me = myPlayer(); let txt, col;
  if (!me || me.mods.blaster <= 0 && !me.mods.orbitals && !me.mods.tesla) { txt = 'NO CANNON'; col = '#ff8a8a'; }
  else if (g.t - (g.lastManualT || -9) < 0.35) { txt = 'MANUAL FIRE'; col = '#ffd95e'; }
  else if (g.t - (g.lastShotT || -9) < 0.5) { txt = 'FIRING'; col = '#7dffb0'; }
  else { txt = isTouch ? 'AUTO-FIRE ON' : 'AUTO-FIRE ON   |   HOLD F TO AIM'; col = '#9fb3d9'; }
  if (autoTag.textContent !== txt) autoTag.textContent = txt;
  if (autoTag.style.color !== col) autoTag.style.color = col;
}
function syncHud() {
  const g = G;
  if (!g) return;
  syncAutoTag(g);
  const me = myPlayer();
  setText(H.hudScore, fmtFull(g.score));
  setText(H.hudWaveLbl, g.mode === 'blitz' ? `${Math.ceil(g.timeLeft)}s left` : `Wave ${g.wave}`);
  let rs = 0;
  for (const p of g.players) if (p.local) rs += p.runShards;
  setText(H.hudShards, fmt(rs));

  /* personal best tracker: a target to beat every run */
  const best = g.best || 0;
  if (best > 0) {
    const beat = g.score > best;
    setText(H.hudBest, beat ? 'NEW BEST' : `Best ${fmt(best)}`);
    H.hudBest.classList.toggle('beat', beat);
    setBestBar(g, best);
  } else setText(H.hudBest, '');

  if (g.multi) {
    if (!g.sqRefs) buildSquad(g);
    g.players.forEach((p, i) => {
      const r = g.sqRefs[i];
      if (!r) return;
      const k = `${p.hull}/${p.maxHull}/${p.left ? 1 : 0}`;
      if (r.key !== k) {
        r.key = k;
        r.pips.innerHTML = p.left ? '<em>left</em>' : pipsHtml(p.hull, p.maxHull);
        r.el.classList.toggle('down', p.hull <= 0);
        r.pips.classList.toggle('low', p.hull === 1 && p.maxHull > 1);
      }
      r.sh.classList.toggle('hidden', !p.shield || p.hull <= 0);
      setW(r.dash, p.dashCd <= 0 ? 100 : (1 - p.dashCd / p.dashMax) * 100);
      r.el.classList.toggle('ready', p.dashCd <= 0 && p.hull > 0);
    });
  } else {
    const hk = `${me.hull}/${me.maxHull}`;
    if (g.hullKey !== hk) {
      g.hullKey = hk;
      H.hudHull.innerHTML = pipsHtml(me.hull, me.maxHull);
      H.hudHull.classList.toggle('low', me.hull === 1 && me.maxHull > 1);
    }
    H.hudShield.classList.toggle('hidden', !me.shield);
  }

  if (g.story) syncStoryHud(g);
  if (g.quest) { setText(H.hudQuestText, g.quest.text); setText(H.hudQuestProg, `${g.quest.progress}/${g.quest.target}`); }

  setText(H.hudCombo, `x${g.combo}`);
  const tier = g.combo >= 50 ? 'cosmic' : g.combo >= 25 ? 'overload' : g.combo >= 10 ? 'fever' : '';
  setText(H.hudComboTier, tier ? tier.toUpperCase() : '');
  H.comboBox.dataset.tier = tier;
  setW(H.hudComboBar, g.combo > 1 ? (g.comboT / 2.4) * 100 : 0);
  H.hudLink.classList.toggle('hidden', !g.link);

  setText(H.hudLvl, `LV ${g.level}`);
  setText(H.hudXpText, `${g.xp}/${g.xpNext}`);
  setW(H.hudXpBar, (g.xp / g.xpNext) * 100);
  const hasPending = g.pending > 0;
  H.upgradeBtn.classList.toggle('hidden', !hasPending || g.draftOpen || g.multi);
  setText(H.upgradeCount, hasPending ? String(g.pending) : '');

  const dashReady = me.dashCd <= 0, novaReady = g.nova >= 100;
  H.dashBtn.classList.toggle('ready', dashReady);
  H.novaBtn.classList.toggle('ready', novaReady);
  setW(H.dashCd, dashReady ? 100 : (1 - me.dashCd / me.dashMax) * 100);
  setW(H.novaCd, g.nova);

  let bhp = 0, bmx = 0, bn = 0;
  for (const e of g.enemies) if (e.type === 'boss' && !e.dead) { bhp += Math.max(0, e.hp); bmx += e.maxHp; bn++; }
  H.bossBar.classList.toggle('hidden', !bn);
  if (bn) {
    setText(H.bossName, g.story && g.story.bossName ? g.story.bossName : bn > 1 ? `Juggernauts x${bn}` : 'Juggernaut');
    setW(H.bossFill, (bhp / bmx) * 100);
  }

  if (g.net) {
    const ping = g.net === 'client' ? ` &middot; ${Math.round(NET.rtt)} ms` : ` &middot; ${Math.max(0, NET.roster.length)} pilot${NET.roster.length === 1 ? '' : 's'}`;
    const txt = `Room ${NET.code}${g.net === 'client' ? ping : ping}`;
    if (H.netInfo._v !== txt) { H.netInfo._v = txt; H.netInfo.innerHTML = txt; }
  }

  const now = performance.now();
  if (!g.hintUntil || now > g.hintUntil) {
    if (g.hintQ.length && g.active && !g.paused) { setText(H.hint, g.hintQ.shift()); H.hint.classList.remove('hidden'); g.hintUntil = now + 5600; }
    else H.hint.classList.add('hidden');
  }
}
function setBestBar(g, best) { void g; void best; }

/* ---- drawing ---- */
const POWER_GLYPH = { overdrive: 'O', freeze: 'F', shield: 'A', vortex: 'V', repair: '+', cell: 'N' };

function camCenter(g) {
  let sx = 0, sy = 0, n = 0;
  for (const p of g.players) if (isAlive(p)) { sx += p.x; sy += p.y; n++; }
  if (!n) { const m = myPlayer(); return [m.x, m.y]; }
  return [sx / n, sy / n];
}

function drawStars(c, g, tt) {
  const [cx0, cy0] = camCenter(g);
  const ox = -(cx0 - GW / 2), oy = -(cy0 - GH / 2);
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

function drawPilot(c, g, p, tt) {
  const sp = Math.hypot(p.vx, p.vy);
  c.save(); c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < p.trail.length; i++) {
    const t = p.trail[i], k = (i + 1) / p.trail.length;
    c.fillStyle = p.overdriveT > 0 ? `rgba(200,140,255,${t.a * 0.35})` : rgba(p.tint || p.ship.color, t.a * 0.3);
    c.beginPath(); c.arc(t.x, t.y, p.r * k * 0.9, 0, TAU); c.fill();
  }
  c.restore();
  if (p.overdriveT > 0) drawGlow(c, p.x, p.y, 56, '#c084fc', 0.55 + 0.2 * Math.sin(tt * 14));
  if (p.shield) {
    c.save(); c.translate(p.x, p.y);
    c.strokeStyle = 'rgba(61,220,151,0.85)'; c.fillStyle = 'rgba(61,220,151,0.1)'; c.lineWidth = 2;
    c.beginPath(); c.arc(0, 0, p.r + 11, 0, TAU); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(61,220,151,0.35)'; c.lineWidth = 1; c.setLineDash([4, 6]); c.rotate(tt * 1.3); c.beginPath(); c.arc(0, 0, p.r + 15, 0, TAU); c.stroke(); c.setLineDash([]);
    c.restore();
  }
  const blink = p.invuln > 0 && p.dashT <= 0 && Math.floor(p.invuln * 16) % 2 === 0;
  if (!blink) {
    c.save(); c.translate(p.x, p.y); c.rotate(p.face);
    drawShip(c, p.ship, { t: tt, thrust: clamp(sp / 260, 0.25, 1) + (p.dashT > 0 ? 0.8 : 0), tint: p.overdriveT > 0 ? '#e0a8ff' : p.tint });
    c.restore();
  }
}

function drawWreck(c, g, p, tt) {
  c.save(); c.translate(p.x, p.y);
  c.globalAlpha = 0.35 + 0.1 * Math.sin(tt * 4);
  c.save(); c.rotate(p.face); drawShip(c, p.ship, { t: 0, thrust: 0, tint: '#5b6477' }); c.restore();
  c.globalAlpha = 1;
  c.strokeStyle = 'rgba(61,220,151,0.35)'; c.lineWidth = 2; c.setLineDash([3, 5]);
  c.beginPath(); c.arc(0, 0, 28, 0, TAU); c.stroke(); c.setLineDash([]);
  if (p.reviveT > 0) {
    c.strokeStyle = '#3ddc97'; c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath(); c.arc(0, 0, 28, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(p.reviveT / 2, 0, 1)); c.stroke(); c.lineCap = 'butt';
  }
  c.fillStyle = '#3ddc97'; c.font = '800 10px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.fillText('REVIVE', 0, 44);
  c.restore();
}

function drawGame(now) {
  const g = G;
  if (!g) return;
  if (use3d()) { try { drawGame3D(now); return; } catch (err) { console.error('3D render error, switching to 2D', err); S3.failed = true; S3.on = false; if (glCv) glCv.classList.add('hidden'); } }
  const c = cx, tt = now / 1000;
  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  let sx = 0, sy = 0;
  if (g.shake > 0 && profile.settings.shake) { sx = (Math.random() - 0.5) * g.shake; sy = (Math.random() - 0.5) * g.shake; }
  c.save(); c.translate(sx, sy);
  c.drawImage(g.bg, -8, -8, GW + 16, GH + 16);
  drawStars(c, g, tt);

  const me = myPlayer();
  /* 2D fallback camera: follow the squad (or just you online) across the big map */
  { let fx, fy; const [qx, qy] = camCenter(g); fx = g.net ? me.x : qx; fy = g.net ? me.y : qy; S3.cx2 = clamp(fx - GW / 2, 0, WW - GW); S3.cy2 = clamp(fy - GH / 2, 0, WH - GH); }
  c.save(); c.translate(-S3.cx2, -S3.cy2);
  c.strokeStyle = 'rgba(143,180,255,0.6)'; c.lineWidth = 4; c.strokeRect(0, 0, WW, WH);
  c.fillStyle = 'rgba(255,255,255,0.05)'; for (let gx = 0; gx <= WW; gx += 120) c.fillRect(gx, 0, 1, WH); for (let gy = 0; gy <= WH; gy += 120) c.fillRect(0, gy, WW, 1);
  c.fillStyle = '#262c42'; c.strokeStyle = '#4a5478'; c.lineWidth = 2; for (const k of ROCKS) { if (k.x + k.r < S3.cx2 || k.x - k.r > S3.cx2 + GW || k.y + k.r < S3.cy2 || k.y - k.r > S3.cy2 + GH) continue; c.beginPath(); c.arc(k.x, k.y, k.r, 0, TAU); c.fill(); c.stroke(); }

  /* shockwave rings */
  for (const r of g.rings) {
    c.globalAlpha = clamp(r.a, 0, 1); c.strokeStyle = r.color; c.lineWidth = r.w * clamp(r.a + 0.3, 0.3, 1);
    c.beginPath(); c.arc(r.x, r.y, r.r, 0, TAU); c.stroke();
  }
  c.globalAlpha = 1;

  /* cryo fields */
  for (const p of g.players) {
    if (!isAlive(p) || !(p.mods.cryo > 0)) continue;
    const R = 90 + p.mods.cryo * 30;
    const gr = c.createRadialGradient(p.x, p.y, R * 0.3, p.x, p.y, R);
    gr.addColorStop(0, 'rgba(120,200,255,0)'); gr.addColorStop(1, 'rgba(120,200,255,0.13)');
    c.fillStyle = gr; c.beginPath(); c.arc(p.x, p.y, R, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(150,215,255,0.35)'; c.lineWidth = 1; c.setLineDash([3, 6]); c.beginPath(); c.arc(p.x, p.y, R, 0, TAU); c.stroke(); c.setLineDash([]);
  }

  /* squad link beams */
  if (g.link) {
    const al = g.players.filter(isAlive);
    c.save(); c.strokeStyle = 'rgba(63,208,192,0.55)'; c.lineWidth = 1.6; c.setLineDash([5, 7]); c.lineDashOffset = -tt * 30;
    for (let i = 0; i < al.length; i++) for (let j = i + 1; j < al.length; j++) {
      if (Math.hypot(al[i].x - al[j].x, al[i].y - al[j].y) < 190) { c.beginPath(); c.moveTo(al[i].x, al[i].y); c.lineTo(al[j].x, al[j].y); c.stroke(); }
    }
    c.restore();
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
    const info = PICKUPS.find((x) => x.id === u.type) || PICKUPS[0], r = u.r + Math.sin(u.pulse) * 1.5;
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

  /* wrecks of downed pilots sit under the action */
  for (const p of g.players) if (p.hull <= 0 && !p.left) drawWreck(c, g, p, tt);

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
  for (const p of g.players) {
    if (!isAlive(p) || !(p.mods.orbitals > 0)) continue;
    for (let o = 0; o < p.mods.orbitals; o++) {
      const a = p.orbitA + (o / p.mods.orbitals) * TAU, ox = p.x + Math.cos(a) * 48, oy = p.y + Math.sin(a) * 48;
      for (let k = 1; k <= 3; k++) drawGlow(c, p.x + Math.cos(a - k * 0.16) * 48, p.y + Math.sin(a - k * 0.16) * 48, 7 - k, '#7dd3fc', 0.35 - k * 0.08);
      drawGlow(c, ox, oy, 15, '#7dd3fc', 0.9);
      c.fillStyle = '#e6f8ff'; c.beginPath(); c.arc(ox, oy, 4.6, 0, TAU); c.fill();
    }
  }

  /* ships */
  for (const p of g.players) if (isAlive(p)) drawPilot(c, g, p, tt);

  /* name tags */
  if (g.nameTags) {
    c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.font = '700 10px system-ui, sans-serif';
    for (const p of g.players) {
      if (!isAlive(p)) continue;
      const label = p.name.replace('Pilot ', 'P') + (g.net && p === me ? ' (you)' : '');
      c.fillStyle = 'rgba(4,6,12,0.7)'; c.fillText(label, p.x + 0.8, p.y - 25.2);
      c.fillStyle = p.col; c.fillText(label, p.x, p.y - 26);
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
  c.restore();

  /* screen overlays */
  c.drawImage(vignette, 0, 0, GW, GH);
  if (g.freezeT > 0) { c.fillStyle = 'rgba(90,170,255,0.07)'; c.fillRect(0, 0, GW, GH); }
  if (g.novaFlash > 0) { c.fillStyle = `rgba(230,215,255,${(g.novaFlash / 0.35) * 0.4})`; c.fillRect(0, 0, GW, GH); }
  if (g.active && me.hull === 1 && me.maxHull > 1) {
    const a = 0.12 + 0.08 * Math.sin(tt * 6);
    const gr = c.createRadialGradient(GW / 2, GH / 2, GH * 0.4, GW / 2, GH / 2, GH * 0.95);
    gr.addColorStop(0, 'rgba(255,40,60,0)'); gr.addColorStop(1, `rgba(255,40,60,${a})`);
    c.fillStyle = gr; c.fillRect(0, 0, GW, GH);
  }
  drawMarkers(c, g, (x, y) => [x - S3.cx2, y - S3.cy2]);
  drawMinimap(c, g, S3.cx2 + GW / 2, S3.cy2 + GH / 2, 1);
  /* personal best progress along the top edge */
  if (g.best > 0 && g.active) {
    const pct = clamp(g.score / g.best, 0, 1);
    c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(0, GH - 3, GW, 3);
    c.fillStyle = g.score > g.best ? '#f2a43a' : 'rgba(63,208,192,0.8)'; c.fillRect(0, GH - 3, GW * pct, 3);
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
    if (UI.tab === 'deploy' && UI.deployCv && document.body.contains(UI.deployCv)) { if (!paintHangar3d(UI.deployCv, shipById(profile.selectedShip), now / 1000)) paintShipCanvas(UI.deployCv, shipById(profile.selectedShip), now / 1000); }
  }
  requestAnimationFrame(frame);
}

function afterIntro() {
  if (!profile.story.seen) {
    profile.story.seen = true; profile.tutorialDone = true; save();
    cineRun('story').then(() => {
      if (profile.story.done === 0 && profile.stats.runs === 0) setTimeout(() => storyBriefing(0), 300);
    });
  } else if (!profile.tutorialDone) setTimeout(showTutorial, 450);
}
function boot() {
  { const bs = document.getElementById('bootScreen'); if (bs) bs.remove(); }
  resizeBg();
  ensureDaily();
  refreshAll();
  const dbg = location.hash.startsWith('#debug');
  if (dbg && !location.hash.includes('intro')) { if (!profile.tutorialDone) setTimeout(showTutorial, 450); }
  else cineRun('title').then(afterIntro);
  if (dbg) window.__ovn = { cineOpen: (k) => (k === 'title' ? cineTitle() : cineStory()), cineRun, storyBriefing, initStory, storyUpdate, storyComplete, CH1, ACT, profile, startRun, endRun, get G() { return G; }, get NET() { return NET; }, update, updateFx, drawGame, syncHud, fmt, SHIPS, UPGRADES, CRATES, openDraft, pickAugment, requestPick, rollCrate, showTutorial, keys, ptr, refreshAll, openCrate, buyShip, buyUpgrade, ensureDaily, claimDaily, claimMission, doAscend, ascensionGain, hurtPlayer, S3, W3, use3d, triggerDash, triggerNova, netHost, netJoin, netStartRoom, isAlive, rollCrate, CRATES, ROCKS, inRock, saveSum, stepShip, readAxes, nearestAlive, netApplySnapshot };
  requestAnimationFrame(frame);
}
boot();

})();
