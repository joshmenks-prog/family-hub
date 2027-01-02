const categories = [
  { name: "Hygiene", icon: "🪥", tab: "hygiene" },
  { name: "School Prep", icon: "🎒", tab: "school" },
  { name: "Homework", icon: "📝", tab: "homework" },
  { name: "Chores", icon: "🧹", tab: "chores" }
];

const users = {
  Josh: { role: "parent", pin: "2345" },
  Anne: { role: "parent", pin: "2345" },
  Ben: { role: "kid", pin: "1919" },
  Sarah: { role: "kid", pin: "0606" },
  Emma: { role: "kid", pin: "6170" }
};

const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

let tasks = JSON.parse(localStorage.getItem("familyHubTasks")) || [];
// v56: tombstones for tasks a parent deleted ({ [id]: { id, deleted: true, updatedAt, source, title, person, dueDate } }).
// Kept in localStorage and carried in every family/hub/tasks payload so deleted tasks are never resurrected.
const DELETED_TASKS_KEY = "familyHubDeletedTasks";
let deletedTasks = (() => { try { const v = JSON.parse(localStorage.getItem(DELETED_TASKS_KEY)); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch (e) { return {}; } })();
function isTombstone(t) { return Boolean(t && t.deleted === true && t.id != null && t.id !== ""); }
function isDeletedId(id) { return id != null && Object.prototype.hasOwnProperty.call(deletedTasks, String(id)); }
function absorbTombstones(list) {
  let changed = false;
  (Array.isArray(list) ? list : []).forEach(t => {
    if (!isTombstone(t)) return;
    const id = String(t.id);
    const prev = deletedTasks[id];
    const at = typeof t.updatedAt === "string" ? t.updatedAt : "";
    if (!prev || (at && (!prev.updatedAt || at > prev.updatedAt))) {
      deletedTasks[id] = { id: t.id, deleted: true, updatedAt: at || (prev && prev.updatedAt) || "", source: t.source, title: t.title, person: t.person || t.assignee, dueDate: t.dueDate };
      if (t.autoRemoved) deletedTasks[id].autoRemoved = true; // v66
      changed = true;
    }
  });
  if (changed) { try { localStorage.setItem(DELETED_TASKS_KEY, JSON.stringify(deletedTasks)); } catch (e) {} }
  return changed;
}
function dropDeletedTasks() {
  const before = tasks.length;
  tasks = tasks.filter(t => t && !isTombstone(t) && !isDeletedId(t.id));
  return tasks.length !== before;
}
function tombstoneEntries() {
  return Object.keys(deletedTasks).map(id => Object.assign({}, deletedTasks[id], { id: deletedTasks[id].id != null ? deletedTasks[id].id : id, deleted: true }));
}
absorbTombstones(tasks);
dropDeletedTasks();
const PEOPLE = ["Ben", "Sarah", "Emma", "Josh", "Anne"];
const CATEGORY_NAMES = categories.map(c => c.name);
// Hygiene is non-negotiable: it can NEVER use or be bridged by a Streak Freeze.
const FREEZE_CATEGORIES = ["School Prep", "Homework", "Chores"];
const APP_VERSION = "v72";
const TIERS = [
  { days: 1, tier: "bronze", emoji: "🥉", label: "1-Day Bronze" },
  { days: 3, tier: "silver", emoji: "🥈", label: "3-Day Silver" },
  { days: 7, tier: "gold", emoji: "🥇", label: "7-Day Gold" },
  { days: 14, tier: "platinum", emoji: "💎", label: "14-Day Platinum" },
  { days: 30, tier: "diamond", emoji: "💠", label: "30-Day Diamond" },
  { days: 60, tier: "legend", emoji: "👑", label: "60-Day Legend" }
];

function loadJson(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v === null || v === undefined ? fallback : v;
  } catch (e) {
    return fallback;
  }
}

function normStreak(s) {
  s = s && typeof s === "object" ? s : {};
  return { current: Number(s.current) || 0, best: Number(s.best) || 0, lastDate: s.lastDate || null, frozenDate: s.frozenDate || null };
}

function tierForDays(days) {
  let found = TIERS[0];
  TIERS.forEach(t => { if (days >= t.days) found = t; });
  return found;
}

function makeAchievement(scope, parts, earnedAt) {
  const days = parts.days;
  let id;
  if (scope === "person-category") id = "pc:" + parts.person + ":" + parts.category + ":" + days;
  else if (scope === "person-overall") id = "po:" + parts.person + ":" + days;
  else if (scope === "family-category") id = "fc:" + parts.category + ":" + days;
  else id = "fo:" + days;
  const a = { id, scope, days, tier: tierForDays(days).tier, earnedAt: earnedAt === undefined ? new Date().toISOString() : earnedAt };
  if (parts.person) a.person = parts.person;
  if (parts.category) a.category = parts.category;
  return a;
}

// Accepts old string IDs like "Ben-3day" and new objects; never throws.
function normalizeAchievements(list) {
  const out = [];
  const seen = {};
  (Array.isArray(list) ? list : []).forEach(a => {
    let o = null;
    if (typeof a === "string") {
      const m = a.match(/^([A-Za-z]+)-(\d+)day$/);
      if (m && PEOPLE.includes(m[1])) o = makeAchievement("person-overall", { person: m[1], days: +m[2] }, null);
    } else if (a && typeof a === "object" && a.id && a.scope && a.days) {
      o = a;
    }
    if (o && !seen[o.id]) { seen[o.id] = true; out.push(o); }
  });
  return out;
}

const rawStreaks = loadJson("familyHubStreaks", {});
let streaks = {};
PEOPLE.forEach(p => { streaks[p] = normStreak(rawStreaks && rawStreaks[p]); });

const rawCatStreaks = loadJson("familyHubCategoryStreaks", {});
let categoryStreaks = {};
PEOPLE.forEach(p => {
  categoryStreaks[p] = {};
  CATEGORY_NAMES.forEach(c => { categoryStreaks[p][c] = normStreak(rawCatStreaks && rawCatStreaks[p] && rawCatStreaks[p][c]); });
});

const rawFamStreaks = loadJson("familyHubFamilyStreaks", {});
let familyStreaks = { overall: normStreak(rawFamStreaks && rawFamStreaks.overall), categories: {} };
CATEGORY_NAMES.forEach(c => { familyStreaks.categories[c] = normStreak(rawFamStreaks && rawFamStreaks.categories && rawFamStreaks.categories[c]); });

const rawFreezes = loadJson("familyHubStreakFreezes", {});
let streakFreezes = {};
PEOPLE.forEach(p => { streakFreezes[p] = Math.max(0, Number(rawFreezes && rawFreezes[p]) || 0); });

// Remembers "extra chore" flags so they survive Alexa/chores.json refreshes (keyed by date|person|title).
let taskFlags = loadJson("familyHubTaskFlags", {});
let achievements = normalizeAchievements(loadJson("familyHubAchievements", []));


// ===== v52: DiceBear 11.x avatars (Joshua's avatar module) =====
// DiceBear 11 renamed the component options to "<component>Variant" (facialHair -> facialHairVariant,
// accessories -> accessoriesVariant, micah earrings -> earringsVariant, micah facialHair -> facialHairVariant).
// The old names are silently ignored by 11.x, so getAvatarUrl sends the Variant names.
// ===== v53: incremental unlock ladder (streak days + family Clean Sweep bonuses) =====
const DICEBEAR_VERSION = "11.x";
const AVATAR_SEEDS = ['Nova', 'Kai', 'Luna', 'Milo', 'Zoe', 'Rex', 'Sunny', 'Pip', 'Scout'];

const AVATAR_UNLOCKS = {
  style: [
    { value: 'avataaars', label: 'Avataaars', minStreak: 0 },
    { value: 'adventurer', label: 'Adventurer', minStreak: 0 },
    { value: 'lorelei', label: 'Lorelei', minStreak: 3 },
    { value: 'big-smile', label: 'Big Smile', minStreak: 5 },
    { value: 'micah', label: 'Micah', minStreak: 8 },
    { value: 'open-peeps', label: 'Open Peeps', minStreak: 10 },
    { value: 'pixel-art', label: 'Pixel Art', minStreak: 17 },
    { value: 'notionists', label: 'Notionists', minStreak: 24 },
    { value: 'fun-emoji', label: 'Fun Emoji', minStreak: 30 },
    { value: 'bottts', label: 'Bottts Robot', minStreak: 40 }
  ],
  // Solid colors are 6 hex digits; gradients are "hex1,hex2" (sent with backgroundColorFill=linear).
  backgroundColor: [
    { value: 'b1e2ff', label: 'Sky', minStreak: 0 },
    { value: 'ffdfbf', label: 'Peach', minStreak: 0 },
    { value: 'd1fae5', label: 'Mint', minStreak: 1 },
    { value: 'c0aede', label: 'Lavender', minStreak: 2 },
    { value: '2563eb', label: 'Royal Blue', minStreak: 4 },
    { value: 'ec4899', label: 'Hot Pink', minStreak: 6 },
    { value: 'ff9a9e,fecfef', label: 'Rose Gradient', minStreak: 6, gradient: true },
    { value: 'f59e0b', label: 'Amber', minStreak: 7 },
    { value: 'ff9966,ff5e62', label: 'Sunset Gradient', minStreak: 9, gradient: true },
    { value: '43cea2,185a9d', label: 'Ocean Gradient', minStreak: 12, gradient: true },
    { value: '0f172a', label: 'Midnight', minStreak: 14 },
    { value: '11998e', label: 'Teal', minStreak: 20 },
    { value: 'a18cd1,fbc2eb', label: 'Lilac Gradient', minStreak: 28, gradient: true },
    { value: 'f7971e,ffd200', label: 'Gold Gradient', minStreak: 35, gradient: true },
    { value: 'ff512f', label: 'Flame', minStreak: 45 },
    { value: 'f953c6,b91d73', label: 'Legend Gradient', minStreak: 60, gradient: true },
    { value: 'fff1eb,ace0f9', label: 'Sweep Gradient', minSweeps: 1, gradient: true },
    { value: '8e2de2,4a00e0', label: 'Victory Gradient', minSweeps: 5, gradient: true }
  ],
  hairColor: [
    { value: '2c1b18', label: 'Espresso', minStreak: 0 },
    { value: '724133', label: 'Brown', minStreak: 0 },
    { value: 'b58143', label: 'Blonde', minStreak: 0 },
    { value: 'c93305', label: 'Auburn', minStreak: 2 },
    { value: 'e8e1e1', label: 'Silver', minStreak: 4 },
    { value: '6366f1', label: 'Indigo', minStreak: 5 },
    { value: 'f43f5e', label: 'Rose', minStreak: 9 },
    { value: 'ecdcbf', label: 'Platinum', minStreak: 12 },
    { value: 'f97316', label: 'Orange', minStreak: 17 },
    { value: '10b981', label: 'Green', minStreak: 24 },
    { value: '06b6d4', label: 'Cyan', minStreak: 30 },
    { value: 'a855f7', label: 'Purple', minStreak: 40 },
    { value: 'facc15', label: 'Gold', minStreak: 50 }
  ],
  frame: [
    { value: 'none', label: 'None', minStreak: 0 },
    { value: 'bronze', label: 'Bronze', minStreak: 1 },
    { value: 'silver', label: 'Silver', minStreak: 3 },
    { value: 'gold', label: 'Gold', minStreak: 7 },
    { value: 'mint-glow', label: 'Mint Glow', minStreak: 9 },
    { value: 'ocean', label: 'Ocean', minStreak: 12 },
    { value: 'platinum', label: 'Platinum', minStreak: 14 },
    { value: 'neon', label: 'Neon', minStreak: 20 },
    { value: 'diamond', label: 'Diamond', minStreak: 30 },
    { value: 'rainbow', label: 'Rainbow', minStreak: 45 },
    { value: 'legend', label: 'Legend', minStreak: 60 },
    { value: 'sparkle', label: 'Sparkle', minSweeps: 3 },
    { value: 'champion', label: 'Champion', minSweeps: 10 }
  ],
  extras: {
    avataaars: {
      top: [
        { value: '', label: 'Any hair', minStreak: 0 },
        { value: 'hat', label: 'Cap', minStreak: 4 },
        { value: 'winterHat1', label: 'Beanie', minStreak: 10 },
        { value: 'hijab', label: 'Hijab', minStreak: 14 },
        { value: 'turban', label: 'Turban', minStreak: 20 }
      ],
      clothes: [
        { value: '', label: 'Any outfit', minStreak: 0 },
        { value: 'hoodie', label: 'Hoodie', minStreak: 2 },
        { value: 'overall', label: 'Overalls', minStreak: 6 },
        { value: 'blazerAndShirt', label: 'Blazer', minStreak: 12 },
        { value: 'graphicShirt', label: 'Graphic Tee', minSweeps: 1 }
      ],
      facialHair: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'beardLight', label: 'Light Beard', minStreak: 3 },
        { value: 'beardMedium', label: 'Medium Beard', minStreak: 5 },
        { value: 'moustacheFancy', label: 'Fancy Stache', minStreak: 7 },
        { value: 'moustacheMagnum', label: 'Magnum Stache', minStreak: 14 },
        { value: 'beardMajestic', label: 'Majestic Beard', minStreak: 28 }
      ],
      accessories: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'round', label: 'Round Glasses', minStreak: 3 },
        { value: 'prescription02', label: 'Hipster Glasses', minStreak: 5 },
        { value: 'sunglasses', label: 'Shades', minStreak: 7 },
        { value: 'wayfarers', label: 'Wayfarers', minStreak: 9 },
        { value: 'kurt', label: 'Bold Glasses', minStreak: 17 },
        { value: 'eyepatch', label: 'Eye Patch', minStreak: 35 }
      ],
      eyes: [
        { value: '', label: 'Any eyes', minStreak: 0 },
        { value: 'happy', label: 'Happy Eyes', minStreak: 1 },
        { value: 'wink', label: 'Wink', minStreak: 6 },
        { value: 'hearts', label: 'Heart Eyes', minStreak: 10 }
      ]
    },
    adventurer: {
      glasses: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'variant01', label: 'Glasses', minStreak: 3 },
        { value: 'variant02', label: 'Glasses 2', minStreak: 6 },
        { value: 'variant03', label: 'Glasses 3', minStreak: 10 },
        { value: 'variant04', label: 'Glasses 4', minStreak: 17 },
        { value: 'variant05', label: 'Glasses 5', minStreak: 28 }
      ],
      earrings: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'variant01', label: 'Earrings', minStreak: 7 },
        { value: 'variant02', label: 'Earrings 2', minStreak: 12 },
        { value: 'variant03', label: 'Earrings 3', minStreak: 24 }
      ],
      details: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'blush', label: 'Blush', minStreak: 2 },
        { value: 'freckles', label: 'Freckles', minStreak: 4 },
        { value: 'mustache', label: 'Mustache', minStreak: 8 }
      ]
    },
    lorelei: {
      earrings: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'variant01', label: 'Studs', minStreak: 3 },
        { value: 'variant03', label: 'Hoops', minStreak: 7 },
        { value: 'variant02', label: 'Drops', minStreak: 14 }
      ],
      glasses: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'variant01', label: 'Glasses', minStreak: 5 },
        { value: 'variant02', label: 'Glasses 2', minStreak: 12 }
      ],
      freckles: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'variant01', label: 'Freckles', minStreak: 4 }
      ],
      hairAccessories: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'flowers', label: 'Flowers', minStreak: 7 }
      ],
      beard: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'variant01', label: 'Beard', minStreak: 20 }
      ]
    },
    micah: {
      earrings: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'stud', label: 'Studs', minStreak: 3 },
        { value: 'hoop', label: 'Hoops', minStreak: 7 }
      ],
      facialHair: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'scruff', label: 'Scruff', minStreak: 3 },
        { value: 'beard', label: 'Beard', minStreak: 12 }
      ],
      glasses: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'round', label: 'Round Glasses', minStreak: 9 },
        { value: 'square', label: 'Square Glasses', minStreak: 14 }
      ]
    },
    'big-smile': {
      accessories: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'glasses', label: 'Glasses', minStreak: 6 },
        { value: 'catEars', label: 'Cat Ears', minStreak: 8 },
        { value: 'sunglasses', label: 'Shades', minStreak: 12 },
        { value: 'mustache', label: 'Mustache', minStreak: 17 },
        { value: 'sailormoonCrown', label: 'Crown', minStreak: 45 }
      ],
      eyes: [
        { value: '', label: 'Any eyes', minStreak: 0 },
        { value: 'winking', label: 'Wink', minStreak: 7 },
        { value: 'starstruck', label: 'Star Eyes', minStreak: 20 }
      ],
      mouth: [
        { value: '', label: 'Any mouth', minStreak: 0 },
        { value: 'braces', label: 'Braces', minStreak: 10 }
      ]
    },
    'open-peeps': {
      head: [
        { value: '', label: 'Any hair', minStreak: 0 },
        { value: 'hatBeanie', label: 'Beanie', minStreak: 10 },
        { value: 'hatHip', label: 'Hip Hat', minStreak: 20 }
      ],
      accessories: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'glasses', label: 'Glasses', minStreak: 12 },
        { value: 'sunglasses', label: 'Shades', minStreak: 17 }
      ],
      facialHair: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'goatee1', label: 'Goatee', minStreak: 14 },
        { value: 'full', label: 'Full Beard', minStreak: 24 }
      ]
    },
    'pixel-art': {
      glasses: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'light01', label: 'Glasses', minStreak: 17 },
        { value: 'dark01', label: 'Shades', minStreak: 24 }
      ],
      hat: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'variant01', label: 'Hat', minStreak: 20 },
        { value: 'variant02', label: 'Hat 2', minStreak: 35 }
      ],
      beard: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'variant01', label: 'Beard', minStreak: 28 }
      ],
      accessories: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'variant01', label: 'Accessory', minStreak: 30 }
      ]
    },
    notionists: {
      glasses: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'variant01', label: 'Glasses', minStreak: 24 },
        { value: 'variant02', label: 'Glasses 2', minStreak: 30 }
      ],
      beard: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'variant01', label: 'Beard', minStreak: 28 }
      ],
      gesture: [
        { value: '', label: 'None', minStreak: 0 },
        { value: 'waveLongArm', label: 'Wave', minStreak: 35 }
      ],
      hair: [
        { value: '', label: 'Any hair', minStreak: 0 },
        { value: 'hat', label: 'Hat', minStreak: 40 }
      ]
    },
    'fun-emoji': {
      eyes: [
        { value: '', label: 'Any eyes', minStreak: 0 },
        { value: 'wink', label: 'Wink', minStreak: 30 },
        { value: 'love', label: 'Love Eyes', minStreak: 35 },
        { value: 'glasses', label: 'Glasses', minStreak: 40 },
        { value: 'stars', label: 'Star Eyes', minStreak: 45 },
        { value: 'shades', label: 'Shades', minStreak: 50 }
      ],
      mouth: [
        { value: '', label: 'Any mouth', minStreak: 0 },
        { value: 'wideSmile', label: 'Wide Smile', minStreak: 30 },
        { value: 'tongueOut', label: 'Tongue Out', minStreak: 40 },
        { value: 'kissHeart', label: 'Kiss', minStreak: 50 }
      ]
    },
    bottts: {
      eyes: [
        { value: '', label: 'Any eyes', minStreak: 0 },
        { value: 'glow', label: 'Glow Eyes', minStreak: 40 },
        { value: 'hearts', label: 'Heart Eyes', minStreak: 50 }
      ],
      top: [
        { value: '', label: 'Any top', minStreak: 0 },
        { value: 'antenna', label: 'Antenna', minStreak: 45 },
        { value: 'horns', label: 'Horns', minStreak: 60 }
      ],
      sides: [
        { value: '', label: 'Any sides', minStreak: 0 },
        { value: 'antenna01', label: 'Side Antennas', minStreak: 50 }
      ]
    }
  }
};
const AVATAR_STYLES = AVATAR_UNLOCKS.style.map(s => s.value);
const AVATAR_FRAMES = AVATAR_UNLOCKS.frame.map(f => f.value);
const AVATAR_EXTRA_LABELS = {
  facialHair: "Facial hair", accessories: "Accessories", earrings: "Earrings", hairAccessories: "Hair accessories",
  glasses: "Glasses", top: "Hat / hair", clothes: "Outfit", eyes: "Eyes", details: "Details", freckles: "Freckles",
  beard: "Beard", head: "Hat / hair", mouth: "Mouth", hat: "Hat", gesture: "Gesture", hair: "Hat / hair", sides: "Sides"
};
// v53: extras are { component: variant } per style. Components listed here are pinned (0 when unset) so "None"
// really means none and random hats/glasses don't appear; "" = "Any" leaves the component to the seed.
const AVATAR_STYLE_COMPONENTS = {
  avataaars: { pin: ["facialHair", "accessories"], optional: ["top", "clothes", "eyes"] },
  adventurer: { pin: ["earrings", "glasses", "details"], optional: [] },
  lorelei: { pin: ["earrings", "hairAccessories", "glasses", "beard", "freckles"], optional: [] },
  micah: { pin: ["earrings", "facialHair", "glasses"], optional: [] },
  'big-smile': { pin: ["accessories"], optional: ["eyes", "mouth"] },
  'open-peeps': { pin: ["accessories", "facialHair", "mask"], optional: ["head"] },
  'pixel-art': { pin: ["glasses", "hat", "beard", "accessories"], optional: [] },
  notionists: { pin: ["glasses", "beard", "gesture"], optional: ["hair"] },
  'fun-emoji': { pin: [], optional: ["eyes", "mouth"] },
  bottts: { pin: [], optional: ["eyes", "top", "sides"] }
};
// Styles whose DiceBear definition has a hair color.
const AVATAR_HAIR_STYLES = ["avataaars", "adventurer", "lorelei", "micah", "pixel-art"];
const AVATAR_SEED_MAX = 24;

function defaultAvatarConfig(name) {
  return {
    style: 'avataaars',
    seed: name || 'Family',
    backgroundColor: 'b1e2ff',
    hairColor: '724133',
    borderRadius: 50,
    frame: 'none',
    extras: {}
  };
}

function cleanSeed(v) {
  return String(v === null || v === undefined ? "" : v).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, AVATAR_SEED_MAX);
}

function avatarStyleComponents(style) {
  return AVATAR_STYLE_COMPONENTS[style] || { pin: [], optional: [] };
}

// Validates shape only (no unlock check), so a synced config is never lost before streaks arrive.
function normAvatarConfig(c, name) {
  const d = defaultAvatarConfig(name);
  if (!c || typeof c !== "object" || Array.isArray(c)) return d;
  const out = {
    style: AVATAR_STYLES.includes(c.style) ? c.style : d.style,
    seed: cleanSeed(c.seed) || d.seed,
    backgroundColor: AVATAR_UNLOCKS.backgroundColor.some(o => o.value === c.backgroundColor) ? c.backgroundColor : d.backgroundColor,
    hairColor: AVATAR_UNLOCKS.hairColor.some(o => o.value === c.hairColor) ? c.hairColor : d.hairColor,
    borderRadius: 50,
    frame: AVATAR_FRAMES.includes(c.frame) ? c.frame : 'none',
    extras: {}
  };
  const ex = c.extras && typeof c.extras === "object" ? c.extras : {};
  const defs = AVATAR_UNLOCKS.extras[out.style] || {};
  Object.keys(defs).forEach(k => {
    if (defs[k].some(o => o.value === ex[k] && o.value !== "")) out.extras[k] = ex[k];
  });
  return out;
}

function avatarConfigKey(c) {
  return c ? JSON.stringify([c.style, c.seed, c.backgroundColor, c.hairColor, c.frame || 'none', c.extras || {}]) : "";
}

// Unlock metric: the person's best streak (never lowered by a merge) across Overall and every category.
function avatarUnlockStreak(user) {
  let best = 0;
  const take = s => { if (s) best = Math.max(best, Number(s.best) || 0, Number(s.current) || 0); };
  try {
    take(streaks && streaks[user]);
    const cats = categoryStreaks && categoryStreaks[user];
    if (cats) Object.keys(cats).forEach(c => take(cats[c]));
  } catch (e) {}
  return best;
}

// Sweep metric: Whole Family Clean Sweep days (kept permanently in the family bonus counter; the daily
// sweep list only keeps 3 days). Shared by everyone, and never goes down.
function avatarSweepCount() {
  try { return familyBonus && Array.isArray(familyBonus.sweepDates) ? familyBonus.sweepDates.length : 0; } catch (e) { return 0; }
}

function avatarUnlockState(user) {
  return { streak: avatarUnlockStreak(user), sweeps: avatarSweepCount() };
}

function avatarOptionUnlocked(opt, state) {
  if (!opt) return true;
  const st = typeof state === "number" ? { streak: state, sweeps: 0 } : (state || {});
  if (opt.minSweeps) return (Number(st.sweeps) || 0) >= opt.minSweeps;
  return (Number(opt.minStreak) || 0) <= (Number(st.streak) || 0);
}

function avatarLockLabel(opt) {
  if (!opt) return "";
  if (opt.minSweeps) return "🔒 " + opt.minSweeps + (opt.minSweeps === 1 ? " sweep" : " sweeps");
  return "🔒 " + opt.minStreak + "d";
}

// Every unlockable option, for counts and the "Next unlock" banner.
function avatarAllOptions() {
  const out = [];
  const add = (kind, o, group) => { if (o.value !== "" && !(kind === "frame" && o.value === "none")) out.push({ kind, group, label: o.label, opt: o }); };
  AVATAR_UNLOCKS.style.forEach(o => add("style", o));
  AVATAR_UNLOCKS.backgroundColor.forEach(o => add("background", o));
  AVATAR_UNLOCKS.hairColor.forEach(o => add("hair", o));
  AVATAR_UNLOCKS.frame.forEach(o => add("frame", o));
  Object.keys(AVATAR_UNLOCKS.extras).forEach(style => {
    const defs = AVATAR_UNLOCKS.extras[style];
    Object.keys(defs).forEach(k => defs[k].forEach(o => add("extra", o, style)));
  });
  return out;
}

// { unlocked, total, next: { at, away, labels } | null, nextSweep: { at, away, labels } | null }
function avatarUnlockProgress(user) {
  const st = avatarUnlockState(user);
  const all = avatarAllOptions();
  const unlocked = all.filter(x => avatarOptionUnlocked(x.opt, st)).length;
  const styleLabel = s => (AVATAR_UNLOCKS.style.find(o => o.value === s) || {}).label || s;
  const name = x => x.kind === "extra" ? x.label + " (" + styleLabel(x.group) + ")" : x.kind === "frame" ? x.label + " Frame" : x.label;
  const lockedStreak = all.filter(x => !x.opt.minSweeps && !avatarOptionUnlocked(x.opt, st));
  const lockedSweep = all.filter(x => x.opt.minSweeps && !avatarOptionUnlocked(x.opt, st));
  let next = null, nextSweep = null;
  if (lockedStreak.length) {
    const at = Math.min.apply(null, lockedStreak.map(x => x.opt.minStreak));
    next = { at, away: Math.max(0, at - st.streak), labels: lockedStreak.filter(x => x.opt.minStreak === at).map(name) };
  }
  if (lockedSweep.length) {
    const at = Math.min.apply(null, lockedSweep.map(x => x.opt.minSweeps));
    nextSweep = { at, away: Math.max(0, at - st.sweeps), labels: lockedSweep.filter(x => x.opt.minSweeps === at).map(name) };
  }
  return { unlocked, total: all.length, streak: st.streak, sweeps: st.sweeps, next, nextSweep };
}

function avatarProgressBannerHtml(user) {
  const p = avatarUnlockProgress(user);
  const list = labels => labels.slice(0, 4).map(esc).join(", ") + (labels.length > 4 ? " +" + (labels.length - 4) + " more" : "");
  let h = '<div class="db-progress"><div class="db-progress-top"><b>Unlocked: ' + p.unlocked + " / " + p.total + "</b>" +
    '<span class="muted-p">Best streak ' + p.streak + "d · 🌟 " + p.sweeps + " family sweep" + (p.sweeps === 1 ? "" : "s") + "</span></div>" +
    '<div class="db-progress-bar"><span style="width:' + (p.total ? Math.round(100 * p.unlocked / p.total) : 0) + '%"></span></div>';
  if (p.next) h += '<div class="db-next">Next at ' + p.next.at + "d (" + p.next.away + "d away): " + list(p.next.labels) + "</div>";
  if (p.nextSweep) h += '<div class="db-next">🌟 Next sweep bonus at ' + p.nextSweep.at + " sweep" + (p.nextSweep.at === 1 ? "" : "s") +
    " (" + p.nextSweep.away + " to go): " + list(p.nextSweep.labels) + "</div>";
  if (!p.next && !p.nextSweep) h += '<div class="db-next">🏆 Everything unlocked!</div>';
  return h + "</div>";
}

// Returns a copy of cfg with any option the person hasn't unlocked replaced by the default (tamper guard).
function enforceAvatarUnlocks(cfg, user) {
  const st = avatarUnlockState(user);
  const c = normAvatarConfig(cfg, user);
  const d = defaultAvatarConfig(user);
  const find = (list, v) => list.find(o => o.value === v);
  if (!avatarOptionUnlocked(find(AVATAR_UNLOCKS.style, c.style), st)) c.style = d.style;
  if (!avatarOptionUnlocked(find(AVATAR_UNLOCKS.backgroundColor, c.backgroundColor), st)) c.backgroundColor = d.backgroundColor;
  if (!avatarOptionUnlocked(find(AVATAR_UNLOCKS.hairColor, c.hairColor), st)) c.hairColor = d.hairColor;
  if (!avatarOptionUnlocked(find(AVATAR_UNLOCKS.frame, c.frame), st)) c.frame = 'none';
  const defs = AVATAR_UNLOCKS.extras[c.style] || {};
  Object.keys(c.extras).forEach(k => {
    if (!defs[k] || !avatarOptionUnlocked(find(defs[k], c.extras[k]), st)) delete c.extras[k];
  });
  return c;
}

function getAvatarUrl(cfg) {
  const c = normAvatarConfig(cfg, (cfg && cfg.seed) || 'Family');
  const style = c.style;
  const q = [];
  const add = (k, v) => q.push(encodeURIComponent(k) + "=" + encodeURIComponent(String(v)));
  add('seed', c.seed);
  // v53: gradients are "hex1,hex2"; DiceBear 11 rejects an encoded comma (%2C), so keep the comma literal.
  q.push('backgroundColor=' + encodeURIComponent(c.backgroundColor).replace('%2C', ','));
  if (c.backgroundColor.indexOf(',') >= 0) add('backgroundColorFill', 'linear');
  add('borderRadius', c.borderRadius ?? 50);
  if (c.hairColor && AVATAR_HAIR_STYLES.includes(style)) add('hairColor', c.hairColor);
  const ex = c.extras || {};
  const comps = avatarStyleComponents(style);
  comps.pin.forEach(comp => {
    add(comp + 'Probability', ex[comp] ? '100' : '0');
    if (ex[comp]) add(comp + 'Variant', ex[comp]);
  });
  comps.optional.forEach(comp => {
    if (ex[comp]) { add(comp + 'Probability', '100'); add(comp + 'Variant', ex[comp]); }
  });
  return 'https://api.dicebear.com/' + DICEBEAR_VERSION + '/' + style + '/svg?' + q.join('&');
}

function avatarFrameWrap(html, frame) {
  if (!frame || frame === 'none' || !AVATAR_FRAMES.includes(frame)) return html;
  return '<span class="avatar-frame frame-' + frame + '">' + html + '</span>';
}

// profile: a person name, a saved pref ({ avatar, avatarMode, dicebear }) or a raw avatar config.
function getAvatarImgHtml(profile, size = 40) {
  let name = "", emoji = "🙂", cfg = null, mode = "dicebear";
  if (typeof profile === "string" && PEOPLE.includes(profile)) {
    const p = getPref(profile);
    name = profile; emoji = p.avatar; cfg = p.dicebear; mode = p.avatarMode;
  } else if (profile && typeof profile === "object" && (profile.dicebear || profile.avatarMode || profile.avatar)) {
    emoji = cleanAvatar(profile.avatar) || "🙂"; cfg = profile.dicebear; mode = profile.avatarMode === "emoji" ? "emoji" : "dicebear";
    name = cleanSeed(profile.name || (cfg && cfg.seed));
  } else {
    cfg = profile; name = cleanSeed(cfg && cfg.seed);
  }
  const px = Math.max(12, Math.min(160, Number(size) || 40));
  if (mode === "emoji" || !cfg) return '<span class="avatar-emoji" aria-hidden="true">' + esc(emoji) + '</span>';
  const url = getAvatarUrl(cfg);
  const img = '<img class="avatar-img" src="' + esc(url) + '" alt="' + esc((name || "Profile") + " avatar") + '" width="' + px + '" height="' + px +
    '" loading="lazy" decoding="async" data-fallback="' + esc(emoji) + '" onerror="avatarImgFallback(this)">';
  return avatarFrameWrap(img, normAvatarConfig(cfg, name).frame);
}

// Offline or DiceBear unreachable: swap the broken image for the person's emoji.
function avatarImgFallback(img) {
  if (!img) return;
  const span = document.createElement("span");
  span.className = "avatar-emoji avatar-fallback";
  span.setAttribute("aria-hidden", "true");
  span.textContent = (img.getAttribute && img.getAttribute("data-fallback")) || "🙂";
  if (img.replaceWith) img.replaceWith(span);
  else if (img.parentNode) img.parentNode.replaceChild(span, img);
}

function usesDicebear(user) {
  const p = getPref(user);
  return p.avatarMode === "dicebear" && Boolean(p.dicebear);
}

// ===== v38: per-user avatars, themes, and Clean Sweep celebrations =====
const PREFS_KEY = "familyHubUserPrefs";
const PREFS_TOPIC = "family/hub/prefs";
const SWEEPS_KEY = "familyHubDailySweeps";
const SEEN_SWEEPS_KEY = "familyHubSeenSweeps";
const SWEEPS_TOPIC = "family/hub/sweeps";
const SWEEP_KEEP_DAYS = 3;
const CELEBRATION_MS = 4500;
const DEFAULT_THEME = "neon";
const DEFAULT_AVATARS = { Josh: "🎸", Anne: "🧪", Ben: "🏀", Sarah: "🌸", Emma: "🦋" };
const AVATAR_CHOICES = [
  "🦊", "🐼", "🐨", "🦁", "🐯", "🐸", "🐙", "🦄", "🐢", "🦉",
  "🌸", "🌻", "🌈", "🌊", "🦋", "🏀", "⚽", "🎾", "🏄", "🎸",
  "🎹", "🥁", "🎧", "🚀", "🛸", "⭐", "🐉", "🧙", "🧪", "🎮"
];
const THEMES = [
  { id: "neon", name: "Neon Night", preview: { bg: "#06070c", surface: "#14161e", text: "#ffffff", accent: "#00a8ff", accent2: "#b000cc" } },
  { id: "ocean", name: "Ocean Wave", preview: { bg: "#071323", surface: "#102643", text: "#eaf6ff", accent: "#2ee6d6", accent2: "#ff7a7a" } },
  { id: "sunset", name: "Sunset Glow", preview: { bg: "#170f20", surface: "#301e3b", text: "#fff3ea", accent: "#ffb347", accent2: "#ff6f91" } },
  { id: "forest", name: "Forest Mint", preview: { bg: "#081410", surface: "#133129", text: "#eafff3", accent: "#34e39a", accent2: "#a8ffd8" } },
  { id: "lavender", name: "Lavender Dream", preview: { bg: "#110f25", surface: "#25214e", text: "#f3eeff", accent: "#a78bfa", accent2: "#ff8fc7" } },
  { id: "gold", name: "Golden Ember", preview: { bg: "#0e0e0e", surface: "#252321", text: "#fff6e6", accent: "#f5b942", accent2: "#d9774a" } },
  { id: "daylight", name: "Daylight", preview: { bg: "#f4f6fa", surface: "#ffffff", text: "#12203a", accent: "#0a5fd6", accent2: "#0a9d8f" } },
  // v59: Cotton Candy (pastel pink / sky blue, light) unlocks at a 3-day streak.
  { id: "cottoncandy", name: "Cotton Candy", minStreak: 3, preview: { bg: "#fdf0f8", surface: "#ffffff", text: "#3a2140", accent: "#c2186b", accent2: "#1d7fc4" } }
];
// v59: a theme with minStreak unlocks once the person's best streak (same measure as DiceBear unlocks) reaches it.
function themeUnlocked(id, user) {
  const t = THEMES.find(x => x.id === id);
  if (!t) return false;
  if (!t.minStreak) return true;
  return avatarUnlockStreak(user || currentUser) >= t.minStreak;
}
const THEME_IDS = THEMES.map(t => t.id);

function esc(s) {
  return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Keeps just one emoji (grapheme) from whatever was typed/received.
function cleanAvatar(v) {
  const s = String(v === null || v === undefined ? "" : v).trim();
  if (!s) return "";
  if (typeof Intl !== "undefined" && Intl.Segmenter) {
    try {
      const first = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s)[Symbol.iterator]().next();
      if (!first.done) return first.value.segment;
    } catch (e) {}
  }
  return Array.from(s).slice(0, 8).join("");
}

function normPref(p, user) {
  p = p && typeof p === "object" ? p : {};
  return {
    avatar: cleanAvatar(p.avatar) || DEFAULT_AVATARS[user] || "🙂",
    theme: THEME_IDS.includes(p.theme) ? p.theme : DEFAULT_THEME,
    updatedAt: Number(p.updatedAt) > 0 ? Number(p.updatedAt) : 0,
    // v52: "dicebear" only once the person saved a DiceBear avatar; otherwise their classic emoji stays.
    avatarMode: p.avatarMode === "dicebear" || p.avatarMode === "emoji" ? p.avatarMode : (p.dicebear && typeof p.dicebear === "object" ? "dicebear" : "emoji"),
    dicebear: p.dicebear && typeof p.dicebear === "object" && !Array.isArray(p.dicebear) ? normAvatarConfig(p.dicebear, user) : null
  };
}

function loadUserPrefs() {
  const raw = loadJson(PREFS_KEY, {});
  const out = {};
  PEOPLE.forEach(u => { out[u] = normPref(raw && raw[u], u); });
  return out;
}

let userPrefs = loadUserPrefs();
let profileDraft = null;
let prefsSynced = false;
let sweepsSynced = false;

function saveUserPrefs() {
  localStorage.setItem(PREFS_KEY, JSON.stringify(userPrefs));
}

function getPref(user) {
  return userPrefs[user] || normPref(null, user);
}

function avatarHtml(user) {
  if (usesDicebear(user)) return getAvatarImgHtml(user, 32);
  return esc(getPref(user).avatar);
}
// Merge prefs received from another device: newest edit per person wins. Returns { changed, outdated }.
function mergeUserPrefs(incoming) {
  const res = { changed: false, outdated: false };
  if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) return res;
  PEOPLE.forEach(u => {
    const loc = userPrefs[u];
    if (!incoming[u] || typeof incoming[u] !== "object") {
      if (loc.updatedAt > 0) res.outdated = true;
      return;
    }
    const inc = normPref(incoming[u], u);
    if (inc.updatedAt > loc.updatedAt) {
      userPrefs[u] = inc;
      res.changed = true;
    } else if (loc.updatedAt > inc.updatedAt) {
      res.outdated = true;
    }
  });
  return res;
}

function hasCustomPrefs() {
  return PEOPLE.some(u => userPrefs[u].updatedAt > 0);
}

function publishPrefs() {
  if (!(mqttClient && mqttClient.connected)) return false;
  try {
    mqttClient.publish(PREFS_TOPIC, JSON.stringify(userPrefs), { qos: 1, retain: true });
    return true;
  } catch (e) {
    console.log("MQTT publish prefs failed", e);
    return false;
  }
}

function handlePrefsPayload(text) {
  prefsSynced = true;
  let data;
  try { data = JSON.parse(text); } catch (e) { return false; }
  const res = mergeUserPrefs(data);
  if (res.changed) {
    saveUserPrefs();
    if (!profileOpen()) applyActiveTheme();
    refreshAvatarLabels();
    if (currentUser && !profileOpen()) render();
  }
  if (res.outdated) publishPrefs();
  return res.changed;
}

function profileOpen() {
  const m = document.getElementById("profileModal");
  return Boolean(profileDraft && m && m.style.display !== "none");
}

function applyTheme(theme) {
  const id = THEME_IDS.includes(theme) ? theme : DEFAULT_THEME;
  if (document.body) document.body.dataset.theme = id;
  const meta = document.querySelector('meta[name="theme-color"]');
  const t = THEMES.find(x => x.id === id);
  if (meta && t && meta.setAttribute) meta.setAttribute("content", t.preview.bg);
  return id;
}

function loginSelectedName() {
  const ln = document.getElementById("loginName");
  return ln && PEOPLE.includes(ln.value) ? ln.value : "Josh";
}

function applyActiveTheme() {
  if (profileOpen()) return applyTheme(profileDraft.theme); // keep the unsaved preview while the modal is open
  return applyTheme(getPref(currentUser || loginSelectedName()).theme);
}

// Avatars next to names: login dropdown, header filter, header profile button.
function refreshAvatarLabels() {
  const ln = document.getElementById("loginName");
  if (ln && ln.options) {
    Array.from(ln.options).forEach(o => {
      // v54: DiceBear users show their picture in the login avatar above, so drop the stale emoji prefix.
      if (PEOPLE.includes(o.value)) o.textContent = (usesDicebear(o.value) ? "" : getPref(o.value).avatar + " ") + o.value + (users[o.value].role === "parent" ? " (Parent)" : "");
    });
  }
  const la = document.getElementById("loginAvatar");
  if (la) {
    const n = loginSelectedName();
    if (usesDicebear(n)) la.innerHTML = getAvatarImgHtml(n, 72); else la.textContent = getPref(n).avatar;
  }
  if (userSelect && userSelect.options) {
    Array.from(userSelect.options).forEach(o => {
      // v54: <option> text can't hold an image; DiceBear users get their picture in #userSelectAvatar beside the picker.
      if (PEOPLE.includes(o.value)) o.textContent = (usesDicebear(o.value) ? "" : getPref(o.value).avatar + " ") + o.value;
      else if (o.value === "all") o.textContent = "👨‍👩‍👧‍👦 All Family";
    });
  }
  const sa = document.getElementById("userSelectAvatar");
  if (sa) {
    const sel = userSelect ? userSelect.value : "all";
    const show = PEOPLE.includes(sel) && usesDicebear(sel);
    sa.hidden = !show;
    sa.innerHTML = show ? getAvatarImgHtml(sel, 22) : "";
    if (userSelect && userSelect.classList) userSelect.classList.toggle("has-avatar", show);
  }
  refreshPersonDropdowns(); // v60: custom pickers show each person's current avatar
  const pa = document.getElementById("profileAvatar");
  if (pa) {
    if (currentUser && usesDicebear(currentUser)) pa.innerHTML = getAvatarImgHtml(currentUser, 24);
    else pa.textContent = currentUser ? getPref(currentUser).avatar : "🙂";
  }
}

// ===== v60: custom person pickers with everyone's real avatar (login screen + header filter) =====
// The native <select id="loginName"> / <select id="userSelect"> stay in the DOM (visually hidden) as the
// source of truth, so existing code and saved state that read/write .value keep working unchanged.
const PERSON_DROPDOWNS = [
  { key: "login", selectId: "loginName", wrapId: "loginPersonDd", btnId: "loginPersonBtn", avatarId: "loginPersonBtnAvatar", labelId: "loginPersonBtnLabel", menuId: "loginPersonMenu" },
  { key: "header", selectId: "userSelect", wrapId: "userPersonDd", btnId: "userPersonBtn", avatarId: "userPersonBtnAvatar", labelId: "userPersonBtnLabel", menuId: "userPersonMenu" }
];
const personDdOpen = { login: false, header: false };
const personDdActive = { login: -1, header: -1 };
let personDdDocBound = false;

function personDdByKey(key) { return PERSON_DROPDOWNS.find(d => d.key === key) || null; }
function personDdEl(id) { return typeof document !== "undefined" && document.getElementById ? document.getElementById(id) : null; }

function personDdAvatarHtml(value, size) {
  if (value === "all") return '<span class="avatar-emoji person-dd-family" aria-hidden="true">👨‍👩‍👧‍👦</span>';
  if (!PEOPLE.includes(value)) return "";
  return getAvatarImgHtml(value, size); // DiceBear picture (with saved frame) or the person's emoji
}

function personDdLabel(d, value) {
  if (value === "all") return "All Family";
  if (!PEOPLE.includes(value)) return String(value || "");
  return value + (d.key === "login" && users[value] && users[value].role === "parent" ? " (Parent)" : "");
}

function personDdValues(d) {
  const sel = personDdEl(d.selectId);
  if (sel && sel.options && sel.options.length) return Array.from(sel.options).map(o => o.value);
  return d.key === "login" ? ["Josh", "Anne", "Ben", "Sarah", "Emma"] : ["all"].concat(PEOPLE);
}

function personDdCurrent(d) {
  const sel = personDdEl(d.selectId);
  const v = sel ? sel.value : "";
  const vals = personDdValues(d);
  return vals.includes(v) ? v : vals[0];
}

function personDdMenuHtml(d) {
  const cur = personDdCurrent(d);
  const active = personDdActive[d.key];
  return personDdValues(d).map((v, i) =>
    '<button type="button" class="person-dd-option' + (i === active ? " active" : "") + '" role="option" id="' + d.menuId + '-' + esc(v) + '"' +
    ' data-person-value="' + esc(v) + '" aria-selected="' + (v === cur ? "true" : "false") + '" tabindex="-1">' +
    '<span class="person-dd-avatar" aria-hidden="true">' + personDdAvatarHtml(v, 30) + '</span>' +
    '<span class="person-dd-name">' + esc(personDdLabel(d, v)) + '</span></button>'
  ).join("");
}

function refreshPersonDropdown(d) {
  const cur = personDdCurrent(d);
  const av = personDdEl(d.avatarId);
  if (av) av.innerHTML = personDdAvatarHtml(cur, d.key === "login" ? 34 : 26);
  const lb = personDdEl(d.labelId);
  if (lb) lb.textContent = personDdLabel(d, cur);
  const btn = personDdEl(d.btnId);
  if (btn && btn.setAttribute) {
    btn.setAttribute("aria-expanded", personDdOpen[d.key] ? "true" : "false");
    if (personDdOpen[d.key] && personDdActive[d.key] >= 0) btn.setAttribute("aria-activedescendant", d.menuId + "-" + personDdValues(d)[personDdActive[d.key]]);
    else if (btn.removeAttribute) btn.removeAttribute("aria-activedescendant");
  }
  const menu = personDdEl(d.menuId);
  if (menu) {
    menu.innerHTML = personDdMenuHtml(d);
    menu.hidden = !personDdOpen[d.key];
  }
}

function refreshPersonDropdowns() { PERSON_DROPDOWNS.forEach(refreshPersonDropdown); }

function openPersonDropdown(key, focusLast) {
  const d = personDdByKey(key);
  if (!d) return false;
  PERSON_DROPDOWNS.forEach(o => { if (o.key !== key) closePersonDropdown(o.key, false); });
  const vals = personDdValues(d);
  const idx = vals.indexOf(personDdCurrent(d));
  personDdActive[key] = focusLast ? vals.length - 1 : Math.max(0, idx);
  personDdOpen[key] = true;
  refreshPersonDropdown(d);
  personDdScrollActive(d);
  return true;
}

function closePersonDropdown(key, refocus) {
  const d = personDdByKey(key);
  if (!d || !personDdOpen[key]) return false;
  personDdOpen[key] = false;
  personDdActive[key] = -1;
  refreshPersonDropdown(d);
  if (refocus) { const btn = personDdEl(d.btnId); if (btn && btn.focus) btn.focus(); }
  return true;
}

function closeAllPersonDropdowns() { let any = false; PERSON_DROPDOWNS.forEach(d => { if (closePersonDropdown(d.key, false)) any = true; }); return any; }

function togglePersonDropdown(key) {
  return personDdOpen[key] ? closePersonDropdown(key, false) : openPersonDropdown(key);
}

function personDdScrollActive(d) {
  const menu = personDdEl(d.menuId);
  if (!menu || !menu.querySelector) return;
  const el = menu.querySelector(".person-dd-option.active");
  if (el && el.scrollIntoView) { try { el.scrollIntoView({ block: "nearest" }); } catch (e) {} }
}

function movePersonDropdownActive(key, delta, absolute) {
  const d = personDdByKey(key);
  if (!d) return;
  if (!personDdOpen[key]) openPersonDropdown(key);
  const n = personDdValues(d).length;
  let i = absolute !== undefined ? absolute : personDdActive[key] + delta;
  i = ((i % n) + n) % n;
  personDdActive[key] = i;
  refreshPersonDropdown(d);
  personDdScrollActive(d);
}

// Pick a person from the custom menu: update the hidden native select and run the same logic as a native change.
function choosePersonDropdown(key, value) {
  const d = personDdByKey(key);
  if (!d || !personDdValues(d).includes(value)) return false;
  const sel = personDdEl(d.selectId);
  if (sel) sel.value = value;
  personDdOpen[key] = false;
  personDdActive[key] = -1;
  if (d.key === "login") {
    applyActiveTheme();
    refreshAvatarLabels();
  } else {
    viewFilter = value;
    refreshAvatarLabels();
    save();
    render();
  }
  refreshPersonDropdown(d);
  const btn = personDdEl(d.btnId);
  if (btn && btn.focus) btn.focus();
  return true;
}

function personDdKeydown(key, e) {
  const k = e.key;
  const open = personDdOpen[key];
  if (k === "ArrowDown" || k === "Down") { e.preventDefault(); if (open) movePersonDropdownActive(key, 1); else openPersonDropdown(key); }
  else if (k === "ArrowUp" || k === "Up") { e.preventDefault(); if (open) movePersonDropdownActive(key, -1); else openPersonDropdown(key, true); }
  else if (k === "Home" && open) { e.preventDefault(); movePersonDropdownActive(key, 0, 0); }
  else if (k === "End" && open) { e.preventDefault(); movePersonDropdownActive(key, 0, personDdValues(personDdByKey(key)).length - 1); }
  else if (k === "Enter" || k === " " || k === "Spacebar") {
    e.preventDefault();
    if (!open) openPersonDropdown(key);
    else { const d = personDdByKey(key); choosePersonDropdown(key, personDdValues(d)[personDdActive[key]]); }
  } else if (k === "Escape" || k === "Esc") {
    if (open) { e.preventDefault(); if (e.stopPropagation) e.stopPropagation(); closePersonDropdown(key, true); }
  } else if (k === "Tab") {
    if (open) closePersonDropdown(key, false);
  }
}

function personDdContains(d, node) {
  const wrap = personDdEl(d.wrapId);
  if (!node) return false;
  if (wrap && wrap.contains && wrap.contains(node)) return true;
  // Fallback for environments without Node.contains: walk data attributes.
  const opt = node.closest ? node.closest("[data-person-value]") : null;
  return Boolean(opt && opt.closest && opt.closest("#" + d.menuId));
}

function initPersonDropdowns() {
  PERSON_DROPDOWNS.forEach(d => {
    const btn = personDdEl(d.btnId);
    const menu = personDdEl(d.menuId);
    if (btn && btn.addEventListener) {
      btn.addEventListener("click", e => { if (e && e.preventDefault) e.preventDefault(); togglePersonDropdown(d.key); });
      btn.addEventListener("keydown", e => personDdKeydown(d.key, e));
    }
    if (menu && menu.addEventListener) {
      menu.addEventListener("click", e => {
        const opt = e.target && e.target.closest ? e.target.closest("[data-person-value]") : null;
        if (opt) choosePersonDropdown(d.key, opt.getAttribute("data-person-value"));
      });
      menu.addEventListener("keydown", e => personDdKeydown(d.key, e));
      // Keep focus on the trigger while tapping options (so keyboard state stays consistent).
      menu.addEventListener("mousedown", e => { if (e && e.preventDefault) e.preventDefault(); });
    }
  });
  if (!personDdDocBound && typeof document !== "undefined" && document.addEventListener) {
    personDdDocBound = true;
    const outside = e => {
      PERSON_DROPDOWNS.forEach(d => {
        if (personDdOpen[d.key] && !personDdContains(d, e.target)) closePersonDropdown(d.key, false);
      });
    };
    document.addEventListener("click", outside);
    document.addEventListener("touchstart", outside, { passive: true });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape" || e.key === "Esc") closeAllPersonDropdowns();
    });
  }
  refreshPersonDropdowns();
}

// ----- v52: DiceBear controls in Customize Profile (always edits currentUser's own profile) -----
function dbChip(attr, value, label, selected, opt, streak, extraClass) {
  const locked = !avatarOptionUnlocked(opt, streak); // v53: streak = { streak, sweeps }
  return '<button type="button" class="db-chip' + (extraClass ? " " + extraClass : "") + (selected ? " selected" : "") + (locked ? " locked" : "") +
    '" data-' + attr + '="' + esc(value) + '"' + (locked ? ' disabled aria-disabled="true"' : "") + ' aria-pressed="' + (selected ? "true" : "false") + '">' +
    label + (locked ? ' <span class="db-lock">' + avatarLockLabel(opt) + '</span>' : "") + "</button>";
}

function dbSwatch(kind, opt, selected, streak) {
  const locked = !avatarOptionUnlocked(opt, streak);
  return '<button type="button" class="db-swatch' + (selected ? " selected" : "") + (locked ? " locked" : "") + '" data-db-' + kind + '="' + opt.value + '"' +
    (locked ? ' disabled aria-disabled="true"' : "") + ' aria-label="' + esc(opt.label + (locked ? ", locked: " + avatarLockLabel(opt).replace("🔒 ", "") : "")) + '">' +
    '<span class="db-dot' + (opt.gradient ? " db-grad" : "") + '" style="background:' + (opt.gradient ? "linear-gradient(135deg,#" + opt.value.split(",")[0] + ",#" + opt.value.split(",")[1] + ")" : "#" + opt.value) + '"></span><span class="db-sw-label">' + esc(opt.label) + "</span>" +
    (locked ? '<span class="db-lock">' + avatarLockLabel(opt) + "</span>" : "") + "</button>";
}

function renderDicebearControls() {
  if (!profileDraft || !currentUser) return;
  const box = document.getElementById("dicebearControls");
  const emojiBox = document.getElementById("emojiControls");
  const mode = profileDraft.avatarMode === "dicebear" ? "dicebear" : "emoji";
  if (box) box.style.display = mode === "dicebear" ? "" : "none";
  if (emojiBox) emojiBox.style.display = mode === "emoji" ? "" : "none";
  const seedRow = document.getElementById("dbSeedRow");
  if (seedRow) seedRow.style.display = mode === "dicebear" ? "" : "none";
  document.querySelectorAll("#avatarModeToggle .db-mode").forEach(b => b.classList.toggle("selected", b.dataset.avatarMode === mode));
  if (!box || mode !== "dicebear") return;
  const cfg = profileDraft.dicebear || defaultAvatarConfig(currentUser);
  const streak = avatarUnlockState(currentUser); // v53
  let h = avatarProgressBannerHtml(currentUser);
  h += '<label class="field-label">Style</label><div class="db-chips">' +
    AVATAR_UNLOCKS.style.map(o => dbChip("db-style", o.value, esc(o.label), cfg.style === o.value, o, streak)).join("") + "</div>";
  const seeds = [currentUser].concat(AVATAR_SEEDS.filter(x => x !== currentUser));
  h += '<label class="field-label">Character</label><div class="db-chips db-seeds">' +
    seeds.map(sd => dbChip("db-seed", sd, esc(sd === currentUser ? sd + " (me)" : sd), cfg.seed === sd, null, streak)).join("") +
    '<button type="button" class="db-chip db-random" data-db-random="1">🎲 Random</button></div>';
  h += '<label class="field-label">Background</label><div class="db-swatches">' +
    AVATAR_UNLOCKS.backgroundColor.map(o => dbSwatch("bg", o, cfg.backgroundColor === o.value, streak)).join("") + "</div>";
  if (AVATAR_HAIR_STYLES.includes(cfg.style)) {
    h += '<label class="field-label">Hair color</label><div class="db-swatches">' +
      AVATAR_UNLOCKS.hairColor.map(o => dbSwatch("hair", o, cfg.hairColor === o.value, streak)).join("") + "</div>";
  }
  h += '<label class="field-label">Frame</label><div class="db-frames">' +
    AVATAR_UNLOCKS.frame.map(o => {
      const locked = !avatarOptionUnlocked(o, streak);
      const prev = getAvatarUrl(Object.assign({}, cfg, { frame: 'none' }));
      return '<button type="button" class="db-frame-opt' + (cfg.frame === o.value ? " selected" : "") + (locked ? " locked" : "") + '" data-db-frame="' + o.value + '"' +
        (locked ? ' disabled aria-disabled="true"' : "") + '><span class="avatar-frame' + (o.value !== 'none' ? " frame-" + o.value : "") + '"><img class="avatar-img" src="' + esc(prev) +
        '" alt="" width="34" height="34" loading="lazy" decoding="async" data-fallback="🙂" onerror="avatarImgFallback(this)"></span>' +
        '<span class="db-sw-label">' + esc(o.label) + "</span>" + (locked ? '<span class="db-lock">' + avatarLockLabel(o) + "</span>" : "") + "</button>";
    }).join("") + "</div>";
  const defs = AVATAR_UNLOCKS.extras[cfg.style] || {};
  Object.keys(defs).forEach(k => {
    const cur = cfg.extras[k] || "";
    h += '<label class="field-label">' + esc(AVATAR_EXTRA_LABELS[k] || k) + '</label><div class="db-chips">' +
      defs[k].map(o => dbChip("db-extra", k + ":" + o.value, esc(o.label), cur === o.value, o, streak)).join("") + "</div>";
  });
  box.innerHTML = h;
  const seedInput = document.getElementById("dbSeedCustom");
  if (seedInput && seedInput.value !== cfg.seed && document.activeElement !== seedInput) seedInput.value = cfg.seed;
}

function setAvatarMode(mode) {
  if (!profileDraft || (mode !== "dicebear" && mode !== "emoji")) return false;
  profileDraft.avatarMode = mode;
  if (mode === "dicebear" && !profileDraft.dicebear) profileDraft.dicebear = defaultAvatarConfig(currentUser);
  renderDicebearControls();
  updateProfileSelection();
  return true;
}

// Applies one DiceBear change to the draft. Locked or unknown options are rejected. Returns true if applied.
function chooseDicebear(kind, value) {
  if (!profileDraft || !currentUser) return false;
  const cfg = normAvatarConfig(profileDraft.dicebear || defaultAvatarConfig(currentUser), currentUser);
  const streak = avatarUnlockState(currentUser); // v53
  const allowed = (list, v) => { const o = list.find(x => x.value === v); return Boolean(o) && avatarOptionUnlocked(o, streak); };
  if (kind === "style") {
    if (!allowed(AVATAR_UNLOCKS.style, value)) return false;
    if (cfg.style !== value) { cfg.style = value; cfg.extras = {}; }
  } else if (kind === "seed") {
    const sd = cleanSeed(value);
    if (!sd) return false;
    cfg.seed = sd;
  } else if (kind === "random") {
    cfg.seed = AVATAR_SEEDS[Math.floor(Math.random() * AVATAR_SEEDS.length)];
  } else if (kind === "bg") {
    if (!allowed(AVATAR_UNLOCKS.backgroundColor, value)) return false;
    cfg.backgroundColor = value;
  } else if (kind === "frame") { // v53
    if (!allowed(AVATAR_UNLOCKS.frame, value)) return false;
    cfg.frame = value;
  } else if (kind === "hair") {
    if (!allowed(AVATAR_UNLOCKS.hairColor, value)) return false;
    cfg.hairColor = value;
  } else if (kind === "extra") {
    const i = String(value).indexOf(":");
    if (i < 0) return false;
    const k = String(value).slice(0, i), v = String(value).slice(i + 1);
    const defs = AVATAR_UNLOCKS.extras[cfg.style] || {};
    if (!defs[k] || !allowed(defs[k], v)) return false;
    if (v) cfg.extras[k] = v; else delete cfg.extras[k];
  } else {
    return false;
  }
  profileDraft.dicebear = cfg;
  profileDraft.avatarMode = "dicebear";
  renderDicebearControls();
  updateProfileSelection();
  return true;
}

function updateProfileSelection() {
  if (!profileDraft) return;
  const avatar = profileDraft.avatar;
  document.querySelectorAll("#avatarGrid .avatar-opt").forEach(el => el.classList.toggle("selected", el.dataset.avatar === avatar));
  document.querySelectorAll("#themeGrid .theme-card").forEach(el => el.classList.toggle("selected", el.dataset.theme === profileDraft.theme));
  const pa = document.getElementById("profilePreviewAvatar");
  if (pa) {
    if (profileDraft.avatarMode === "dicebear" && profileDraft.dicebear) {
      pa.innerHTML = getAvatarImgHtml({ avatar, avatarMode: "dicebear", dicebear: profileDraft.dicebear, name: currentUser }, 64);
    } else pa.textContent = avatar;
  }
}

function chooseAvatar(v) {
  const a = cleanAvatar(v);
  if (!profileDraft || !a) return false;
  profileDraft.avatar = a;
  profileDraft.avatarMode = "emoji"; // v52: picking an emoji switches back to the classic avatar
  updateProfileSelection();
  return true;
}

function chooseTheme(id) {
  if (!profileDraft || !THEME_IDS.includes(id)) return false;
  if (!themeUnlocked(id, currentUser)) return false; // v59: locked streak themes can't be picked
  profileDraft.theme = id;
  applyTheme(id); // live preview; reverted on Cancel
  updateProfileSelection();
  return true;
}

function openProfile() {
  if (!currentUser || !users[currentUser]) return;
  const p = getPref(currentUser);
  profileDraft = { avatar: p.avatar, theme: p.theme, avatarMode: p.avatarMode, dicebear: p.dicebear ? normAvatarConfig(p.dicebear, currentUser) : null };
  if (profileDraft.avatarMode === "dicebear" && !profileDraft.dicebear) profileDraft.dicebear = defaultAvatarConfig(currentUser);
  document.getElementById("profilePreviewName").textContent = currentUser;
  document.getElementById("avatarGrid").innerHTML = AVATAR_CHOICES.map(a => '<button type="button" class="avatar-opt" data-avatar="' + esc(a) + '" aria-label="Avatar ' + esc(a) + '">' + esc(a) + "</button>").join("");
  document.getElementById("themeGrid").innerHTML = THEMES.map(t => {
    const c = t.preview;
    const locked = !themeUnlocked(t.id, currentUser); // v59
    return '<button type="button" class="theme-card' + (locked ? " locked" : "") + '" data-theme="' + t.id + '"' + (locked ? ' disabled aria-disabled="true"' : "") + '><span class="tc-swatch" style="background:' + c.bg + ';color:' + c.text + '">' +
      '<span class="tc-bar" style="background:linear-gradient(90deg,' + c.accent + "," + c.accent2 + ')"></span>' +
      '<span class="tc-chip" style="background:' + c.accent + '"></span><span class="tc-chip" style="background:' + c.accent2 + '"></span><span class="tc-chip" style="background:' + c.surface + ';border:1px solid ' + c.text + '55"></span>' +
      '<span class="tc-text">Aa</span></span><span class="tc-name">' + esc(t.name) + (locked ? ' <span class="theme-lock">🔒 ' + t.minStreak + 'd</span>' : "") + "</span></button>";
  }).join("");
  const custom = document.getElementById("avatarCustom");
  if (custom) custom.value = AVATAR_CHOICES.includes(p.avatar) ? "" : p.avatar;
  renderDicebearControls(); // v52
  updateProfileSelection();
  document.getElementById("profileModal").style.display = "flex";
}

function closeProfile() {
  profileDraft = null;
  document.getElementById("profileModal").style.display = "none";
  applyActiveTheme(); // drop any unsaved theme preview
}

function saveProfile() {
  if (!profileDraft || !currentUser || !PEOPLE.includes(currentUser)) { closeProfile(); return false; }
  const cur = getPref(currentUser);
  const mode = profileDraft.avatarMode === "dicebear" ? "dicebear" : "emoji";
  // v52: locked DiceBear options are dropped on save even if the draft was tampered with.
  const db = mode === "dicebear" ? enforceAvatarUnlocks(profileDraft.dicebear || defaultAvatarConfig(currentUser), currentUser) : cur.dicebear;
  if (!themeUnlocked(profileDraft.theme, currentUser)) profileDraft.theme = cur.theme; // v59: tamper guard for locked themes
  const next = normPref({ avatar: profileDraft.avatar, theme: profileDraft.theme, avatarMode: mode, dicebear: db }, currentUser);
  if (next.avatar !== cur.avatar || next.theme !== cur.theme || next.avatarMode !== cur.avatarMode ||
      avatarConfigKey(next.dicebear) !== avatarConfigKey(cur.dicebear)) {
    next.updatedAt = Math.max(Date.now(), cur.updatedAt + 1);
    userPrefs[currentUser] = next;
    saveUserPrefs();
    publishPrefs();
  }
  closeProfile();
  refreshAvatarLabels();
  render();
  return true;
}

// ----- Clean Sweeps: record, sync, celebrate, replay -----
function isDateKey(k) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(k));
}

function sweepCutoff() {
  return daysAgoStr(SWEEP_KEEP_DAYS);
}

function normSweep(e, date) {
  if (!e || typeof e !== "object" || !e.id) return null;
  return {
    id: String(e.id),
    date: String(e.date || date),
    label: String(e.label || "Clean Sweep"),
    icon: String(e.icon || "🏆"),
    scope: e.scope === "overall" ? "overall" : "category",
    category: e.category ? String(e.category) : null,
    at: String(e.at || new Date().toISOString()),
    reward: Number.isFinite(Number(e.reward)) && Number(e.reward) > 0 ? Math.floor(Number(e.reward)) : 0
  };
}

function normSweepMap(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const cutoff = sweepCutoff();
  Object.keys(raw).forEach(d => {
    if (!isDateKey(d) || d < cutoff || !Array.isArray(raw[d])) return;
    const seen = {};
    const list = [];
    raw[d].forEach(e => {
      const n = normSweep(e, d);
      if (n && !seen[n.id]) { seen[n.id] = true; list.push(n); }
    });
    if (list.length) out[d] = list;
  });
  return out;
}

function normSeenMap(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const cutoff = sweepCutoff();
  Object.keys(raw).forEach(u => {
    if (!raw[u] || typeof raw[u] !== "object") return;
    Object.keys(raw[u]).forEach(d => {
      if (!isDateKey(d) || d < cutoff || !Array.isArray(raw[u][d])) return;
      if (!out[u]) out[u] = {};
      out[u][d] = raw[u][d].map(String);
    });
  });
  return out;
}

let dailySweeps = normSweepMap(loadJson(SWEEPS_KEY, {}));
let seenSweeps = normSeenMap(loadJson(SEEN_SWEEPS_KEY, {}));

function saveSweeps() {
  dailySweeps = normSweepMap(dailySweeps);
  seenSweeps = normSeenMap(seenSweeps);
  localStorage.setItem(SWEEPS_KEY, JSON.stringify(dailySweeps));
  localStorage.setItem(SEEN_SWEEPS_KEY, JSON.stringify(seenSweeps));
}

function makeSweep(scope, category, date, reward) {
  if (scope === "overall") {
    return { id: "sweep:" + date + ":overall", date, label: "Whole Family Clean Sweep", icon: "🌟", scope: "overall", category: null, at: new Date().toISOString(), reward: reward || 0 };
  }
  return { id: "sweep:" + date + ":cat:" + category, date, label: category + " Clean Sweep", icon: getIcon(category), scope: "category", category, at: new Date().toISOString() };
}

// Adds sweeps not already known. Returns the ones that were actually new.
function recordSweeps(entries) {
  const added = [];
  (entries || []).forEach(raw => {
    const e = normSweep(raw, todayStr());
    if (!e) return;
    const list = dailySweeps[e.date] || (dailySweeps[e.date] = []);
    if (list.some(x => x.id === e.id)) return;
    list.push(e);
    added.push(e);
  });
  if (added.length) saveSweeps();
  return added;
}

function todaysSweeps() {
  return (dailySweeps[todayStr()] || []).slice();
}

function publishSweeps() {
  if (!(mqttClient && mqttClient.connected)) return false;
  try {
    mqttClient.publish(SWEEPS_TOPIC, JSON.stringify(normSweepMap(dailySweeps)), { qos: 1, retain: true });
    return true;
  } catch (e) {
    console.log("MQTT publish sweeps failed", e);
    return false;
  }
}

function handleSweepsPayload(text) {
  sweepsSynced = true;
  let data;
  try { data = JSON.parse(text); } catch (e) { return false; }
  const incoming = normSweepMap(data);
  const added = [];
  Object.keys(incoming).forEach(d => incoming[d].forEach(e => added.push(e)));
  const fresh = recordSweeps(added);
  // If we know sweeps the broker doesn't, share them.
  const known = {};
  added.forEach(e => { known[e.id] = true; });
  const extra = Object.keys(dailySweeps).some(d => dailySweeps[d].some(e => !known[e.id]));
  if (extra) publishSweeps();
  if (fresh.length) checkSweepReplay();
  return fresh.length > 0;
}

function seenIdsFor(user, date) {
  return (seenSweeps[user] && seenSweeps[user][date]) || [];
}

function unseenSweepsFor(user) {
  if (!user) return [];
  const today = todayStr();
  const seen = seenIdsFor(user, today);
  return todaysSweeps().filter(e => !seen.includes(e.id));
}

function markSweepsSeen(user, entries) {
  if (!user || !entries || !entries.length) return;
  const today = todayStr();
  if (!seenSweeps[user]) seenSweeps[user] = {};
  const list = seenSweeps[user][today] || (seenSweeps[user][today] = []);
  entries.forEach(e => { if (!list.includes(e.id)) list.push(e.id); });
  saveSweeps();
}

// ===== v39: Whole Family Bonus total counter + out-of-10 Family Reward tracker =====
const FAMILY_BONUS_KEY = "familyHubFamilyBonus";
const FAMILY_BONUS_TOPIC = "family/hub/family_bonus";
const FAMILY_REWARD_EVERY = 10;
const FAMILY_REWARD_IDEAS = "movie night, dinner out, or ice cream";

function normFamilyBonus(raw) {
  const seen = {};
  const dates = [];
  const list = raw && Array.isArray(raw.sweepDates) ? raw.sweepDates : [];
  list.forEach(d => {
    const k = String(d);
    if (isDateKey(k) && !seen[k]) { seen[k] = true; dates.push(k); }
  });
  dates.sort();
  return { sweepDates: dates };
}

let familyBonus = normFamilyBonus(loadJson(FAMILY_BONUS_KEY, {}));
let familyBonusSynced = false;

function saveFamilyBonus() {
  familyBonus = normFamilyBonus(familyBonus);
  localStorage.setItem(FAMILY_BONUS_KEY, JSON.stringify(familyBonus));
}

function familyBonusStats(fb) {
  const total = (fb || familyBonus).sweepDates.length;
  return {
    totalSweeps: total,
    rewardsEarned: Math.floor(total / FAMILY_REWARD_EVERY),
    progressOutOfTen: total === 0 ? 0 : (total % FAMILY_REWARD_EVERY === 0 ? FAMILY_REWARD_EVERY : total % FAMILY_REWARD_EVERY),
    unlocked: total > 0 && total % FAMILY_REWARD_EVERY === 0
  };
}

// Counts a Whole Family Clean Sweep day (at most once per date). Returns { added, stats }.
function recordFamilyBonusSweep(date) {
  const d = date || todayStr();
  let added = false;
  if (isDateKey(d) && !familyBonus.sweepDates.includes(d)) {
    familyBonus.sweepDates.push(d);
    added = true;
  }
  saveFamilyBonus();
  if (added) publishFamilyBonus();
  return { added, stats: familyBonusStats() };
}

function publishFamilyBonus() {
  if (!(mqttClient && mqttClient.connected)) return false;
  try {
    mqttClient.publish(FAMILY_BONUS_TOPIC, JSON.stringify(normFamilyBonus(familyBonus)), { qos: 1, retain: true });
    return true;
  } catch (e) {
    console.log("MQTT publish family bonus failed", e);
    return false;
  }
}

// Merges another device's counted days by set union (never loses a counted day). Returns true if anything new arrived.
function handleFamilyBonusPayload(text) {
  familyBonusSynced = true;
  let data;
  try { data = JSON.parse(text); } catch (e) { return false; }
  const incoming = normFamilyBonus(data).sweepDates;
  const before = familyBonus.sweepDates.length;
  const union = normFamilyBonus({ sweepDates: familyBonus.sweepDates.concat(incoming) });
  const gained = union.sweepDates.length > before;
  familyBonus = union;
  saveFamilyBonus();
  const known = {};
  incoming.forEach(d => { known[d] = true; });
  if (familyBonus.sweepDates.some(d => !known[d])) publishFamilyBonus(); // share days the broker doesn't have yet
  return gained;
}

function familyRewardHtml() {
  const st = familyBonusStats();
  const segs = [];
  for (let i = 1; i <= FAMILY_REWARD_EVERY; i++) segs.push('<span class="fr-seg' + (i <= st.progressOutOfTen ? " on" : "") + '"></span>');
  const caption = st.unlocked
    ? "🎉 10 / 10 — Family Reward Unlocked! " + FAMILY_REWARD_IDEAS.charAt(0).toUpperCase() + FAMILY_REWARD_IDEAS.slice(1) + "!"
    : st.progressOutOfTen + " / 10 toward next Family Reward (" + FAMILY_REWARD_IDEAS + "!)";
  return '<div class="fb-pills fb-totals"><span class="flame-pill fb-total">🌟 Total Sweeps: ' + st.totalSweeps + "</span>" +
    (st.rewardsEarned > 0 ? '<span class="flame-pill fb-rewards">🎁 Rewards Earned: ' + st.rewardsEarned + "</span>" : "") + "</div>" +
    '<div class="fr-head"><span>Family Reward Progress</span><b class="fr-count">' + st.progressOutOfTen + " / 10" + (st.unlocked ? " 🎉 Reward Unlocked!" : "") + "</b></div>" +
    '<div class="fr-bar' + (st.unlocked ? " unlocked" : "") + '" role="progressbar" aria-valuemin="0" aria-valuemax="10" aria-valuenow="' + st.progressOutOfTen + '">' + segs.join("") + "</div>" +
    '<div class="fr-caption' + (st.unlocked ? " unlocked" : "") + '">' + caption + "</div>";
}

// Plays the celebration for the logged-in user and remembers they've seen it (so it never loops).
function celebrate(entries) {
  if (!entries || !entries.length || !currentUser || !users[currentUser]) return false;
  markSweepsSeen(currentUser, entries);
  const replay = entries.every(e => Date.now() - Date.parse(e.at) > 120000);
  showCelebration(entries, replay);
  return true;
}

// Called when this device just detected brand-new sweeps (live check-off or Alexa sync).
function handleNewSweeps(entries) {
  const fresh = recordSweeps(entries);
  if (!fresh.length) return;
  publishSweeps();
  if (currentUser && users[currentUser]) celebrate(unseenSweepsFor(currentUser));
}

// On login / app open / coming back to the app: replay today's sweeps this person hasn't seen yet.
function checkSweepReplay() {
  if (!currentUser || !users[currentUser]) return false;
  const unseen = unseenSweepsFor(currentUser);
  if (!unseen.length) return false;
  return celebrate(unseen);
}

let celebrationTimer = null;
let celebrationHideTimer = null;
let celebrationShown = [];

function buildCelebrationFx() {
  const reduce = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) return "";
  const small = (typeof window !== "undefined" && window.innerWidth ? window.innerWidth : 800) < 600;
  const colors = ["#ff4d6d", "#ffd700", "#00e5ff", "#7cff6b", "#b388ff", "#ff9f1c", "#ff7ab8", "#4dabff"];
  const rnd = (a, b) => a + Math.random() * (b - a);
  let html = '<div class="cel-fx">';
  for (let i = 0; i < 14; i++) html += '<b style="--a:' + Math.round(i * (360 / 14)) + 'deg;animation-delay:' + (i % 2 ? 0.05 : 0) + 's"></b>';
  const sparks = small ? 22 : 34;
  for (let i = 0; i < sparks; i++) {
    const ang = rnd(0, Math.PI * 2);
    const dist = rnd(90, small ? 190 : 280);
    html += '<s style="background:' + colors[i % colors.length] + ";--tx:" + Math.round(Math.cos(ang) * dist) + "px;--ty:" + Math.round(Math.sin(ang) * dist) + 'px"></s>';
  }
  const n = small ? 40 : 70;
  for (let i = 0; i < n; i++) {
    html += '<i class="' + (i % 3 === 0 ? "round" : "") + '" style="left:' + rnd(0, 100).toFixed(1) + "%;background:" + colors[i % colors.length] +
      ";--dx:" + Math.round(rnd(-90, 90)) + "px;--rot:" + Math.round(rnd(360, 900)) + "deg;animation-duration:" + rnd(2.6, 4.4).toFixed(2) + "s;animation-delay:" + rnd(0, 1.4).toFixed(2) + 's"></i>';
  }
  return html + "</div>";
}

function showCelebration(entries, replay) {
  const ov = document.getElementById("celebrationOverlay");
  if (!ov) return false;
  clearTimeout(celebrationTimer);
  clearTimeout(celebrationHideTimer);
  const list = (entries || []).slice().sort((a, b) => (b.scope === "overall") - (a.scope === "overall"));
  celebrationShown = list;
  const hasOverall = list.some(e => e.scope === "overall");
  const trophy = hasOverall ? "🏆" : "🏅";
  const titles = list.map((e, i) => '<div class="cel-title' + (i ? " secondary" : "") + '">' + esc(e.icon) + " " + esc(e.label) + "!</div>").join("");
  let sub = "Everyone crushed it today!";
  if (!hasOverall && list.length === 1 && list[0].category) sub = "Everyone finished all their " + list[0].category + " today - great teamwork!";
  const rewardEntry = list.find(e => e.scope === "overall" && e.reward > 0);
  const rewardHtml = rewardEntry ? '<div class="cel-reward">🎉 10 / 10 — Family Reward Unlocked!<small>' + esc(FAMILY_REWARD_IDEAS.charAt(0).toUpperCase() + FAMILY_REWARD_IDEAS.slice(1)) + '!</small></div>' : "";
  ov.innerHTML = buildCelebrationFx() +
    '<div class="cel-card"><div class="cel-trophy">' + trophy + "</div>" +
    (replay ? '<div class="cel-tag">Earlier today</div>' : '<div class="cel-tag">Clean Sweep!</div>') +
    '<div class="cel-titles">' + titles + '</div>' + rewardHtml + '<div class="cel-sub">' + esc(sub) + '</div><div class="cel-hint">Tap anywhere to dismiss</div></div>';
  ov.classList.remove("out");
  ov.classList.add("show");
  ov.setAttribute("aria-hidden", "false");
  ov.onclick = dismissCelebration;
  celebrationTimer = setTimeout(dismissCelebration, CELEBRATION_MS);
  return true;
}

function dismissCelebration() {
  const ov = document.getElementById("celebrationOverlay");
  clearTimeout(celebrationTimer);
  celebrationTimer = null;
  if (!ov || !ov.classList.contains("show")) return;
  ov.classList.add("out"); // pointer-events:none immediately; fades out
  ov.onclick = null;
  clearTimeout(celebrationHideTimer);
  celebrationHideTimer = setTimeout(() => {
    ov.classList.remove("show");
    ov.classList.remove("out");
    ov.innerHTML = "";
    ov.setAttribute("aria-hidden", "true");
  }, 480);
}

let currentUser = localStorage.getItem("familyHubCurrentUser") || null;
let viewFilter = localStorage.getItem("familyHubViewFilter") || "all";
let currentTab = "overview";
// DEPRECATED: browser→api2.cursor.sh webhook, main check-off path through v36; kept from v37 to v44 only as a silent fallback when MQTT was offline; replaced by Flespi MQTT sync (v37). Commented out in v45 for reference.
// let webhookUrl = localStorage.getItem("familyHubWebhookUrl") || "";
// let webhookKey = localStorage.getItem("familyHubWebhookKey") || "";
let flespiToken = localStorage.getItem("familyHubFlespiToken") || "";
// v49: Google Apps Script webhook (app→Alexa, near real time). Fresh devices get the default URL; an explicit clear ("") stays cleared.
const DEFAULT_GAS_WEBHOOK_URL = "https://script.google.com/macros/s/AKfycbxUOZjxiGTShm8FK_ZpiMZPdY_lBROH_Xh6c1Z8b1B_7WNy74gwCaZ5BPuFUsKHmPpoqQ/exec";
const storedGasWebhookUrl = localStorage.getItem("familyHubGasWebhookUrl");
let gasWebhookUrl = storedGasWebhookUrl === null ? DEFAULT_GAS_WEBHOOK_URL : storedGasWebhookUrl;
let gasWebhookSecret = localStorage.getItem("familyHubGasWebhookSecret") || ""; // never hardcoded; entered in Settings
let mqttClient = null;
const MQTT_URL = "wss://mqtt.flespi.io:443";
const MQTT_TOPIC = "family/hub/tasks";
const MQTT_PENDING_PREFIX = "family/hub/pending_alexa/";
let lastMqttMessageAt = 0;
let lastLocalEditAt = 0;
const KID_NAMES = ["Ben", "Sarah", "Emma"];
let editingTaskId = null;

const content = document.getElementById("content");
const userSelect = document.getElementById("userSelect");
const loginScreen = document.getElementById("loginScreen");
const app = document.getElementById("app");
const floatingAdd = document.getElementById("floatingAdd");
const addModal = document.getElementById("addModal");
const settingsModal = document.getElementById("settingsModal");
applyActiveTheme();
refreshAvatarLabels();

// ===== v45: cross-device streak sync over Flespi MQTT (retained, QoS 1) =====
// Topic family/hub/streaks. Payload:
// { v: 1, updatedAt: ISO,
//   people: { <Person>: { overall: <entry>, categories: { <Category>: <entry> },
//                         freezes: { legacy, grants: [id], uses: [id] } } },
//   family: { overall: <entry>, categories: { <Category>: <entry> } } }
// entry = { current, best, lastDate, frozenDate, rev, resetDate, resetRev }
//
// Merge rules (per entry, commutative, so every device converges on the same result):
//  1. rev: a parent reset bumps rev. The higher rev wins outright (a reset lowers the streak on purpose).
//  2. Break: if one copy ends on day D and the other has resetDate R with D < R <= today, the first copy
//     ended before a real missed day and is dead; the other copy wins even if its lastDate is older.
//  3. Otherwise the later lastDate wins; on a tie the higher current wins; then a real completion beats a
//     frozen placeholder; then the higher resetRev; then a stable tiebreak.
//  4. best = max of both (a best is never lowered).
//  5. resetDate = the later of the two.
// Freezes: a person's bank is a ledger, never a plain number:
//   bank = legacy + grants (extra-chore task keys + manual parent banks, each with a unique id) - uses.
//   Grants and uses merge by set union, legacy by max, so a freeze is never banked twice or spent twice.
const STREAKS_TOPIC = "family/hub/streaks";
const FREEZE_LEDGER_KEY = "familyHubFreezeLedger";
const STREAK_DEVICE_KEY = "familyHubDeviceId";
const STREAK_SYNC_MAX_N = 3660;
const STREAK_SYNC_MAX_IDS = 500;

let streakDeviceId = localStorage.getItem(STREAK_DEVICE_KEY) || "";
if (!streakDeviceId) {
  streakDeviceId = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  try { localStorage.setItem(STREAK_DEVICE_KEY, streakDeviceId); } catch (e) {}
}

function isSyncDate(d) { return typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d); }
function syncNum(n, max) { n = Number(n); return Number.isInteger(n) && n >= 0 && n <= max ? n : null; }

// Validates one incoming entry. Returns a clean entry or null.
function normSyncEntry(e) {
  if (!e || typeof e !== "object") return null;
  const current = syncNum(e.current, STREAK_SYNC_MAX_N);
  const best = syncNum(e.best === undefined ? e.current : e.best, STREAK_SYNC_MAX_N);
  if (current === null || best === null) return null;
  const lastDate = e.lastDate === null || e.lastDate === undefined ? null : (isSyncDate(e.lastDate) ? e.lastDate : undefined);
  const frozenDate = e.frozenDate === null || e.frozenDate === undefined ? null : (isSyncDate(e.frozenDate) ? e.frozenDate : undefined);
  const resetDate = e.resetDate === null || e.resetDate === undefined ? null : (isSyncDate(e.resetDate) ? e.resetDate : undefined);
  if (lastDate === undefined || frozenDate === undefined || resetDate === undefined) return null;
  if (current > 0 && !lastDate) return null;
  const rev = syncNum(e.rev || 0, 1000000);
  const resetRev = syncNum(e.resetRev || 0, 1000000);
  if (rev === null || resetRev === null) return null;
  return { current, best: Math.max(best, current), lastDate, frozenDate, rev, resetDate, resetRev };
}

function localEntry(s) {
  s = s || {};
  return { current: Number(s.current) || 0, best: Math.max(Number(s.best) || 0, Number(s.current) || 0), lastDate: s.lastDate || null,
    frozenDate: s.frozenDate || null, rev: Number(s.rev) || 0, resetDate: s.resetDate || null, resetRev: Number(s.resetRev) || 0 };
}

function laterDate(a, b) { if (!a) return b || null; if (!b) return a || null; return a > b ? a : b; }

// x is dead if y recorded a real break after x's last credited day
function entryDead(x, y, today) {
  return Boolean(x.lastDate && y.resetDate && x.lastDate < y.resetDate && y.resetDate <= today);
}

function pickEntry(a, b, today) {
  if (a.rev !== b.rev) return a.rev > b.rev ? a : b;
  const da = entryDead(a, b, today), db = entryDead(b, a, today);
  if (da !== db) return da ? b : a;
  const la = a.lastDate || "", lb = b.lastDate || "";
  if (la !== lb) return la > lb ? a : b;
  if (a.current !== b.current) return a.current > b.current ? a : b;
  const fa = a.frozenDate ? 1 : 0, fb = b.frozenDate ? 1 : 0;
  if (fa !== fb) return fa ? b : a;
  if (a.resetRev !== b.resetRev) return a.resetRev > b.resetRev ? a : b;
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
}

// Pure merge of two entries.
function mergeStreakEntry(a, b, today) {
  a = localEntry(a); b = localEntry(b);
  const w = pickEntry(a, b, today);
  let resetDate = laterDate(a.resetDate, b.resetDate);
  // (a resetDate at or before the winner's lastDate is harmless: the dead check needs lastDate < resetDate)
  return { current: w.current, best: Math.max(a.best, b.best, w.current), lastDate: w.lastDate, frozenDate: w.frozenDate,
    rev: Math.max(a.rev, b.rev), resetDate, resetRev: Math.max(a.resetRev, b.resetRev) };
}

function sameEntry(a, b) { return JSON.stringify(localEntry(a)) === JSON.stringify(localEntry(b)); }

function applyEntry(target, m) {
  const changed = !sameEntry(target, m);
  target.current = m.current; target.best = m.best; target.lastDate = m.lastDate; target.frozenDate = m.frozenDate;
  if (m.rev) target.rev = m.rev; else delete target.rev;
  if (m.resetDate) target.resetDate = m.resetDate; else delete target.resetDate;
  if (m.resetRev) target.resetRev = m.resetRev; else delete target.resetRev;
  return changed;
}

// ---- freeze ledger ----
function cleanIds(list) {
  const out = [];
  (Array.isArray(list) ? list : []).forEach(x => {
    if (typeof x === "string" && x.length > 0 && x.length <= 200 && !out.includes(x)) out.push(x);
  });
  return out.slice(0, STREAK_SYNC_MAX_IDS);
}
function normLedger(l) {
  l = l && typeof l === "object" ? l : {};
  let legacy = Number(l.legacy);
  if (!Number.isInteger(legacy) || legacy < -1000 || legacy > 1000) legacy = 0;
  return { legacy, grants: cleanIds(l.grants), uses: cleanIds(l.uses) };
}
function ledgerBank(l) {
  const refunds = l.grants.filter(g => g.indexOf("refund|") === 0).length;
  const spent = Math.max(0, l.uses.length - refunds);
  const plainGrants = l.grants.length - refunds;
  return Math.max(0, l.legacy + plainGrants - spent);
}
function mergeLedger(a, b) {
  a = normLedger(a); b = normLedger(b);
  return { legacy: Math.max(a.legacy, b.legacy), grants: cleanIds(a.grants.concat(b.grants)).sort(), uses: cleanIds(a.uses.concat(b.uses)).sort() };
}
let freezeLedger = loadJson(FREEZE_LEDGER_KEY, null);
if (!freezeLedger || typeof freezeLedger !== "object") {
  // First run on v45: the bank this device already had becomes its starting balance (merged across devices by max).
  freezeLedger = {};
  PEOPLE.forEach(p => { freezeLedger[p] = { legacy: Math.max(0, Number(streakFreezes[p]) || 0), grants: [], uses: [] }; });
} else {
  PEOPLE.forEach(p => { freezeLedger[p] = normLedger(freezeLedger[p]); });
  // v47: if the saved bank (familyHubStreakFreezes) is higher than the ledger, keep the saved bank.
  // Covers a ledger that was created empty while the old per-device bank still had freezes.
  PEOPLE.forEach(p => {
    const saved = Math.max(0, Number(rawFreezes && rawFreezes[p]) || 0);
    const bank = ledgerBank(freezeLedger[p]);
    if (saved > bank) freezeLedger[p].legacy += saved - bank;
  });
}
function saveFreezeLedger() { try { localStorage.setItem(FREEZE_LEDGER_KEY, JSON.stringify(freezeLedger)); } catch (e) {} }
function addFreezeGrant(person, id) {
  if (!PEOPLE.includes(person)) return;
  const l = freezeLedger[person];
  if (!l.grants.includes(id)) l.grants.push(id);
}
function addFreezeUse(person, id) {
  if (!PEOPLE.includes(person)) return;
  const l = freezeLedger[person];
  if (!l.uses.includes(id)) l.uses.push(id);
}
function refreshFreezeBanks() { PEOPLE.forEach(p => { streakFreezes[p] = ledgerBank(freezeLedger[p]); }); }
refreshFreezeBanks();
saveFreezeLedger();

// ---- break detection from shared task facts ----
// First day after lastDate (before today) that has loaded task data and was really missed, or null.
function missedDayAfter(person, category, lastDate) {
  if (!lastDate) return null;
  const today = todayStr();
  let d = addDaysStr(lastDate, 1), guard = 0;
  while (d < today && guard++ < 60) {
    if (dateHasTaskData(d)) {
      const list = getRequiredTasks(person, category, d);
      if (list.length > 0 && !list.every(t => t.done) && !(category && isPastFrozen(person, category, d))) return d;
    }
    d = addDaysStr(d, 1);
  }
  return null;
}

function markBreaks() {
  PEOPLE.forEach(person => {
    [[streaks[person], null]].concat(CATEGORY_NAMES.map(c => [categoryStreaks[person][c], c])).forEach(([s, cat]) => {
      if (!s.lastDate || s.current <= 0) return;
      if (cat && s.frozenDate) return; // protected by a freeze
      const m = missedDayAfter(person, cat, s.lastDate);
      if (m && (!s.resetDate || m > s.resetDate)) { s.resetDate = m; s.resetRev = (Number(s.resetRev) || 0) + 1; }
    });
  });
}

// ---- snapshot / publish ----
let streaksSynced = false;      // true once the retained message (or its absence) is known
let lastPublishedStreaks = "";

function streakSnapshot() {
  const out = { v: 1, updatedAt: new Date().toISOString(), people: {}, family: { overall: localEntry(familyStreaks.overall), categories: {} } };
  PEOPLE.forEach(p => {
    const o = { overall: localEntry(streaks[p]), categories: {}, freezes: normLedger(freezeLedger[p]) };
    CATEGORY_NAMES.forEach(c => { o.categories[c] = localEntry(categoryStreaks[p][c]); });
    out.people[p] = o;
  });
  CATEGORY_NAMES.forEach(c => { out.family.categories[c] = localEntry(familyStreaks.categories[c]); });
  return out;
}
function snapshotKey(snap) { const c = Object.assign({}, snap); delete c.updatedAt; return JSON.stringify(c); }

function publishStreaks() {
  if (!(mqttClient && mqttClient.connected) || !streaksSynced) return false;
  try {
    const snap = streakSnapshot();
    mqttClient.publish(STREAKS_TOPIC, JSON.stringify(snap), { qos: 1, retain: true });
    lastPublishedStreaks = snapshotKey(snap);
    return true;
  } catch (e) {
    console.log("MQTT publish streaks failed", e);
    return false;
  }
}

// Called from save(): share local streak changes once the retained state has been merged.
function streaksSaved() {
  refreshFreezeBanks();
  saveFreezeLedger();
  if (!streaksSynced) return;
  if (snapshotKey(streakSnapshot()) !== lastPublishedStreaks) publishStreaks();
}

// Merges a validated incoming payload into local state. Returns true if anything local changed.
function mergeStreakPayload(data) {
  const today = todayStr();
  let changed = false;
  if (!data || typeof data !== "object") return false;
  const people = data.people && typeof data.people === "object" ? data.people : {};
  PEOPLE.forEach(p => {
    const inc = people[p];
    if (!inc || typeof inc !== "object") return;
    const io = normSyncEntry(inc.overall);
    if (io && applyEntry(streaks[p], mergeStreakEntry(streaks[p], io, today))) changed = true;
    const cats = inc.categories && typeof inc.categories === "object" ? inc.categories : {};
    CATEGORY_NAMES.forEach(c => {
      const ic = normSyncEntry(cats[c]);
      if (ic && applyEntry(categoryStreaks[p][c], mergeStreakEntry(categoryStreaks[p][c], ic, today))) changed = true;
    });
    if (inc.freezes && typeof inc.freezes === "object") {
      const before = JSON.stringify(normLedger(freezeLedger[p]));
      const m = mergeLedger(freezeLedger[p], inc.freezes);
      if (JSON.stringify(m) !== before) { freezeLedger[p] = m; changed = true; }
    }
  });
  const fam = data.family && typeof data.family === "object" ? data.family : null;
  if (fam) {
    const fo = normSyncEntry(fam.overall);
    if (fo && applyEntry(familyStreaks.overall, mergeStreakEntry(familyStreaks.overall, fo, today))) changed = true;
    const fc = fam.categories && typeof fam.categories === "object" ? fam.categories : {};
    CATEGORY_NAMES.forEach(c => {
      const f = normSyncEntry(fc[c]);
      if (f && applyEntry(familyStreaks.categories[c], mergeStreakEntry(familyStreaks.categories[c], f, today))) changed = true;
    });
  }
  refreshFreezeBanks();
  saveFreezeLedger();
  return changed;
}

// Does the broker's copy lack anything we know (so we should publish the merge)?
function brokerLacksStreaks(data) {
  const today = todayStr();
  const lacks = (mine, inc) => {
    const i = normSyncEntry(inc);
    if (!i) return true;
    return !sameEntry(mergeStreakEntry(mine, i, today), i);
  };
  const people = data && data.people && typeof data.people === "object" ? data.people : {};
  for (const p of PEOPLE) {
    const inc = people[p] && typeof people[p] === "object" ? people[p] : {};
    if (lacks(streaks[p], inc.overall)) return true;
    for (const c of CATEGORY_NAMES) if (lacks(categoryStreaks[p][c], (inc.categories || {})[c])) return true;
    const il = inc.freezes && typeof inc.freezes === "object" ? normLedger(inc.freezes) : null;
    if (!il) return true;
    const u = mergeLedger(freezeLedger[p], il);
    if (JSON.stringify(u) !== JSON.stringify({ legacy: il.legacy, grants: il.grants.slice().sort(), uses: il.uses.slice().sort() })) return true;
  }
  const fam = data && data.family && typeof data.family === "object" ? data.family : {};
  if (lacks(familyStreaks.overall, fam.overall)) return true;
  for (const c of CATEGORY_NAMES) if (lacks(familyStreaks.categories[c], (fam.categories || {})[c])) return true;
  return false;
}


// v47: an empty retained topic sends nothing, so "no message yet" doesn't prove the broker has nothing.
// Publish a NON-retained copy of our snapshot: the broker echoes it back to this subscriber, and if a retained
// message exists it is delivered first. Only if our echo arrives without any retained message first do we seed.
let streaksProbeId = null;
function probeStreaksRetained(client) {
  if (!(client && client.connected) || streaksSynced) return;
  const id = "probe|" + streakDeviceId + "|" + Date.now();
  streaksProbeId = id;
  try {
    const snap = streakSnapshot();
    snap.probe = id;
    client.publish(STREAKS_TOPIC, JSON.stringify(snap), { qos: 1, retain: false });
  } catch (e) { console.log("MQTT probe streaks failed", e); }
  // retry later if the echo never comes back
  setTimeout(() => { if (mqttClient === client && !streaksSynced) probeStreaksRetained(client); }, 15000);
}

function handleStreaksPayload(text, packet) {
  let data0 = null;
  try { data0 = text && text.trim() ? JSON.parse(text) : null; } catch (e) { data0 = null; }
  if (data0 && typeof data0 === "object" && data0.probe) {
    // our own non-retained probe came back
    if (packet && packet.retain) return false; // shouldn't happen (probe isn't retained)
    if (!streaksSynced && data0.probe === streaksProbeId) {
      // nothing retained arrived before our probe: the topic is empty, seed it
      streaksSynced = true;
      publishStreaks();
    }
    return false;
  }
  streaksSynced = true;
  let data = null;
  if (text && text.trim()) {
    try { data = JSON.parse(text); } catch (e) { data = null; }
  }
  let changed = false;
  if (data && typeof data === "object") {
    changed = mergeStreakPayload(data);
    markBreaks();
    if (changed) {
      save();
      if (currentUser) render();
    }
  }
  if (!data || brokerLacksStreaks(data)) publishStreaks();
  else lastPublishedStreaks = snapshotKey(streakSnapshot());
  return changed;
}

// Parent-only reset (no UI yet): bumps rev so the reset wins over every other device.
function resetStreakEntry(person, category) {
  if (!isParent()) return false;
  const s = person === "Family" ? (category ? familyStreaks.categories[category] : familyStreaks.overall) : (category ? categoryStreaks[person] && categoryStreaks[person][category] : streaks[person]);
  if (!s) return false;
  s.rev = (Number(s.rev) || 0) + 1;
  s.current = 0; s.lastDate = null; s.frozenDate = null;
  delete s.resetDate;
  save();
  return true;
}

// v66: only parents can attach a Streak Freeze; a task created by a kid never carries one.
function isKidCreatedTask(t) {
  return Boolean(t && ["Ben", "Sarah", "Emma"].includes(t.createdBy));
}
function stripKidTaskFreeze(t) {
  if (isKidCreatedTask(t)) {
    if (t.earnsFreeze) t.earnsFreeze = false;
    ["freezeAwards", "freezesAwarded", "freezes", "streakFreezes"].forEach(k => { if (k in t) delete t[k]; });
  }
  return t;
}
function stripKidTaskFreezes() {
  if (Array.isArray(tasks)) tasks.forEach(stripKidTaskFreeze);
}
function syncTaskFreezeVisibility(task = null) {
  const box = document.getElementById("taskEarnsFreeze");
  if (!box) return;
  const show = isParent() && !isKidCreatedTask(task);
  const wrap = document.getElementById("taskFreezeGroup") || box.closest && box.closest(".field-group");
  if (wrap) {
    wrap.hidden = !show;
    wrap.style.display = show ? "" : "none";
  }
  if (!show) box.checked = false;
}

function save() {
  stripKidTaskFreezes();
  localStorage.setItem("familyHubTasks", JSON.stringify(tasks));
  localStorage.setItem(DELETED_TASKS_KEY, JSON.stringify(deletedTasks)); // v56
  localStorage.setItem("familyHubStreaks", JSON.stringify(streaks));
  localStorage.setItem("familyHubAchievements", JSON.stringify(achievements));
  localStorage.setItem("familyHubCategoryStreaks", JSON.stringify(categoryStreaks));
  localStorage.setItem("familyHubFamilyStreaks", JSON.stringify(familyStreaks));
  localStorage.setItem("familyHubTaskFlags", JSON.stringify(taskFlags));
  streaksSaved(); // v45: share streak changes with the other devices
  localStorage.setItem("familyHubStreakFreezes", JSON.stringify(streakFreezes)); // after the ledger refresh (v47)
  saveUserPrefs();
  saveSweeps();
  saveFamilyBonus();
  if (currentUser) localStorage.setItem("familyHubCurrentUser", currentUser);
  localStorage.setItem("familyHubViewFilter", viewFilter);
  // DEPRECATED: browser→api2.cursor.sh webhook, main check-off path through v36; kept from v37 to v44 only as a silent fallback when MQTT was offline; replaced by Flespi MQTT sync (v37). Commented out in v45 for reference.
  // localStorage.setItem("familyHubWebhookUrl", webhookUrl);
  // localStorage.setItem("familyHubWebhookKey", webhookKey);
  localStorage.setItem("familyHubFlespiToken", flespiToken);
  localStorage.setItem("familyHubGasWebhookUrl", gasWebhookUrl); // v49
  localStorage.setItem("familyHubGasWebhookSecret", gasWebhookSecret); // v49
}

function isParent() {
  return currentUser === "Josh" || currentUser === "Anne";
}

function canEditTask(task) {
  if (isParent()) return true;
  return Boolean(currentUser && task && task.person === currentUser);
}

// ===== v59: kids can add their OWN tasks, and edit/delete only tasks they created themselves =====
function isKid() {
  return Boolean(currentUser) && KID_NAMES.includes(currentUser);
}
function canModifyTask(task) {
  if (isParent()) return true;
  return Boolean(isKid() && task && task.source === "app" && !isHubTask(task) && task.createdBy === currentUser
    && (task.assignee || task.person) === currentUser);
}
function canOpenAddTask() {
  return isParent() || isKid();
}
// Kids' Assignee selector is locked to themselves; parents get the full list back.
function lockAssigneeForKid() {
  const sel = document.getElementById("taskPerson");
  if (!sel) return;
  if (isKid()) {
    sel.value = currentUser;
    sel.disabled = true;
    Array.from(sel.options || []).forEach(o => { o.hidden = o.disabled = o.value !== currentUser; });
  } else {
    sel.disabled = false;
    Array.from(sel.options || []).forEach(o => { o.hidden = o.disabled = false; });
  }
  if (!isParent() && typeof multiHideModal === "function") multiHideModal();
  if (typeof editingTaskId !== "undefined") {
    if (!isParent() && typeof document.querySelectorAll === "function") {
      const w = Array.from(document.querySelectorAll("[data-assignee-dd]")).find(x => x.dataset.assigneeDd === "taskPerson");
      if (w) { w.hidden = true; if (sel.classList) sel.classList.remove("assignee-native-hidden"); }
    }
  }
}

// Local (device timezone) dates - NOT UTC - so Hawaii stays on "today" after 2 PM HST.
function formatLocalDate(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function daysAgoStr(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return formatLocalDate(d);
}

function todayStr() {
  return formatLocalDate(new Date());
}

function yesterdayStr() {
  return daysAgoStr(1);
}

function tomorrowStr() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return formatLocalDate(d);
}

function getTaskDate(task) {
  if (task.dueDate) return task.dueDate;
  return todayStr();
}

function groupByDay(taskList) {
  const groups = {};
  taskList.forEach(t => {
    const date = getTaskDate(t);
    if (!groups[date]) groups[date] = [];
    groups[date].push(t);
  });
  return Object.keys(groups).sort().map(date => ({ date, tasks: groups[date] }));
}

// Stable sort by due time; tasks without a time go last.
function sortByDueTime(list) {
  return list.map((t, i) => [t, i]).sort((a, b) => {
    const x = a[0].dueTime || "99:99", y = b[0].dueTime || "99:99";
    return x < y ? -1 : x > y ? 1 : a[1] - b[1];
  }).map(q => q[0]);
}

// ===== v44: tasks can't be checked off before the day they are due (HST) =====
function isFutureTask(t) { return Boolean(t && t.dueDate && t.dueDate > todayStr()); }
function opensLabel(t) {
  const d = t.dueDate;
  if (d === tomorrowStr()) return "Opens tomorrow";
  return "Opens " + parseYmd(d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}
// An early check-off (e.g. from an old cached client) is ignored: future tasks are always shown as not done.
function clearEarlyCheckOffs() {
  let changed = false;
  tasks.forEach(t => {
    if (isFutureTask(t) && (t.done || t.completed)) {
      t.done = false; t.completed = false;
      if (isHubTask(t)) delete t.updatedAt;
      changed = true;
    }
  });
  return changed;
}

clearEarlyCheckOffs(); // stored state from an older version may hold an early check-off


// ===== v48: past-day streak freezes =====
// A freeze used on a past day D for person+category is the ledger use "past|person|category|D|n".
// Undo adds the grant "refund|past|person|category|D|n". Both are union-merged and kept by older clients,
// so a freeze is never double-spent and an undo reaches every device. The day is frozen while uses > refunds.
const PAST_VIEW_DAYS = 14;
function pastPrefix(person, category, date) { return "past|" + person + "|" + category + "|" + date + "|"; }
function pastFreezeState(person, category, date) {
  const l = freezeLedger[person] || { grants: [], uses: [] };
  const pre = pastPrefix(person, category, date);
  const uses = l.uses.filter(u => u.indexOf(pre) === 0).length;
  const refunds = l.grants.filter(g => g.indexOf("refund|" + pre) === 0).length;
  return { uses, refunds, active: uses > refunds };
}
function isPastFrozen(person, category, date) {
  if (!person || !category || !freezeLedger[person]) return false;
  return pastFreezeState(person, category, date).active;
}
function canFreezePastDay(person, category, date) {
  if (!FREEZE_CATEGORIES.includes(category) || !PEOPLE.includes(person)) return false;
  if (!(date < todayStr())) return false;
  if (isPastFrozen(person, category, date)) return false;
  const list = getRequiredTasks(person, category, date);
  return list.length > 0 && !list.every(t => t.done);
}
function usePastFreeze(person, category, date) {
  if (!currentUser || !(isParent() || currentUser === person)) return false;
  if (!canFreezePastDay(person, category, date)) return false;
  if ((streakFreezes[person] || 0) < 1) return false;
  const st = pastFreezeState(person, category, date);
  addFreezeUse(person, pastPrefix(person, category, date) + (st.uses + 1));
  refreshFreezeBanks();
  updateStreaks();
  save();
  render();
  showToast("🧊 Freeze used on " + person + "'s " + category + " for " + shortDayLabel(date) + ".", "freeze");
  return true;
}
function undoPastFreeze(person, category, date) {
  if (!currentUser || !(isParent() || currentUser === person)) return false;
  const st = pastFreezeState(person, category, date);
  if (!st.active) return false;
  addFreezeGrant(person, "refund|" + pastPrefix(person, category, date) + st.uses);
  refreshFreezeBanks();
  save();
  render();
  showToast("↩️ Freeze refunded to " + person + ".", "freeze");
  return true;
}
function pastFreezeBarHtml(date) {
  const people = PEOPLE.filter(p => viewFilter === "all" || viewFilter === p);
  let rows = "";
  people.forEach(person => {
    FREEZE_CATEGORIES.forEach(cat => {
      const allowed = currentUser && (isParent() || currentUser === person);
      if (!allowed) return;
      const frozen = isPastFrozen(person, cat, date);
      const key = esc(person + "|" + cat + "|" + date);
      if (frozen) {
        rows += '<div class="past-freeze-row" data-freeze-person="' + esc(person) + '" data-freeze-cat="' + esc(cat) + '"><span><span class="' + personClass(person) + '">' + esc(person) + '</span> · ' + getIcon(cat) + ' ' + esc(cat) + ' <span class="frozen-tag">🧊 Frozen</span></span>' +
          '<button type="button" class="mini-btn" data-undo-past-freeze="' + key + '">↩️ Undo freeze</button></div>';
      } else if (canFreezePastDay(person, cat, date)) {
        const none = (streakFreezes[person] || 0) < 1;
        rows += '<div class="past-freeze-row" data-freeze-person="' + esc(person) + '" data-freeze-cat="' + esc(cat) + '"><span><span class="' + personClass(person) + '">' + esc(person) + '</span> · ' + getIcon(cat) + ' ' + esc(cat) + ' · not finished</span>' +
          '<button type="button" class="mini-btn freeze-btn" data-past-freeze="' + key + '"' + (none ? " disabled" : "") + '>🧊 Use freeze' + (none ? " (none left)" : " (❄️ " + streakFreezes[person] + ")") + '</button></div>';
      }
    });
  });
  if (!rows) return "";
  return '<div class="card past-freeze-card"><div class="section-title"><span class="icon">🧊</span> Streak freezes for this day</div>' + rows + '</div>';
}
function pastNoteHtml() {
  return '<div class="preview-note">🕘 <strong>Past day</strong> — unfinished tasks can still be checked off, or kept with a streak freeze (🧊).</div>';
}
function earliestPastDate() { return addDaysStr(todayStr(), -PAST_VIEW_DAYS); }

// ===== v42: view other days (read-only preview built from forecast.json) =====
// Preview rows are NEVER added to tasks[], so they cannot be checked off and cannot touch streaks.
let viewDate = null;      // null = today
let calMonth = null;      // "YYYY-MM" currently shown in the date picker
let forecast = null;
let forecastLoadedAt = 0;
try { forecast = JSON.parse(localStorage.getItem("familyHubForecast") || "null"); } catch (e) { forecast = null; }

function pad2(n) { return String(n).padStart(2, "0"); }
function parseYmd(s) { const p = String(s).split("-"); return new Date(+p[0], +p[1] - 1, +p[2], 12); }
function addDaysStr(s, n) { const d = parseYmd(s); d.setDate(d.getDate() + n); return formatLocalDate(d); }
function longDayLabel(s) { return parseYmd(s).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }); }
function shortDayLabel(s) { return parseYmd(s).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }); }
function daysBetween(a, b) { return Math.round((parseYmd(b) - parseYmd(a)) / 86400000); }

// The day being viewed; falls back to today (and resets) if the saved day is now in the past.
function viewingDate() {
  const t = todayStr();
  if (viewDate && viewDate === t) viewDate = null;
  if (viewDate && viewDate < earliestPastDate()) viewDate = null;
  return viewDate || t;
}
function isFutureView() { return viewingDate() > todayStr(); }
function isPastView() { return viewingDate() < todayStr(); }
function forecastEnd() {
  const t = tomorrowStr();
  return forecast && forecast.to && forecast.to > t ? forecast.to : t;
}
function setViewDate(d) {
  viewDate = (!d || d === todayStr()) ? null : d;
  calMonth = null;
  closeDateModal();
  render();
}

async function loadForecast() {
  try {
    const res = await fetch("./forecast.json?" + Date.now());
    if (!res.ok) return false;
    const f = await res.json();
    if (!f || !f.days) return false;
    forecast = f;
    forecastLoadedAt = Date.now();
    try { localStorage.setItem("familyHubForecast", JSON.stringify(f)); } catch (e) {}
    return true;
  } catch (e) {
    console.log("No forecast.json yet");
    return false;
  }
}

// Forecast rows for a day as display-only task objects, minus anything already live in tasks[].
function previewTasksFor(date) {
  const rows = forecast && forecast.days && forecast.days[date];
  if (!rows) return [];
  const keys = new Set();
  tasks.filter(t => getTaskDate(t) === date).forEach(t => {
    const base = String(t.person || "").toLowerCase() + "|" + String(t.title || "").trim().toLowerCase();
    keys.add(base + "|" + (t.dueTime || ""));
    if (t.source === "alexa") keys.add(base);
    if (t.tvAutoCreated) keys.add(base + "|tvauto");
  });
  const out = [];
  rows.forEach((r0, i) => {
    if (multiForecastRemoved(r0, date)) return;
    const r = manualForecastRow(ovForecastRow(r0, date), date);
    const base = String(r[0]).toLowerCase() + "|" + String(r[1]).trim().toLowerCase();
    if (keys.has(base + "|" + (r[3] || "")) || (r[4] === "a" && keys.has(base)) || keys.has(base + "|tvauto")) return;
    out.push({ id: "preview-" + date + "-" + i, title: r[1], person: r[0], assignee: r[0], category: r[2], dueTime: r[3] || "", dueDate: date, done: false, source: "preview", preview: true });
  });
  return out.filter(t => !isTaskSnoozed(t, date)); // v62: snoozed forecast rows are hidden too
}

function viewDayTasks(date, cat) {
  const live = getFilteredTasks().filter(t => getTaskDate(t) === date && (!cat || t.category === cat));
  const prev = previewTasksFor(date).filter(t => (viewFilter === "all" || t.person === viewFilter) && (!cat || t.category === cat));
  return { live, preview: prev };
}

function renderPreviewTask(t) {
  return '<div class="task preview-task"><div class="check locked" aria-disabled="true" style="opacity:0.35; pointer-events:none"></div>' +
    '<div class="title">' + esc(t.title) + ' <small class="' + personClass(t.person) + '">· ' + esc(t.person) + '</small>' +
    (t.dueTime ? ' <small class="t-meta">· ' + formatDue(t.dueTime) + '</small>' : "") + '</div>' +
    '<div class="preview-tag">Preview</div></div>';
}

function previewNoteHtml() {
  return '<div class="preview-note">👀 <strong>Preview</strong> — schedule may change. Tasks can be checked off on the day.</div>';
}

// ===== v50: tap a person's category (Chores, School Prep, Homework, Hygiene, Overall) anywhere to open that
// section for that person, keeping the selected day, so a streak freeze can be applied there.
// Viewing only: permissions are unchanged (kids still can't check off or freeze another person's tasks).
const JUMP_TAB_FOR = { "Hygiene": "hygiene", "School Prep": "school", "Homework": "homework", "Chores": "chores" };
function jumpAttrs(person, category, tab) {
  const label = tab === "streaks" ? ((person === "Family" ? "Family" : person + "'s") + " streaks") : (person === "Family" ? "Family" : person + "'s") + " " + (category || "Overall");
  return ' data-jump-person="' + esc(person) + '" data-jump-cat="' + esc(category || "") + '"' + (tab ? ' data-jump-tab="' + esc(tab) + '"' : "") + ' role="button" tabindex="0"' +
    ' aria-label="Open ' + esc(label) + '" title="Open ' + esc(label) + '"';
}
let jumpHighlight = null; // { person, category, date } of the last jump, highlighted once on the destination
// v51: the Streaks and Achievements tabs are summaries that always show today's streaks (they ignore the
// date bar's selected day), so a jump from there opens TODAY's section. Jumps made while a past/future day
// is actually on screen (Overview or a category tab) keep that day, so a freeze can be applied there.
function jumpGoesToToday() { return currentTab === "streaks" || currentTab === "achievements"; }
function jumpToPersonCategory(person, category, tab) {
  if (!currentUser) return false;
  const isFamily = person === "Family" || person === "all";
  if (!isFamily && !PEOPLE.includes(person)) return false;
  if (category && !CATEGORY_NAMES.includes(category)) category = "";
  if (jumpGoesToToday()) viewDate = null;
  viewFilter = isFamily ? "all" : person;
  if (userSelect) userSelect.value = viewFilter;
  jumpHighlight = { person: isFamily ? "Family" : person, category: category || "", date: viewingDate() };
  try { localStorage.setItem("familyHubViewFilter", viewFilter); } catch (e) {}
  switchToTab(tab === "streaks" ? "streaks" : (category ? JUMP_TAB_FOR[category] : "overview"));
  try { window.scrollTo(0, 0); } catch (e) {}
  return true;
}
function applyJumpHighlight() {
  const j = jumpHighlight;
  jumpHighlight = null;
  if (!j || !content || !content.querySelectorAll) return;
  const tabCat = currentTab === "overview" ? "" : (currentTab === "school" ? "School Prep" : currentTab.charAt(0).toUpperCase() + currentTab.slice(1));
  if (tabCat !== j.category) return;
  const rows = Array.from(content.querySelectorAll(".past-freeze-row"));
  let hit = false;
  rows.forEach(row => {
    const rp = row.dataset.freezePerson, rc = row.dataset.freezeCat;
    if (rp === j.person && (!j.category || rc === j.category)) { row.classList.add("jump-target"); hit = true; }
  });
  if (!hit && j.person !== "Family") {
    const fb = content.querySelector ? content.querySelector('[data-use-freeze="' + j.person + '|' + j.category + '"]') : null;
    if (fb && fb.classList) fb.classList.add("jump-target");
  }
}

function renderDateBar() {
  const bar = document.getElementById("dateBar");
  if (!bar) return;
  const today = todayStr();
  const vd = viewingDate();
  const nav = (act, label, dis) => '<button type="button" class="datebar-btn datebar-nav" data-act="' + act + '"' + (dis ? " disabled" : "") + ' aria-label="' + label + '">' + (act === "prev-day" ? "◀" : "▶") + '</button>';
  // v50: buttons live in their own group; on narrow phones the group drops below the day label instead of overlapping it.
  const actions = html => '<div class="datebar-actions">' + html + '</div>';
  const prevDis = vd <= earliestPastDate();
  const nextDis = vd >= forecastEnd();
  let html;
  if (vd === today) {
    html = '<div class="datebar-row"><div class="datebar-label"><span class="datebar-kicker">Today</span><span class="datebar-day">' + esc(longDayLabel(today)) + '</span></div>' +
      actions(nav("prev-day", "Previous day", prevDis) +
      '<button type="button" class="datebar-btn" data-act="pick">📅 Change day</button>' + nav("next-day", "Next day", nextDis)) + '</div>';
  } else {
    const n = daysBetween(today, vd);
    const rel = n < 0 ? (n === -1 ? "Yesterday" : (-n) + " days ago") : n === 1 ? "Tomorrow" : "In " + n + " days";
    html = '<div class="datebar-row viewing"><div class="datebar-label"><span class="datebar-kicker">Viewing · ' + rel + '</span><span class="datebar-day">' + esc(longDayLabel(vd)) + '</span></div>' +
      actions(nav("prev-day", "Previous day", prevDis) +
      '<button type="button" class="datebar-btn today-btn" data-act="today">↩ Today</button>' +
      '<button type="button" class="datebar-btn" data-act="pick">📅 Change day</button>' + nav("next-day", "Next day", nextDis)) + '</div>';
  }
  bar.innerHTML = html;
  bar.style.display = "block";
  if (floatingAdd) floatingAdd.style.display = (canOpenAddTask() && !isFutureView() && !isPastView()) ? "block" : "none";
}

function openDateModal() {
  calMonth = viewingDate().slice(0, 7);
  renderDateModal();
  const m = document.getElementById("dateModal");
  if (m) m.style.display = "flex";
  if (!forecastLoadedAt || Date.now() - forecastLoadedAt > 600000) loadForecast().then(ok => { if (ok) renderDateModal(); });
}
function closeDateModal() {
  const m = document.getElementById("dateModal");
  if (m) m.style.display = "none";
}
function shiftCalMonth(n) {
  const y = +calMonth.slice(0, 4), mo = +calMonth.slice(5, 7) - 1 + n;
  const d = new Date(y, mo, 1, 12);
  const next = d.getFullYear() + "-" + pad2(d.getMonth() + 1);
  if (next < earliestPastDate().slice(0, 7) || next > forecastEnd().slice(0, 7)) return; // stay within past window..forecast end
  calMonth = next;
  renderDateModal();
}

// A simple built-in month grid (no <input type="date">, which misbehaves on Echo Show / Silk).
function renderDateModal() {
  const body = document.getElementById("dateModalBody");
  if (!body) return;
  const today = todayStr(), tomorrow = tomorrowStr(), sel = viewingDate(), end = forecastEnd();
  if (!calMonth) calMonth = sel.slice(0, 7);
  const y = +calMonth.slice(0, 4), m = +calMonth.slice(5, 7) - 1;
  const startDow = new Date(y, m, 1, 12).getDay();
  const dim = new Date(y, m + 1, 0, 12).getDate();
  const minMonth = earliestPastDate().slice(0, 7), maxMonth = end.slice(0, 7);
  let cells = "";
  for (let i = 0; i < startDow; i++) cells += '<span class="cal-blank"></span>';
  for (let d = 1; d <= dim; d++) {
    const ds = y + "-" + pad2(m + 1) + "-" + pad2(d);
    const off = ds < earliestPastDate() || ds > end;
    const cls = "cal-day" + (ds === today ? " is-today" : "") + (ds === sel ? " is-selected" : "") + (off ? " is-off" : "");
    cells += '<button type="button" class="' + cls + '" data-date="' + ds + '"' + (off ? " disabled" : "") + ' aria-label="' + esc(longDayLabel(ds)) + '">' + d + '</button>';
  }
  const label = new Date(y, m, 1, 12).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  body.innerHTML =
    '<h3>Go to a day</h3>' +
    '<div class="date-quick">' +
      '<button type="button" class="date-big' + (sel === today ? " is-selected" : "") + '" data-date="' + today + '">Today<small>' + esc(shortDayLabel(today)) + '</small></button>' +
      '<button type="button" class="date-big' + (sel === tomorrow ? " is-selected" : "") + '" data-date="' + tomorrow + '">Tomorrow<small>' + esc(shortDayLabel(tomorrow)) + '</small></button>' +
    '</div>' +
    '<div class="cal-head">' +
      '<button type="button" class="cal-nav" data-act="prev-month"' + (calMonth <= minMonth ? " disabled" : "") + ' aria-label="Previous month">‹</button>' +
      '<div class="cal-title">' + esc(label) + '</div>' +
      '<button type="button" class="cal-nav" data-act="next-month"' + (calMonth >= maxMonth ? " disabled" : "") + ' aria-label="Next month">›</button>' +
    '</div>' +
    '<div class="cal-dow"><span>S</span><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span></div>' +
    '<div class="cal-grid">' + cells + '</div>' +
    '<p class="modal-note small" style="margin:0.7rem 0;">Past days (up to ' + PAST_VIEW_DAYS + ' days back) can be checked off or frozen. Future days are a read-only preview' + (forecast && forecast.to ? " through " + esc(shortDayLabel(forecast.to)) : "") + '.</p>' +
    '<div class="btn-row"><button type="button" class="btn btn-cancel" data-act="close-date">Close</button></div>';
}

function renderPastDayView(date) {
  if (currentTab === "overview") {
    content.innerHTML = pastNoteHtml() + pastFreezeBarHtml(date) + categories.map(cat => {
      const d = viewDayTasks(date, cat.name);
      const list = d.live;
      const done = list.filter(t => t.done).length;
      return '<div class="card overview-card jump-area" data-tab="' + cat.tab + '"' + jumpAttrs(viewFilter === "all" ? "Family" : viewFilter, cat.name) + '><div class="section-title"><span class="icon">' + cat.icon + '</span> ' + cat.name + '</div><div>' + done + ' / ' + list.length + ' done</div></div>';
    }).join("");
    document.querySelectorAll(".overview-card").forEach(card => { card.style.cursor = "pointer"; card.onclick = () => switchToTab(card.dataset.tab); });
    bindChecks();
    return;
  }
  const cat = currentTab === "school" ? "School Prep" : currentTab.charAt(0).toUpperCase() + currentTab.slice(1);
  const list = sortByDueTime(viewDayTasks(date, cat).live);
  content.innerHTML =
    '<div class="section-title"><span class="icon">' + getIcon(cat) + '</span> ' + cat + '</div>' +
    pastNoteHtml() + pastFreezeBarHtml(date) +
    '<div class="card">' + (list.length ? list.map(t => renderTask(t)).join("") : "<p class='muted-p'>No " + esc(cat) + " tasks on this day.</p>") + '</div>';
  bindChecks();
  applyJumpHighlight(); // v50
}

function bindChecks() {
  document.querySelectorAll(".check").forEach(el => {
    if (el.style.pointerEvents === "none" || el.getAttribute("aria-disabled") === "true") return;
    el.onclick = () => toggleTaskDone(el.dataset.id);
  });
}

function renderDayView(date) {
  if (date < todayStr()) { renderPastDayView(date); return; }
  const cats = categories;
  if (currentTab === "overview") {
    content.innerHTML = previewNoteHtml() + cats.map(cat => {
      const d = viewDayTasks(date, cat.name);
      const n = d.live.length + d.preview.length;
      return '<div class="card overview-card jump-area" data-tab="' + cat.tab + '"' + jumpAttrs(viewFilter === "all" ? "Family" : viewFilter, cat.name) + '><div class="section-title"><span class="icon">' + cat.icon + '</span> ' + cat.name + '</div><div>' + n + ' task' + (n === 1 ? "" : "s") + ' planned</div></div>';
    }).join("");
    document.querySelectorAll(".overview-card").forEach(card => {
      card.style.cursor = "pointer";
      card.onclick = () => switchToTab(card.dataset.tab);
    });
    return;
  }
  const cat = currentTab === "school" ? "School Prep" : currentTab.charAt(0).toUpperCase() + currentTab.slice(1);
  const d = viewDayTasks(date, cat);
  const order = { Josh: 0, Anne: 1, Ben: 2, Sarah: 3, Emma: 4 };
  const all = sortByDueTime(d.live.concat(d.preview)).sort((a, b) => ((a.dueTime || "99:99") === (b.dueTime || "99:99") ? (order[a.person] ?? 9) - (order[b.person] ?? 9) : 0));
  let empty = "Nothing planned in " + cat + " for this day.";
  if (!forecast) empty = "Preview data hasn't loaded yet. Tap Sync to try again.";
  else if (date > forecastEnd()) empty = "No forecast that far out yet.";
  content.innerHTML =
    '<div class="section-title" style="display:flex; justify-content:space-between; align-items:center;">' +
      '<span><span class="icon">' + getIcon(cat) + '</span> ' + cat + '</span>' +
      '<span style="display:flex; gap:0.4rem; align-items:center;"><button id="syncNow" class="sync-btn">Sync</button></span></div>' +
    previewNoteHtml() +
    '<div class="card">' + (all.length ? all.map(t => t.preview ? renderPreviewTask(t) : renderTask(t)).join("") : "<p class='muted-p'>" + empty + "</p>") + '</div>';
  document.getElementById("syncNow")?.addEventListener("click", async () => {
    const btn = document.getElementById("syncNow");
    btn.textContent = "Syncing...";
    await Promise.all([loadFromChoresJson(true), loadForecast()]);
    render();
  });
  document.querySelectorAll(".check").forEach(el => {
    if (el.style.pointerEvents === "none" || el.getAttribute("aria-disabled") === "true") return;
    el.onclick = (e) => { e.stopPropagation(); return toggleTaskDone(el.dataset.id); };
  });
  document.querySelectorAll("[data-edit-id]").forEach(el => {
      el.onclick = () => {
        const task = tasks.find(t => String(t.id) === String(el.dataset.editId));
        if (task && canModifyTask(task)) openAddModal(task);
      };
    });
}

function formatDayLabel(dateStr) {
  const today = todayStr();
  const tomorrow = tomorrowStr();
  if (dateStr === today) return "Today";
  if (dateStr === tomorrow) return "Tomorrow";
  const d = new Date(dateStr + "T12:00:00");
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function slugId(t) {
  const slug = s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return [t.dueDate || todayStr(), slug(t.person || t.assignee), slug(t.title)].join("-");
}

// v41: Hub-only routine tasks (source "hub", hubOnly) live in chores.json + MQTT but are NEVER sent to Alexa.
function isHubTask(t) { return Boolean(t && (t.source === "hub" || t.hubOnly)); }

// Merge incoming hub-only tasks with local copies. Local hub tasks missing from the payload are kept
// (a sync that doesn't know about them must not drop them); done state follows the newest updatedAt.
function mergeHubTasks(incoming) {
  const localHub = tasks.filter(isHubTask);
  const byId = new Map(localHub.map(t => [String(t.id), t]));
  const out = [];
  const seen = new Set();
  incoming.forEach(raw => {
    if (!raw || isTombstone(raw)) return; // v56
    const id = String(raw.id || slugId(raw));
    if (isDeletedId(id)) return; // v56: deleted by a parent
    const mine = byId.get(id);
    const t = { ...raw, id, person: raw.person || raw.assignee, source: "hub", hubOnly: true, done: Boolean(raw.done || raw.completed) };
    if (mine && mine.updatedAt && (!raw.updatedAt || mine.updatedAt > raw.updatedAt)) {
      t.done = Boolean(mine.done);
      t.updatedAt = mine.updatedAt;
    } else if (raw.updatedAt) {
      t.updatedAt = raw.updatedAt;
    }
    if (mine) { if (mine.earnsFreeze) t.earnsFreeze = true; if (mine.freezeAwarded) t.freezeAwarded = true; }
    t.completed = t.done;
    seen.add(id);
    out.push(t);
  });
  const keepFrom = daysAgoStr(2);
  localHub.forEach(t => { if (!seen.has(String(t.id)) && !isDeletedId(t.id) && getTaskDate(t) >= keepFrom) out.push(t); });
  return out;
}

// v55: manually added tasks (source "app": parent tasks for Josh/Anne, or kid tasks added with no Alexa route).
// They sync device-to-device over family/hub/tasks, but are NEVER queued to pending_alexa or sent to the Apps Script webhook.
function isAppTask(t) { return Boolean(t && !isHubTask(t) && t.source !== "alexa" && t.source !== "preview" && !t.preview); }
const APP_SYNC_FIELDS = ["done", "title", "category", "person", "dueTime", "days", "repeating", "earnsFreeze", "dueDate"];
// v59: createdBy (who added a manual task) is kept whichever copy wins; a known creator is never overwritten.
function keepCreatedBy(t, other) {
  if (t && !t.createdBy && other && other.createdBy) t.createdBy = other.createdBy;
  return t;
}

// Merge incoming manual tasks with local copies by id: newest updatedAt wins (a stamped copy beats an unstamped one;
// with no stamps on either side the local copy is kept). Local manual tasks missing from the payload are kept
// (payloads from chores.json or an older device don't know about them), so nothing is dropped.
function mergeAppTasks(incomingApp) {
  const localApp = tasks.filter(isAppTask);
  const byId = new Map(localApp.map(t => [String(t.id), t]));
  const out = [];
  const seen = new Set();
  incomingApp.forEach(raw => {
    if (!raw || isTombstone(raw)) return; // v56
    const id = String(raw.id != null && raw.id !== "" ? raw.id : slugId(raw));
    if (isDeletedId(id)) return; // v56: deleted by a parent; never resurrect
    if (seen.has(id)) return;
    seen.add(id);
    const mine = byId.get(id);
    const inc = { ...raw, id: raw.id != null && raw.id !== "" ? raw.id : id, person: raw.person || raw.assignee, source: "app", done: Boolean(raw.done || raw.completed) };
    delete inc.hubOnly;
    let t;
    if (mine && (!raw.updatedAt || (mine.updatedAt && mine.updatedAt >= raw.updatedAt))) {
      t = { ...mine };
    } else if (mine) {
      t = { ...mine };
      APP_SYNC_FIELDS.forEach(k => { if (k in inc) t[k] = inc[k]; });
      t.done = inc.done;
      if (inc.updatedAt) t.updatedAt = inc.updatedAt;
      if (mine.freezeAwarded || inc.freezeAwarded) t.freezeAwarded = true;
    } else {
      t = inc;
    }
    if (mine) keepCreatedBy(keepCreatedBy(t, mine), inc);
    if (mine && !t.tvAutoCreated && inc.tvAutoCreated) { t.tvAutoCreated = true; t.tvRewardId = inc.tvRewardId; }
    t.source = "app";
    t.completed = Boolean(t.done);
    out.push(t);
  });
  localApp.forEach(t => { if (!seen.has(String(t.id)) && !isDeletedId(t.id)) out.push(t); });
  return out;
}

// After a retained family/hub/tasks message: if this device has manual tasks the shared list doesn't have yet
// (e.g. added before v55, like a parent task saved only on one phone), or a newer copy of one, re-publish so the others get them.
function appTasksNeedPublish(incoming) {
  const inc = new Map((incoming || []).filter(t => isAppTask(t) && !isTombstone(t)).map(t => [String(t.id), t]));
  if (tombstonesNeedPublish(incoming)) return true; // v56: shared list is missing a deletion this device knows
  return tasks.filter(t => isAppTask(t) && !isDeletedId(t.id)).some(t => {
    const other = inc.get(String(t.id));
    if (!other) return true;
    return Boolean(t.updatedAt && (!other.updatedAt || t.updatedAt > other.updatedAt));
  });
}

// v56: true if this device knows a deletion the incoming family/hub/tasks payload does not carry yet.
function tombstonesNeedPublish(incoming) {
  const inc = new Set((incoming || []).filter(isTombstone).map(t => String(t.id)));
  return Object.keys(deletedTasks).some(id => !inc.has(id));
}

// Keep local (non-Alexa, non-hub) tasks, replace all Alexa tasks with the fresh list, merge hub-only and manual (app) tasks.
function mergeAlexaTasks(list) {
  if (!Array.isArray(list) || !list.length) return false;
  absorbTombstones(list); // v56: learn deletions from other devices
  list = list.filter(t => t && !isTombstone(t));
  if (!list.length) { dropDeletedTasks(); save(); return true; }
  const hubIncoming = list.filter(isHubTask);
  const appIncoming = list.filter(isAppTask);
  list = list.filter(t => !isHubTask(t) && !isAppTask(t));
  const alexa = list.map(t => ({
    ...t,
    person: t.person || t.assignee,
    source: "alexa",
    done: Boolean(t.done || t.completed),
    id: t.id || slugId(t)
  }));
  alexa.forEach(t => {
    const f = taskFlags[taskKey(t)];
    if (f && f.earnsFreeze) {
      t.earnsFreeze = true;
      if (f.freezeAwarded) t.freezeAwarded = true;
    }
  });
  tasks = [...mergeAppTasks(appIncoming), ...alexa, ...mergeHubTasks(hubIncoming)];
  dropDeletedTasks(); // v56
  applyTaskOverrides(); // v69
  stripKidTaskFreezes();
  clearEarlyCheckOffs();
  save();
  updateStreaks(); // tasks checked off on Alexa also update streaks/badges
  return true;
}

async function loadFromChoresJson(force = false) {
  // While MQTT is live it is the source of truth; don't let a stale chores.json overwrite recent edits.
  if (!force && mqttIsLive()) return false;
  try {
    const res = await fetch("./chores.json?" + Date.now());
    if (!res.ok) return false;
    const remote = await res.json();
    const list = Array.isArray(remote) ? remote : (remote.tasks || []);
    return mergeAlexaTasks(list);
  } catch (e) {
    console.log("No chores.json yet");
  }
  return false;
}

function setMqttStatus(state, text) {
  const el = document.getElementById("mqttStatus");
  if (!el) return;
  el.textContent = "● " + text;
  el.dataset.state = state;
  el.title = "Flespi live sync: " + text;
}

function connectMqtt() {
  if (mqttClient) {
    try { mqttClient.end(true); } catch (e) {}
    mqttClient = null;
  }
  if (!flespiToken) {
    setMqttStatus("off", "Live sync off");
    return;
  }
  if (typeof mqtt === "undefined") {
    setMqttStatus("error", "MQTT library not loaded");
    return;
  }
  setMqttStatus("connecting", "Connecting...");
  try {
    mqttClient = mqtt.connect(MQTT_URL, {
      username: flespiToken,
      password: "",
      protocolVersion: 4,
      reconnectPeriod: 5000,
      clean: true
    });
  } catch (e) {
    console.log("MQTT connect failed", e);
    setMqttStatus("error", "Connect failed");
    return;
  }
  const client = mqttClient;
  client.on("connect", () => {
    client.subscribe(MQTT_TOPIC, { qos: 1 }, err => {
      if (err) setMqttStatus("error", "Subscribe failed");
      else setMqttStatus("live", "Live");
    });
    // v38: shared profile looks + today's Clean Sweeps (retained, so late joiners get them right away)
    prefsSynced = false;
    sweepsSynced = false;
    client.subscribe(PREFS_TOPIC, { qos: 1 }, () => {});
    client.subscribe(SWEEPS_TOPIC, { qos: 1 }, () => {});
    familyBonusSynced = false;
    client.subscribe(FAMILY_BONUS_TOPIC, { qos: 1 }, () => {});
    streaksSynced = false;
    client.subscribe(STREAKS_TOPIC, { qos: 1 }, () => {});
    snoozesSynced = false;
    client.subscribe(SNOOZES_TOPIC, { qos: 1 }, () => {}); // v62: task snooze rules
    tvRewardsSynced = false;
    client.subscribe(TV_REWARDS_TOPIC, { qos: 1 }, () => {}); // v63: TV reward cash-ins
    tvDefsSynced = false;
    client.subscribe(TV_DEFS_TOPIC, { qos: 1 }, () => {}); // v63: TV reward definitions
    taskOverridesSynced = false;
    client.subscribe(TASK_OVERRIDES_TOPIC, { qos: 1 }, () => {}); // v69: Catalog series overrides
    // If the broker has nothing retained yet, share what this device already knows.
    setTimeout(() => {
      if (mqttClient !== client || !client.connected) return;
      if (!prefsSynced && hasCustomPrefs()) publishPrefs();
      if (!sweepsSynced && todaysSweeps().length) publishSweeps();
      if (!familyBonusSynced && familyBonus.sweepDates.length) publishFamilyBonus();
      // v45: nothing retained on family/hub/streaks yet -> seed it with this device's streaks
      // v47: only seed if the broker confirmed there is no retained message (checked with a non-retained probe).
      if (!streaksSynced) probeStreaksRetained(client);
      if (!snoozesSynced && snoozes.length) publishSnoozes(); // v62: broker has no snooze rules yet -> share ours
      if (!tvRewardsSynced && tvRewards.length) publishTvRewards(); // v63
      if (!tvDefsSynced && tvDefs.some(d => d.updatedAt || d.deleted)) publishTvDefs(); // v63
    }, 2500);
  });
  client.on("message", (topic, payload, packet) => {
    if (topic === PREFS_TOPIC) { handlePrefsPayload(payload.toString()); return; }
    if (topic === SWEEPS_TOPIC) { handleSweepsPayload(payload.toString()); return; }
    if (topic === FAMILY_BONUS_TOPIC) { if (handleFamilyBonusPayload(payload.toString()) && currentUser) render(); return; }
    if (topic === STREAKS_TOPIC) { handleStreaksPayload(payload.toString(), packet); return; }
    if (topic === SNOOZES_TOPIC) { handleSnoozesPayload(payload.toString()); return; } // v62
    if (topic === TV_REWARDS_TOPIC) { handleTvRewardsPayload(payload.toString()); return; } // v63
    if (topic === TV_DEFS_TOPIC) { handleTvDefsPayload(payload.toString()); return; } // v63
    if (topic === TASK_OVERRIDES_TOPIC) { handleTaskOverridesPayload(payload.toString()); return; } // v69
    if (topic !== MQTT_TOPIC) return;
    lastMqttMessageAt = Date.now();
    try {
      const data = JSON.parse(payload.toString());
      const list = Array.isArray(data) ? data : (data && data.tasks) || [];
      if (Array.isArray(list) && !list.length) { tvTasksReceived = true; scheduleTvAutoTasks(); }
      if (mergeAlexaTasks(list)) {
        render();
        checkSweepReplay();
        tvTasksReceived = true;
        if (appTasksNeedPublish(list)) publishTasksToMqtt(); // v55: share manual tasks this device has that the shared list lacks
        scheduleTvAutoTasks();
      }
    } catch (e) {
      console.log("Bad MQTT payload", e);
    }
  });
  client.on("reconnect", () => setMqttStatus("connecting", "Reconnecting..."));
  client.on("offline", () => setMqttStatus("connecting", "Offline"));
  client.on("close", () => { if (mqttClient === client) setMqttStatus("connecting", "Reconnecting..."); });
  client.on("error", err => {
    console.log("MQTT error", err && err.message);
    setMqttStatus("error", "Error - check token");
  });
}

function mqttIsLive() {
  return Boolean(mqttClient && mqttClient.connected);
}

// Publish the current Alexa-synced + hub-only + manual (source "app", v55) task list (retained) so every device and the Alexa sync see it instantly.
function publishTasksToMqtt() {
  stripKidTaskFreezes();
  if (!mqttIsLive()) return false;
  try {
    // v56: deletion tombstones ride along so every device (and hub_merge.py) keeps deleted tasks gone.
    mqttClient.publish(MQTT_TOPIC, JSON.stringify(tasks.filter(t => (t.source === "alexa" || isHubTask(t) || isAppTask(t)) && !isTombstone(t) && !isDeletedId(t.id)).concat(tombstoneEntries())), { qos: 1, retain: true });
    return true;
  } catch (e) {
    console.log("MQTT publish tasks failed", e);
    return false;
  }
}

// Queue a retained "pending" action that the Alexa-side sync reads, applies to Alexa, then clears.
function publishPendingAlexaAction(action, task, completed) {
  if (!mqttIsLive() || !task || !KID_NAMES.includes(task.person)) return false;
  try {
    const payload = {
      action,
      assignee: task.person,
      title: task.title,
      dueDate: getTaskDate(task),
      dueTime: task.dueTime || "15:30",
      category: task.category || "Chores",
      completed: Boolean(completed),
      updatedAt: new Date().toISOString()
    };
    mqttClient.publish(MQTT_PENDING_PREFIX + encodeURIComponent(String(task.id)), JSON.stringify(payload), { qos: 1, retain: true });
    return true;
  } catch (e) {
    console.log("MQTT publish pending failed", e);
    return false;
  }
}

// ===== v49: Google Apps Script webhook (app→Alexa) =====
async function syncChoreToAlexa(action, title, assignee = "") {
  if (!gasWebhookUrl || !gasWebhookSecret) return;
  try {
    const res = await fetch(gasWebhookUrl, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        secret: gasWebhookSecret,
        action,   // "added" | "completed" | "deleted"
        title,    // e.g., "Empty dishwasher"
        assignee  // optional
      })
    });
    const data = await res.json();
    console.log("Alexa sync result:", data);
  } catch (err) {
    console.error("Alexa sync failed:", err);
  }
}

// DEPRECATED: browser→api2.cursor.sh webhook, main check-off path through v36; kept from v37 to v44 only as a silent fallback when MQTT was offline; replaced by Flespi MQTT sync (v37). Commented out in v45 for reference.
// async function notifyAlexa(task, completed) {
//   if (mqttIsLive()) return; // MQTT handles it; webhook is only a silent fallback
//   if (!webhookUrl || !webhookKey || task.source !== "alexa") return;
//   try {
//     await fetch(webhookUrl, {
//       method: "POST",
//       headers: {
//         "Content-Type": "application/json",
//         "Authorization": `Bearer ${webhookKey}`
//       },
//       body: JSON.stringify({
//         action: completed ? "complete" : "uncomplete",
//         assignee: task.person,
//         title: task.title,
//         dueDate: getTaskDate(task),
//         completed: completed
//       })
//     });
//   } catch (e) {
//     console.log("Webhook failed", e);
//   }
// }
//
// async function notifyAlexaNewTask(task) {
//   if (mqttIsLive()) return;
//   if (!webhookUrl || !webhookKey || !KID_NAMES.includes(task.person)) return;
//   try {
//     await fetch(webhookUrl, {
//       method: "POST",
//       headers: {
//         "Content-Type": "application/json",
//         "Authorization": `Bearer ${webhookKey}`
//       },
//       body: JSON.stringify({
//         action: "add",
//         assignee: task.person,
//         title: task.title,
//         category: task.category,
//         dueDate: getTaskDate(task),
//         dueTime: task.dueTime || "15:30",
//         completed: false
//       })
//     });
//   } catch (e) {
//     console.log("Webhook (add) failed", e);
//   }
// }

function taskKey(t) {
  return [getTaskDate(t), String(t.person || t.assignee || "").toLowerCase(), String(t.title || "").trim().toLowerCase()].join("|");
}

function rememberFlags(t) {
  stripKidTaskFreeze(t);
  if (t.earnsFreeze) taskFlags[taskKey(t)] = { earnsFreeze: true, freezeAwarded: Boolean(t.freezeAwarded) };
}

function showToast(message, kind) {
  let host = document.getElementById("toastHost");
  if (!host) {
    host = document.createElement("div");
    host.id = "toastHost";
    document.body.appendChild(host);
  }
  const el = document.createElement("div");
  el.className = "toast toast-" + (kind || "info");
  el.textContent = message;
  host.appendChild(el);
  while (host.children.length > 4) host.removeChild(host.firstChild);
  setTimeout(() => {
    el.classList.add("toast-out");
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 400);
  }, 4500);
}

// ===== v63: TV Rewards (parents configure rewards; kids unlock + cash in TV minutes) =====
// A reward definition (one per kid): { id, name, person, when, titles, morningRound, minutes, updatedAt, createdBy, deleted? }
//   when: { type: "date", date } | { type: "weekly", days: [0..6] }   (days use JS getDay: 0 = Sun ... 6 = Sat)
//   titles: task titles that make up the group; morningRound: true = also "all of that kid's Morning: kitchen tasks that day".
//   prepTasks: true = also all of that kid's "Prep … for vacuuming" tasks that day (v64).
//   morningPrepTasks: true = also that kid's kitchen, dining room and sun room prep tasks (v65).
//   minutes: TV minutes, a multiple of 15 (15, 30, 45, 60, ...).
// Definitions sync retained on family/hub/tv_reward_defs; cash-ins ({ id: <defId>|<date>, defId, date, person, minutes,
// cashedAt, cashedBy, updatedAt, deleted? }) sync retained on family/hub/tv_rewards. Per id the newest updatedAt wins;
// deletes/undos are deleted: true tombstones. Both are kept in localStorage like snoozes.
const TV_DEFS_KEY = "family_hub_tv_reward_defs_v1";
const TV_DEFS_TOPIC = "family/hub/tv_reward_defs";
const TV_REWARDS_KEY = "family_hub_tv_rewards_v1";
const TV_REWARDS_TOPIC = "family/hub/tv_rewards";
const TV_SEEN_KEY = "family_hub_tv_unlock_seen_v1";
const TV_KIDS = ["Ben", "Sarah", "Emma"];
const TV_DEFAULT_START = "2027-01-02";
const TV_MORNING_PREFIX = "morning:";
const TV_CONFIRM_MS = 6000;
let tvDefsSynced = false;
let tvRewardsSynced = false;
let tvCashPending = null; // { key, action, at } waiting for the confirmation tap
let tvEditingDefId = null;
let tvDeletePending = null;

function tvNormTitle(t) {
  return String(t === null || t === undefined ? "" : t).replace(/[\u2018\u2019\u02bc]/g, "'").trim().toLowerCase().replace(/\s+/g, " ");
}
function tvDayOfWeek(d) { return new Date(d + "T12:00:00").getDay(); }
function tvIsSaturday(d) { return isDateStr(d) && tvDayOfWeek(d) === 6; }
function tvStampFrom(list) {
  let newest = "";
  list.forEach(r => { if ((r.updatedAt || "") > newest) newest = r.updatedAt; });
  let now = new Date().toISOString();
  if (newest && now <= newest) now = new Date(Date.parse(newest) + 1).toISOString();
  return now;
}
function tvNewer(a, b) {
  const x = a.updatedAt || "", y = b.updatedAt || "";
  if (x !== y) return x > y;
  return Boolean(a.deleted) && !b.deleted;
}
function tvStampOf(v) { return typeof v === "string" ? v : (Number(v) > 0 ? new Date(Number(v)).toISOString() : ""); }

// ----- definitions -----
const TV_V64_MIGRATION_AT = "2027-01-02T00:50:00.000Z";
const TV_V65_MIGRATION_AT = "2027-01-02T01:03:00.000Z";
function tvDefaultDefs() {
  return TV_KIDS.map(k => ({
    id: "tvdef-default-weekend-" + k.toLowerCase(), name: "Weekend routine: 1 hour of screens", person: k,
    when: { type: "weekly", days: [6] },
    titles: ["Devotions (5 min)", "Prayer time (5 min)"],
    morningRound: true, morningPrepTasks: true,
    minutes: 60, startDate: TV_DEFAULT_START, updatedAt: TV_V65_MIGRATION_AT, createdBy: "default"
  }));
}
// v65: update only the three seeded weekend rewards. Custom rewards and deleted defaults stay as they are.
function tvMigrateWeekendDef(d) {
  if (!d || d.deleted) return d;
  if (!TV_KIDS.some(k => d.id === "tvdef-default-weekend-" + k.toLowerCase())) return d;
  const at = d.updatedAt || "";
  if (at > TV_V65_MIGRATION_AT) return d;
  if (at === TV_V65_MIGRATION_AT && d.morningPrepTasks) return d;
  if (d.createdBy === "default") return tvDefaultDefs().find(x => x.id === d.id);
  if (at === TV_V65_MIGRATION_AT) return d;
  const titles = d.titles.filter(t => {
    const n = tvNormTitle(t);
    return n !== "get room ready for roomba" && !tvIsPrepTitleLike(n);
  });
  const out = Object.assign({}, d, { titles, morningPrepTasks: true, updatedAt: TV_V65_MIGRATION_AT });
  delete out.prepTasks;
  return out;
}
function tvIsPrepTitleLike(n) { return /^prep .+ for vacuuming$/.test(n); }
// v64: retire only the six original seeded rewards; parent-created rewards keep their own ids.
function tvOldDefaultIds() {
  const out = [];
  TV_KIDS.forEach(k => ["devotions", "morning"].forEach(kind => out.push("tvdef-default-" + kind + "-" + k.toLowerCase())));
  return out;
}
function tvRetiredDefaults() {
  const out = [];
  TV_KIDS.forEach(k => ["devotions", "morning"].forEach(kind => out.push({
    id: "tvdef-default-" + kind + "-" + k.toLowerCase(), person: k,
    updatedAt: TV_V64_MIGRATION_AT, createdBy: "default", deleted: true
  })));
  return out;
}
function normTvWhen(w) {
  if (!w || typeof w !== "object") return null;
  if (w.type === "date") return tvValidDate(w.date) ? { type: "date", date: w.date } : null;
  if (w.type === "weekly") {
    const days = Array.from(new Set((Array.isArray(w.days) ? w.days : []).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))).sort();
    return days.length ? { type: "weekly", days } : null;
  }
  return null;
}
function tvValidMinutes(m) {
  const n = Number(m);
  return Number.isInteger(n) && n >= 15 && n % 15 === 0 && n <= 24 * 60;
}
function normTvDef(r) {
  if (!r || typeof r !== "object" || r.id == null || r.id === "") return null;
  const person = String(r.person || "").trim();
  if (!TV_KIDS.includes(person)) return null;
  const base = { id: String(r.id), person, updatedAt: tvStampOf(r.updatedAt), createdBy: r.createdBy ? String(r.createdBy) : "" };
  if (r.deleted === true) return Object.assign(base, { deleted: true });
  const name = String(r.name || "").trim();
  const when = normTvWhen(r.when);
  const titles = [];
  (Array.isArray(r.titles) ? r.titles : []).forEach(t => {
    const s = String(t === null || t === undefined ? "" : t).trim();
    if (s && !titles.some(x => tvNormTitle(x) === tvNormTitle(s))) titles.push(s);
  });
  const morningRound = r.morningRound === true;
  const prepTasks = r.prepTasks === true;
  const morningPrepTasks = r.morningPrepTasks === true;
  if (!name || !when || (!titles.length && !morningRound && !prepTasks && !morningPrepTasks) || !tvValidMinutes(r.minutes)) return null;
  const out = Object.assign(base, { name, when, titles, morningRound, minutes: Number(r.minutes) });
  if (prepTasks) out.prepTasks = true;
  if (morningPrepTasks) out.morningPrepTasks = true;
  if (isDateStr(r.startDate)) out.startDate = r.startDate;
  if (when.type === "weekly" && isDateStr(r.endDate)) out.endDate = r.endDate;
  return out;
}
function normTvDefList(raw) {
  const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.defs) ? raw.defs : []);
  const byId = {};
  list.forEach(r => {
    const n = normTvDef(r);
    if (!n) return;
    const prev = byId[n.id];
    if (!prev || tvNewer(n, prev)) byId[n.id] = n;
  });
  return Object.keys(byId).sort().map(id => byId[id]);
}
// Stored definitions + built-in Saturday defaults for any default id nobody has saved yet.
function tvWithDefaults(list) {
  const retired = new Set(tvOldDefaultIds());
  const out = list.filter(d => !retired.has(d.id)).map(tvMigrateWeekendDef);
  tvRetiredDefaults().forEach(tomb => {
    const prev = list.find(d => d.id === tomb.id);
    out.push(prev && prev.deleted && (prev.updatedAt || "") >= tomb.updatedAt ? prev : tomb);
  });
  const ids = new Set(out.map(d => d.id));
  return normTvDefList(out.concat(tvDefaultDefs().filter(d => !ids.has(d.id))));
}
let tvDefs = (() => { let v = []; try { v = normTvDefList(JSON.parse(localStorage.getItem(TV_DEFS_KEY))); } catch (e) { v = []; } return tvWithDefaults(v); })();
function saveTvDefs() { try { localStorage.setItem(TV_DEFS_KEY, JSON.stringify(tvDefs)); } catch (e) {} }
function activeTvDefs() { return tvDefs.filter(d => !d.deleted); }
function tvDefAppliesOn(def, date) {
  if (!def || def.deleted || !isDateStr(date)) return false;
  if (def.startDate && date < def.startDate) return false;
  if (def.when.type === "weekly" && def.endDate && date > def.endDate) return false;
  if (def.when.type === "date") return def.when.date === date;
  return def.when.days.includes(tvDayOfWeek(date));
}
function publishTvDefs() {
  if (!(mqttClient && mqttClient.connected)) return false;
  try {
    mqttClient.publish(TV_DEFS_TOPIC, JSON.stringify({ v: 1, updatedAt: new Date().toISOString(), defs: normTvDefList(tvDefs) }), { qos: 1, retain: true });
    return true;
  } catch (e) { console.log("MQTT publish tv reward defs failed", e); return false; }
}
// Merge another device's list: per id newest updatedAt wins. Only ids stored on the broker count as "seen",
// so a device holding just the built-in defaults re-publishes them when the broker has nothing.
function tvMergeList(localList, inc, normalize) {
  const res = { changed: false, outdated: false };
  const local = {};
  localList.forEach(r => { local[r.id] = r; });
  const seen = {};
  inc.forEach(r => {
    seen[r.id] = true;
    const mine = local[r.id];
    if (!mine) { local[r.id] = r; res.changed = true; }
    else if (tvNewer(r, mine)) { local[r.id] = r; res.changed = true; }
    else if (tvNewer(mine, r)) { res.outdated = true; }
  });
  localList.forEach(r => { if (!seen[r.id]) res.outdated = true; });
  res.list = Object.keys(local).sort().map(id => local[id]);
  return res;
}
function mergeTvDefs(incoming) {
  const original = normTvDefList(incoming);
  const received = original.map(tvMigrateWeekendDef);
  const oldWeekend = original.some((d, i) => JSON.stringify(d) !== JSON.stringify(received[i]));
  const retired = new Set(tvOldDefaultIds());
  const oldActive = received.some(d => retired.has(d.id) && !d.deleted) || oldWeekend;
  const res = tvMergeList(tvWithDefaults(tvDefs), received.map(d => {
    if (!retired.has(d.id) || d.deleted) return d;
    return tvRetiredDefaults().find(t => t.id === d.id);
  }), normTvDef);
  const migrated = tvWithDefaults(res.list);
  if (JSON.stringify(migrated) !== JSON.stringify(tvDefs)) res.changed = true;
  if (oldActive) res.outdated = true;
  res.list = migrated;
  if (res.changed) { tvDefs = migrated; saveTvDefs(); }
  return res;
}
function handleTvDefsPayload(text) {
  tvDefsSynced = true;
  let data;
  try { data = JSON.parse(text); } catch (e) { return false; }
  const res = mergeTvDefs(data);
  if (res.changed) { if (currentUser) render(); renderTvRewardsSettings(); }
  if (res.outdated) publishTvDefs();
  scheduleTvAutoTasks();
  return res.changed;
}
function tvDateLabel(d) {
  return parseYmd(d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}
function tvWhenLabel(def) {
  if (def.when.type === "date") return "One-time: " + tvDateLabel(def.when.date);
  let label = tvWeeklyLabel(def);
  if (def.startDate) label += ", starting " + tvDateLabel(def.startDate);
  if (def.endDate) label += ", through " + tvDateLabel(def.endDate);
  return label;
}
function tvWeeklyLabel(def) {
  const days = def.when.days;
  if (days.length === 7) return "Every day";
  if (days.length === 1 && days[0] === 6) return "Every Saturday";
  if (days.length === 5 && [1, 2, 3, 4, 5].every(d => days.includes(d))) return "Weekdays";
  return "Every " + days.map(d => dayNames[d]).join(", ");
}

// Parent actions (parents only). kids may be several kids: one reward per kid is created.
function saveTvRewardDef(input) {
  if (!isParent() || !input) return null;
  const kids = (Array.isArray(input.kids) ? input.kids : [input.person]).filter(k => TV_KIDS.includes(k));
  if (!kids.length) return null;
  if (!tvValidMinutes(input.minutes)) return null;
  const stamp = tvStampFrom(tvDefs);
  const saved = [];
  const editId = input.id ? String(input.id) : null;
  const editDef = editId ? tvDefs.find(d => d.id === editId) : null;
  if (input.when && input.when.type === "weekly" && input.startDate && input.endDate && input.endDate < input.startDate) return null;
  kids.forEach((kid, i) => {
    let id;
    if (editDef && i === 0) id = editDef.id;
    else if (editDef && editDef.person === kid) id = editDef.id;
    else id = "tvdef-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8) + "-" + kid.toLowerCase();
    const def = normTvDef({
      id, name: input.name, person: kid, when: input.when, titles: input.titles, morningRound: Boolean(input.morningRound),
      prepTasks: input.prepTasks !== undefined ? Boolean(input.prepTasks) : Boolean(editDef && editDef.prepTasks),
      morningPrepTasks: input.morningPrepTasks !== undefined ? Boolean(input.morningPrepTasks) : Boolean(editDef && editDef.morningPrepTasks),
      minutes: Number(input.minutes), updatedAt: stamp, createdBy: currentUser,
      startDate: input.when && input.when.type === "date" && input.startDate !== undefined ? undefined
        : input.startDate !== undefined ? (input.startDate || undefined)
        : (editDef && editDef.id === id ? (input.when && input.when.type === "date" ? undefined : editDef.startDate) : undefined),
      endDate: input.when && input.when.type === "weekly"
        ? (input.endDate !== undefined ? (input.endDate || undefined) : (editDef && editDef.id === id ? editDef.endDate : undefined))
        : undefined
    });
    if (!def) return;
    tvDefs = tvDefs.filter(d => d.id !== id).concat([def]);
    saved.push(def);
  });
  if (!saved.length) return null;
  // Editing a reward that belonged to a kid no longer selected: delete that kid's copy.
  if (editDef && !kids.includes(editDef.person)) {
    tvDefs = tvDefs.filter(d => d.id !== editDef.id).concat([Object.assign({}, editDef, { deleted: true, updatedAt: stamp })]);
  }
  tvDefs = normTvDefList(tvDefs);
  saveTvDefs();
  publishTvDefs();
  if (editDef) tvCleanupRewardTasks();
  tvEnsureRewardTasks(saved, true);
  return saved;
}
function deleteTvRewardDef(id) {
  if (!isParent()) return false;
  const d = tvDefs.find(x => x.id === String(id));
  if (!d || d.deleted) return false;
  tvDefs = normTvDefList(tvDefs.filter(x => x.id !== d.id).concat([Object.assign({}, d, { deleted: true, updatedAt: tvStampFrom(tvDefs) })]));
  saveTvDefs();
  publishTvDefs();
  tvCleanupRewardTasks();
  return true;
}

// ----- cash-ins -----
function tvCashId(defId, date) { return defId + "|" + date; }
function normTvReward(r) {
  if (!r || typeof r !== "object") return null;
  let defId = r.defId, date = r.date;
  if ((!defId || !date) && typeof r.id === "string" && r.id.includes("|")) {
    const i = r.id.lastIndexOf("|");
    defId = defId || r.id.slice(0, i); date = date || r.id.slice(i + 1);
  }
  if (!defId || !isDateStr(date)) return null;
  const out = {
    id: tvCashId(String(defId), date), defId: String(defId), date,
    person: r.person ? String(r.person) : "",
    minutes: Number(r.minutes) > 0 ? Number(r.minutes) : 0,
    cashedAt: typeof r.cashedAt === "string" ? r.cashedAt : "",
    cashedBy: r.cashedBy ? String(r.cashedBy) : "",
    updatedAt: tvStampOf(r.updatedAt)
  };
  if (r.deleted === true) out.deleted = true;
  return out;
}
function normTvRewardList(raw) {
  const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.rewards) ? raw.rewards : []);
  const byId = {};
  list.forEach(r => {
    const n = normTvReward(r);
    if (!n) return;
    const prev = byId[n.id];
    if (!prev || tvNewer(n, prev)) byId[n.id] = n;
  });
  return Object.keys(byId).sort().map(id => byId[id]);
}
let tvRewards = (() => { try { return normTvRewardList(JSON.parse(localStorage.getItem(TV_REWARDS_KEY))); } catch (e) { return []; } })();
function saveTvRewards() { try { localStorage.setItem(TV_REWARDS_KEY, JSON.stringify(tvRewards)); } catch (e) {} }
function tvCashInRecord(defId, date) {
  const id = tvCashId(defId, date);
  const r = tvRewards.find(x => x.id === id);
  return r && !r.deleted ? r : null;
}
function publishTvRewards() {
  if (!(mqttClient && mqttClient.connected)) return false;
  try {
    mqttClient.publish(TV_REWARDS_TOPIC, JSON.stringify({ v: 1, updatedAt: new Date().toISOString(), rewards: normTvRewardList(tvRewards) }), { qos: 1, retain: true });
    return true;
  } catch (e) { console.log("MQTT publish tv rewards failed", e); return false; }
}
function mergeTvRewards(incoming) {
  const res = tvMergeList(tvRewards, normTvRewardList(incoming));
  if (res.changed) { tvRewards = res.list; saveTvRewards(); }
  return res;
}
function handleTvRewardsPayload(text) {
  tvRewardsSynced = true;
  let data;
  try { data = JSON.parse(text); } catch (e) { return false; }
  const res = mergeTvRewards(data);
  if (res.changed && currentUser) render();
  if (res.outdated) publishTvRewards();
  return res.changed;
}

// ----- unlock logic -----
function tvIsMorningTitle(title) { return tvNormTitle(title).indexOf(TV_MORNING_PREFIX) === 0; }
function tvIsPrepTitle(title) { return /^prep .+ for vacuuming$/.test(tvNormTitle(title)); }
function tvMorningPrepName(title) {
  const n = tvNormTitle(title);
  if (n === "prep dining room and entry for vacuuming") return "prep dining room for vacuuming";
  return ["prep kitchen for vacuuming", "prep sun room for vacuuming", "prep dining room for vacuuming"].includes(n) ? n : "";
}
function tvIsMorningPrepTitle(title) { return Boolean(tvMorningPrepName(title)); }
// Some kids have only after-TV prep. Use the assigned rotation so missing data cannot unlock early,
// without requiring a morning prep task from a kid who has none that day.
function tvExpectedMorningPrep(person, date) {
  if (!tvIsSaturday(date) || date < TV_DEFAULT_START) return [];
  const canonical = {
    "prep kitchen for vacuuming": "Prep kitchen for vacuuming",
    "prep sun room for vacuuming": "Prep sun room for vacuuming",
    "prep dining room for vacuuming": "Prep dining room for vacuuming"
  };
  const rows = typeof forecast !== "undefined" && forecast && forecast.days && forecast.days[date];
  if (Array.isArray(rows) && rows.some(r => tvIsMorningPrepTitle(r[1]))) {
    return Array.from(new Set(rows.filter(r => r[0] === person && tvIsMorningPrepTitle(r[1]))
      .map(r => canonical[tvMorningPrepName(r[1])])));
  }
  const weeks = Math.floor((Date.parse(date + "T00:00:00Z") - Date.parse(TV_DEFAULT_START + "T00:00:00Z")) / (7 * 86400000));
  const shift = ((weeks % 3) + 3) % 3;
  const assigned = {
    Ben: [],
    Sarah: ["Prep sun room for vacuuming"],
    Emma: ["Prep kitchen for vacuuming", "Prep dining room for vacuuming"]
  };
  const out = [];
  TV_KIDS.forEach((k, i) => {
    if (TV_KIDS[(i + shift) % 3] === person) out.push.apply(out, assigned[k]);
  });
  return out;
}
// Tasks of this kid on this date that belong to the reward's group.
function tvTitleDeleted(person, title, date) {
  const want = tvNormTitle(title);
  return Object.keys(deletedTasks).some(id => {
    const t = deletedTasks[id];
    return t && tvNormTitle(t.title) === want && (t.person || t.assignee) === person && String(t.dueDate || "").slice(0, 10) === date;
  });
}
function tvGroupTasks(def, date) {
  const wants = def.titles.map(tvNormTitle);
  return tasks.filter(t => (t.person || t.assignee) === def.person && getTaskDate(t) === date && !t.earnsFreeze && !isTombstone(t) && !isDeletedId(t.id)
    && (wants.includes(tvNormTitle(t.title)) || (def.morningRound && tvIsMorningTitle(t.title)) || (def.prepTasks && tvIsPrepTitle(t.title)) || (def.morningPrepTasks && tvIsMorningPrepTitle(t.title))));
}
// { show, unlocked, left, total, hint }
function tvRewardEval(def, date) {
  const group = tvGroupTasks(def, date);
  const active = group.filter(t => !isTaskSnoozed(t, date));
  // A listed title with no task at all that day (not deleted) counts as not done yet, so a partly loaded
  // list can't unlock a reward early. Deleted titles are simply gone and don't count.
  const present = new Set(group.map(t => tvNormTitle(t.title)));
  const missing = def.titles.filter(ti => !present.has(tvNormTitle(ti)) && !tvTitleDeleted(def.person, ti, date));
  if (def.morningPrepTasks) {
    if (def.id.indexOf("tvdef-default-weekend-") === 0 || (tvIsSaturday(date) && !group.some(t => tvIsMorningPrepTitle(t.title)))) {
      tvExpectedMorningPrep(def.person, date).forEach(title => {
        const want = tvMorningPrepName(title);
        if (group.some(t => tvMorningPrepName(t.title) === want)) return;
        // A task moved to another kid or deleted by a parent is no longer this kid's requirement.
        const moved = tasks.some(t => getTaskDate(t) === date && !t.preview && !isTombstone(t) && !isDeletedId(t.id)
          && TV_KIDS.includes(t.person || t.assignee) && (t.person || t.assignee) !== def.person
          && tvMorningPrepName(t.title) === want);
        const removed = Object.keys(deletedTasks).some(id => {
          const t = deletedTasks[id];
          return t && TV_KIDS.includes(t.person || t.assignee) && String(t.dueDate || "").slice(0, 10) === date
            && tvMorningPrepName(t.title) === want;
        });
        if (!moved && !removed && !missing.some(t => tvNormTitle(t) === want)) missing.push(title);
      });
    }
    if (!def.prepTasks && def.morningRound && !group.some(t => tvIsMorningTitle(t.title))) {
      const removedMorning = Object.keys(deletedTasks).some(id => {
        const t = deletedTasks[id];
        return t && (t.person || t.assignee) === def.person && String(t.dueDate || "").slice(0, 10) === date && tvIsMorningTitle(t.title);
      });
      if (!removedMorning) missing.push("Morning kitchen chores");
    }
  }
  if (def.prepTasks) {
    const wasDeleted = match => Object.keys(deletedTasks).some(id => {
      const t = deletedTasks[id];
      return t && (t.person || t.assignee) === def.person && String(t.dueDate || "").slice(0, 10) === date && match(t.title);
    });
    if (!group.some(t => tvIsPrepTitle(t.title)) && !wasDeleted(tvIsPrepTitle)) missing.push("Prep … for vacuuming");
    if (def.morningRound && !group.some(t => tvIsMorningTitle(t.title)) && !wasDeleted(tvIsMorningTitle)) missing.push("Morning kitchen chores");
  }
  if (!active.length && !missing.length) return { show: false, unlocked: false, left: 0, total: 0, hint: "" };
  const leftTasks = active.filter(t => !(t.done || t.completed));
  const left = leftTasks.length + missing.length;
  const total = active.length + missing.length;
  let hint = "";
  if (left) {
    const names = leftTasks.map(t => String(t.title).replace(/^Morning:\s*/i, "")).concat(missing);
    hint = left === total && total > 1 ? "Finish: " + names.join(", ") : left + " left: " + names.join(", ");
  }
  return { show: true, unlocked: left === 0, left, total, hint };
}
// "locked" | "unlocked" | "cashed" | null (not shown)
function tvRewardState(def, date) {
  if (tvCashInRecord(def.id, date)) return "cashed";
  const ev = tvRewardEval(def, date);
  if (!ev.show) return null;
  return ev.unlocked ? "unlocked" : "locked";
}
function tvRewardsFor(person, date) {
  return activeTvDefs().filter(d => d.person === person && tvDefAppliesOn(d, date))
    .map(d => ({ def: d, state: tvRewardState(d, date) })).filter(x => x.state);
}
function tvMinutesSummary(person, date) {
  let earned = 0, used = 0;
  activeTvDefs().filter(d => d.person === person).forEach(d => {
    const rec = tvCashInRecord(d.id, date);
    if (rec) { const m = rec.minutes || d.minutes; earned += m; used += m; return; }
    if (tvDefAppliesOn(d, date) && tvRewardState(d, date) === "unlocked") earned += d.minutes;
  });
  // cash-ins whose definition was deleted later still count as used
  tvRewards.filter(r => !r.deleted && r.date === date && r.person === person && !activeTvDefs().some(d => d.id === r.defId)).forEach(r => { earned += r.minutes; used += r.minutes; });
  return { earned, used, available: earned - used };
}
function canCashInTv(person) { return Boolean(currentUser) && (isParent() || currentUser === person); }
function canUndoTvCashIn() { return isParent(); }

function cashInTvReward(defId, date) {
  const def = tvDefs.find(d => d.id === String(defId));
  if (!def || def.deleted) return false;
  if (!canCashInTv(def.person)) return false;
  if (date !== todayStr()) return false;
  if (tvRewardState(def, date) !== "unlocked") return false;
  const rec = { id: tvCashId(def.id, date), defId: def.id, date, person: def.person, minutes: def.minutes, cashedAt: new Date().toISOString(), cashedBy: currentUser, updatedAt: tvStampFrom(tvRewards) };
  tvRewards = normTvRewardList(tvRewards.filter(r => r.id !== rec.id).concat([rec]));
  saveTvRewards();
  publishTvRewards();
  tvCashPending = null;
  showToast("📺 " + def.name + " cashed in: " + def.minutes + " min of TV for " + def.person, "info");
  render();
  return true;
}
function undoTvCashIn(defId, date) {
  if (!canUndoTvCashIn()) return false;
  const prev = tvCashInRecord(String(defId), date);
  if (!prev) return false;
  tvRewards = normTvRewardList(tvRewards.filter(r => r.id !== prev.id).concat([Object.assign({}, prev, { deleted: true, updatedAt: tvStampFrom(tvRewards) })]));
  saveTvRewards();
  publishTvRewards();
  tvCashPending = null;
  showToast("TV reward cash-in undone", "info");
  render();
  return true;
}
// Two-tap confirmation: first tap arms, second tap (within TV_CONFIRM_MS) confirms.
function tvConfirmTap(defId, date, action) {
  const key = tvCashId(defId, date) + "|" + action;
  const now = Date.now();
  if (tvCashPending && tvCashPending.key === key && now - tvCashPending.at < TV_CONFIRM_MS) {
    tvCashPending = null;
    return action === "undo" ? undoTvCashIn(defId, date) : cashInTvReward(defId, date);
  }
  const def = tvDefs.find(d => d.id === String(defId));
  if (!def) return false;
  if (action === "cash" && (!canCashInTv(def.person) || tvRewardState(def, date) !== "unlocked")) return false;
  if (action === "undo" && !canUndoTvCashIn()) return false;
  tvCashPending = { key, at: now };
  render();
  setTimeout(() => { if (tvCashPending && tvCashPending.key === key && Date.now() - tvCashPending.at >= TV_CONFIRM_MS) { tvCashPending = null; if (currentUser) render(); } }, TV_CONFIRM_MS + 50);
  return false;
}
function tvPendingIs(defId, date, action) {
  return Boolean(tvCashPending && tvCashPending.key === tvCashId(defId, date) + "|" + action && Date.now() - tvCashPending.at < TV_CONFIRM_MS);
}
function tvCashedLabel(rec) {
  let time = "";
  try { time = new Date(rec.cashedAt || rec.updatedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "Pacific/Honolulu" }); } catch (e) { time = ""; }
  return "Cashed in " + (rec.minutes ? rec.minutes + " min" : "") + (time ? " · " + time : "");
}

// First-time unlock celebration per device.
let tvSeenUnlocks = (() => { try { const v = JSON.parse(localStorage.getItem(TV_SEEN_KEY)); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } })();
function tvCelebrateUnlocks(items) {
  const fresh = items.filter(x => !tvSeenUnlocks[x.id]);
  if (!fresh.length) return [];
  fresh.forEach(x => { tvSeenUnlocks[x.id] = new Date().toISOString(); });
  const cutoff = addDaysStr(todayStr(), -30);
  Object.keys(tvSeenUnlocks).forEach(k => { const d = k.slice(k.lastIndexOf("|") + 1); if (d < cutoff) delete tvSeenUnlocks[k]; });
  try { localStorage.setItem(TV_SEEN_KEY, JSON.stringify(tvSeenUnlocks)); } catch (e) {}
  const mine = fresh.filter(x => isParent() || x.person === currentUser);
  if (mine.length && typeof showToast === "function") {
    showToast("🎉 " + mine.map(x => (isParent() ? x.person + ": " : "") + x.name + " unlocked!").join(" · "), "info");
  }
  return fresh.map(x => x.id);
}

// ----- panel -----
function tvPanelVisible() {
  return Boolean(currentUser) && viewingDate() === todayStr() && currentTab !== "streaks" && currentTab !== "achievements" && currentTab !== "catalog";
}
function tvPanelPeople() {
  if (!currentUser) return [];
  if (!isParent()) return TV_KIDS.includes(currentUser) ? [currentUser] : [];
  if (TV_KIDS.includes(viewFilter)) return [viewFilter];
  return TV_KIDS.slice();
}
function tvBadgeHtml(def, date, state) {
  const person = def.person;
  let body = "";
  let celebrate = "";
  if (state === "locked") {
    body = '<div class="tv-status"><span class="tv-lock" aria-hidden="true">🔒</span> ' + esc(tvRewardEval(def, date).hint) + '</div>';
  } else if (state === "unlocked") {
    const pend = tvPendingIs(def.id, date, "cash");
    body = '<div class="tv-status tv-status-unlocked">🏆 Unlocked!</div>' +
      (canCashInTv(person) ? '<button type="button" class="tv-cash-btn' + (pend ? " confirm" : "") + '" data-tv-cash="' + esc(def.id) + "|" + date + '">' + (pend ? "Tap again to confirm" : "Cash in") + '</button>' : "");
    if (!tvSeenUnlocks[tvCashId(def.id, date)]) celebrate = " tv-celebrate";
  } else {
    const rec = tvCashInRecord(def.id, date);
    const pend = tvPendingIs(def.id, date, "undo");
    body = '<div class="tv-stamp">Used ✓</div><div class="tv-status">' + esc(tvCashedLabel(Object.assign({ minutes: def.minutes }, rec))) + '</div>' +
      (canUndoTvCashIn() ? '<button type="button" class="tv-undo-btn' + (pend ? " confirm" : "") + '" data-tv-undo="' + esc(def.id) + "|" + date + '">' + (pend ? "Tap again to undo" : "Undo cash-in") + '</button>' : "");
  }
  return '<div class="tv-badge tv-' + state + celebrate + '" data-tv-badge="' + esc(tvCashId(def.id, date)) + '" data-tv-state="' + state + '">' +
    '<div class="tv-badge-title">📺 ' + esc(def.name) + '</div><div class="tv-mins">' + def.minutes + ' min TV</div>' + body + '</div>';
}
function renderTvPanel() {
  if (!tvPanelVisible()) return "";
  const date = todayStr();
  const people = tvPanelPeople().map(p => ({ p, list: tvRewardsFor(p, date) })).filter(x => x.list.length);
  if (!people.length) return "";
  const newly = [];
  people.forEach(x => x.list.forEach(r => { if (r.state === "unlocked") newly.push({ id: tvCashId(r.def.id, date), person: x.p, name: r.def.name }); }));
  const html = '<section class="tv-panel card" aria-label="TV Rewards">' +
    '<div class="tv-panel-title"><span class="icon">📺</span> TV Rewards <small class="t-meta">· Today</small></div>' +
    people.map(x => {
      const s = tvMinutesSummary(x.p, date);
      return '<div class="tv-kid" data-tv-kid="' + esc(x.p) + '">' +
        ((people.length > 1 || isParent()) ? '<div class="tv-kid-name ' + personClass(x.p) + '">' + avatarHtml(x.p) + " " + esc(x.p) + '</div>' : "") +
        '<div class="tv-totals">TV today: <strong>' + s.earned + ' min earned</strong> · <strong>' + s.used + ' min used</strong>' + (s.available > 0 ? ' · ' + s.available + ' min ready to cash in' : "") + '</div>' +
        '<div class="tv-badges">' + x.list.map(r => tvBadgeHtml(r.def, date, r.state)).join("") + '</div></div>';
    }).join("") +
    '</section>';
  setTimeout(() => tvCelebrateUnlocks(newly), 0);
  return html;
}
function bindTvPanel() {
  document.querySelectorAll("[data-tv-cash]").forEach(b => {
    b.onclick = e => { e.stopPropagation(); const s = b.dataset.tvCash; const i = s.lastIndexOf("|"); tvConfirmTap(s.slice(0, i), s.slice(i + 1), "cash"); };
  });
  document.querySelectorAll("[data-tv-undo]").forEach(b => {
    b.onclick = e => { e.stopPropagation(); const s = b.dataset.tvUndo; const i = s.lastIndexOf("|"); tvConfirmTap(s.slice(0, i), s.slice(i + 1), "undo"); };
  });
}

// ----- parents-only TV Rewards manager (Settings) -----
// Known task titles for a kid, from current tasks + the forecast.
function tvKnownTitles(kid) {
  const set = new Map();
  const add = (title, person) => {
    if (person !== kid) return;
    const s = String(title || "").trim();
    if (!s || tvIsMorningTitle(s)) return;
    const k = tvNormTitle(s);
    if (!set.has(k)) set.set(k, s);
  };
  tasks.forEach(t => { if (!isTombstone(t)) add(t.title, t.person || t.assignee); });
  if (forecast && forecast.days) Object.keys(forecast.days).forEach(d => (forecast.days[d] || []).forEach(r => add(r[1], r[0])));
  return Array.from(set.values()).sort((a, b) => a.localeCompare(b));
}
function tvEl(id) { return document.getElementById(id); }
function renderTvRewardsSettings() {
  const sec = tvEl("tvRewardsSection");
  if (!sec) return;
  if (!isParent()) { sec.style.display = "none"; return; }
  sec.style.display = "";
  const list = tvEl("tvRewardsList");
  if (list) {
    const defs = activeTvDefs().slice().sort((a, b) => TV_KIDS.indexOf(a.person) - TV_KIDS.indexOf(b.person) || a.name.localeCompare(b.name));
    list.innerHTML = defs.length ? defs.map(d =>
      '<div class="snooze-row tv-def-row" data-tv-def="' + esc(d.id) + '">' +
        '<div class="snooze-info"><strong>📺 ' + esc(d.name) + '</strong> <small>· ' + esc(d.person) + ' · ' + d.minutes + ' min</small>' +
        '<div class="snooze-dates">' + esc(tvWhenLabel(d)) + ' · ' + esc((d.morningRound ? ["All morning kitchen chores (Morning: …)"] : []).concat(d.morningPrepTasks ? ["Morning vacuuming prep (kitchen, dining room and sun room)"] : [])
          .concat(d.prepTasks ? ["All vacuuming prep tasks (Prep … for vacuuming)"] : []).concat(d.titles).join(", ")) + '</div></div>' +
        '<span class="tv-def-actions"><button type="button" class="mini-btn" data-tv-edit="' + esc(d.id) + '">Edit</button>' +
        '<button type="button" class="mini-btn" data-tv-del="' + esc(d.id) + '">' + (tvDeletePending === d.id ? "Tap again to delete" : "Delete") + '</button></span>' +
      '</div>').join("") : '<p class="modal-note small" style="margin:0;">No TV rewards yet.</p>';
  }
  renderTvRewardForm();
}
function tvFormKids() {
  return TV_KIDS.filter(k => { const el = tvEl("tvKid" + k); return el && el.checked; });
}
function renderTvTitleChoices(selected) {
  const box = tvEl("tvTitleChoices");
  if (!box) return;
  const kids = tvFormKids();
  const sel = new Set((selected || tvSelectedTitles()).map(tvNormTitle));
  const titles = new Map();
  (kids.length ? kids : TV_KIDS).forEach(k => tvKnownTitles(k).forEach(t => { if (!titles.has(tvNormTitle(t))) titles.set(tvNormTitle(t), t); }));
  // keep already-selected titles even if not currently known
  (selected || []).forEach(t => { if (!titles.has(tvNormTitle(t))) titles.set(tvNormTitle(t), t); });
  const arr = Array.from(titles.values()).sort((a, b) => a.localeCompare(b));
  box.innerHTML = arr.length ? arr.map(t => '<label class="tv-title-opt"><input type="checkbox" class="tv-title-cb" value="' + esc(t) + '"' + (sel.has(tvNormTitle(t)) ? " checked" : "") + '> <span>' + esc(t) + '</span></label>').join("")
    : '<p class="modal-note small" style="margin:0;">No known tasks yet.</p>';
}
function tvSelectedTitles() {
  const box = tvEl("tvTitleChoices");
  if (!box || !box.querySelectorAll) return [];
  return Array.from(box.querySelectorAll(".tv-title-cb")).filter(c => c.checked).map(c => c.value);
}
function tvFormWhenType() {
  const r = ["date", "saturday", "weekly"].find(v => { const el = tvEl("tvWhen_" + v); return el && el.checked; });
  return r || "saturday";
}
function renderTvRewardForm(def) {
  const form = tvEl("tvRewardForm");
  if (!form) return;
  if (def !== undefined) tvEditingDefId = def ? def.id : null;
  const d = tvEditingDefId ? tvDefs.find(x => x.id === tvEditingDefId) : null;
  const title = tvEl("tvFormTitle"); if (title) title.textContent = d ? "Edit TV reward" : "New TV reward";
  const name = tvEl("tvRewardName"); if (name) name.value = d ? d.name : "";
  TV_KIDS.forEach(k => { const el = tvEl("tvKid" + k); if (el) el.checked = d ? d.person === k : false; });
  const type = d ? (d.when.type === "date" ? "date" : "weekly") : "weekly";
  ["date", "saturday", "weekly"].forEach(v => { const el = tvEl("tvWhen_" + v); if (el) el.checked = v === type; });
  const dateEl = tvEl("tvWhenDate"); if (dateEl) dateEl.value = d && d.when.type === "date" ? d.when.date : (typeof viewingDate === "function" && viewingDate() >= tvToday() ? viewingDate() : tvToday());
  const startEl = tvEl("tvRepeatStart"); if (startEl) startEl.value = d && d.when.type === "weekly" && d.startDate ? d.startDate : "";
  const endEl = tvEl("tvRepeatEnd"); if (endEl) endEl.value = d && d.when.type === "weekly" && d.endDate ? d.endDate : "";
  const custom = tvEl("tvCustomTitle"); if (custom) custom.value = "";
  tvCalendarTarget = null;
  [0, 1, 2, 3, 4, 5, 6].forEach(n => { const el = tvEl("tvDay" + n); if (el) el.checked = d && d.when.type === "weekly" ? d.when.days.includes(n) : n === 6; });
  const m = tvEl("tvMinutes"); if (m) m.value = d ? d.minutes : 60;
  const mr = tvEl("tvMorningRound"); if (mr) mr.checked = d ? d.morningRound : false;
  const pt = tvEl("tvPrepTasks"); if (pt) pt.checked = d ? Boolean(d.prepTasks) : false;
  const mp = tvEl("tvMorningPrepTasks"); if (mp) mp.checked = d ? Boolean(d.morningPrepTasks) : false;
  renderTvTitleChoices(d ? d.titles : []);
  tvUpdateWhenVisibility();
  const err = tvEl("tvFormError"); if (err) err.style.display = "none";
  const cancel = tvEl("tvCancelEdit"); if (cancel) cancel.style.display = d ? "" : "none";
  const save = tvEl("tvSaveReward"); if (save) save.textContent = d ? "Save changes" : "Add reward";
}
function tvUpdateWhenVisibility() {
  const type = tvFormWhenType();
  const dw = tvEl("tvDateWrap"); if (dw) dw.style.display = type === "date" ? "" : "none";
  const ww = tvEl("tvDaysWrap"); if (ww) ww.style.display = type === "weekly" ? "" : "none";
  const rw = tvEl("tvRepeatRange"); if (rw) rw.style.display = type === "weekly" ? "" : "none";
  tvScheduleSafeRender();
}
function tvScheduleSafeRender() {
  if (typeof renderTvScheduleDates === "function") renderTvScheduleDates();
}
function tvFormError(msg) {
  const err = tvEl("tvFormError");
  if (err) { err.textContent = msg; err.style.display = ""; }
  return null;
}
function submitTvRewardForm() {
  if (!isParent()) return null;
  const name = (tvEl("tvRewardName") && tvEl("tvRewardName").value || "").trim();
  if (!name) return tvFormError("Give the reward a name.");
  const kids = tvFormKids();
  if (!kids.length) return tvFormError("Pick at least one kid.");
  const type = tvFormWhenType();
  let when;
  let startDate = "", endDate = "";
  const current = tvEditingDefId ? tvDefs.find(x => x.id === tvEditingDefId) : null;
  if (type === "date") {
    const v = tvEl("tvWhenDate") && tvEl("tvWhenDate").value;
    if (!tvValidDate(v)) return tvFormError("Pick a date.");
    const unchanged = current && current.when.type === "date" && current.when.date === v;
    if (v < tvToday() && !unchanged) return tvFormError("Pick today or a future date.");
    when = { type: "date", date: v };
  } else if (type === "saturday") when = { type: "weekly", days: [6] };
  else {
    const days = [0, 1, 2, 3, 4, 5, 6].filter(n => { const el = tvEl("tvDay" + n); return el && el.checked; });
    if (!days.length) return tvFormError("Pick at least one day.");
    when = { type: "weekly", days };
    startDate = tvEl("tvRepeatStart") ? tvEl("tvRepeatStart").value : ((current && current.startDate) || "");
    endDate = tvEl("tvRepeatEnd") ? tvEl("tvRepeatEnd").value : ((current && current.endDate) || "");
    if ((startDate && !tvValidDate(startDate)) || (endDate && !tvValidDate(endDate))) return tvFormError("Pick a valid date.");
    if (startDate && endDate && endDate < startDate) return tvFormError("The end date can't be before the start date.");
  }
  const minutes = Number(tvEl("tvMinutes") && tvEl("tvMinutes").value);
  if (!tvValidMinutes(minutes)) return tvFormError("TV minutes must be 15, 30, 45, 60, 75 and so on.");
  const customInput = tvEl("tvCustomTitle");
  if (customInput && String(customInput.value || "").trim() && !tvAddCustomTitle()) return null;
  const titles = tvSelectedTitles();
  const morningRound = Boolean(tvEl("tvMorningRound") && tvEl("tvMorningRound").checked);
  const prepEl = tvEl("tvPrepTasks");
  const prepTasks = prepEl ? Boolean(prepEl.checked) : Boolean(tvDefs.find(x => x.id === tvEditingDefId && x.prepTasks));
  const mpEl = tvEl("tvMorningPrepTasks");
  const morningPrepTasks = mpEl ? Boolean(mpEl.checked) : Boolean(tvDefs.find(x => x.id === tvEditingDefId && x.morningPrepTasks));
  if (!titles.length && !morningRound && !prepTasks && !morningPrepTasks) return tvFormError("Pick at least one task for the group.");
  tvLastAutoCreated = 0;
  const saved = saveTvRewardDef({ id: tvEditingDefId, name, kids, when, startDate, endDate, titles, morningRound, prepTasks, morningPrepTasks, minutes });
  if (!saved) return tvFormError("Could not save this reward.");
  tvEditingDefId = null;
  renderTvRewardsSettings();
  if (currentUser) render();
  showToast(tvLastAutoCreated ? "📺 TV reward saved · " + tvLastAutoCreated + (tvLastAutoCreated === 1 ? " task added" : " tasks added") : "📺 TV reward saved", "info");
  return saved;
}
function handleTvSettingsClick(e) {
  const t = e.target;
  if (!t || !t.closest) return;
  const ed = t.closest("[data-tv-edit]");
  if (ed) { const d = tvDefs.find(x => x.id === ed.dataset.tvEdit); if (d && isParent()) { tvDeletePending = null; renderTvRewardsSettings(); renderTvRewardForm(d); } return; }
  const del = t.closest("[data-tv-del]");
  if (del) {
    const id = del.dataset.tvDel;
    if (tvDeletePending === id) { tvDeletePending = null; if (deleteTvRewardDef(id)) { if (tvEditingDefId === id) tvEditingDefId = null; showToast("TV reward deleted", "info"); } }
    else tvDeletePending = id;
    renderTvRewardsSettings();
    if (currentUser) render();
  }
}

// ===== v66: TV rewards create the explicit tasks they require =====
function tvValidDate(d) {
  if (!isDateStr(d)) return false;
  const p = parseYmd(d);
  return !isNaN(p.getTime()) && formatLocalDate(p) === d;
}
function tvToday() {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Pacific/Honolulu", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
    const get = k => (parts.find(p => p.type === k) || {}).value;
    return get("year") + "-" + get("month") + "-" + get("day");
  } catch (e) { return todayStr(); }
}
function tvIsCatchAllTitle(title) {
  const n = tvNormTitle(title);
  if (!n) return true;
  if (/[*…]|\.\.\./.test(n)) return true;
  return /^(all\b.*\b(chores|tasks|prep)\b|morning kitchen chores|morning vacuuming prep|morning:|prep for vacuuming)/.test(n);
}
const TV_KITCHEN = ["load dish washer", "empty dish washer", "hand washing", "set table", "wipe counters", "recycling", "clean dining table and floor"];
const TV_ROUTINE_TASKS = {
  "make lunch": ["School Prep", "06:30"],
  "pack backpack": ["School Prep", "06:35"],
  "grab water bottle": ["School Prep", "06:50"],
  "shoes on": ["School Prep", "06:55"],
  "brush teeth": ["Hygiene", "06:40"],
  "deodorant on": ["Hygiene", "06:45"],
  "shower": ["Hygiene", "20:45"],
  "take pills": ["Hygiene", ""],
  "devotions (5 min)": ["School Prep", "07:00"],
  "prayer time (5 min)": ["School Prep", "07:00"]
};
function tvAutoTaskDetails(person, title, date) {
  const n = tvNormTitle(title);
  const dow = tvDayOfWeek(date);
  const kind = d => { const w = tvDayOfWeek(d); return w === 6 ? 6 : w === 0 ? 0 : 1; };
  const known = [];
  tasks.forEach(t => {
    if (!t || t.preview || isTombstone(t) || isDeletedId(t.id) || tvNormTitle(t.title) !== n) return;
    if (!TV_KIDS.includes(t.person || t.assignee)) return;
    known.push({ person: t.person || t.assignee, date: getTaskDate(t), category: t.category, dueTime: t.dueTime, source: t.source });
  });
  if (typeof forecast !== "undefined" && forecast && forecast.days) {
    Object.keys(forecast.days).forEach(d => (forecast.days[d] || []).forEach(r => {
      if (TV_KIDS.includes(r[0]) && tvNormTitle(r[1]) === n) known.push({ person: r[0], date: d, category: r[2], dueTime: r[3], source: "forecast" });
    }));
  }
  const routine = Object.prototype.hasOwnProperty.call(TV_ROUTINE_TASKS, n) ? TV_ROUTINE_TASKS[n] : null;
  const sameDay = known.filter(k => k.date && isDateStr(k.date) && kind(k.date) === (dow === 6 ? 6 : dow === 0 ? 0 : 1));
  sameDay.sort((a, b) => Math.abs(daysBetween(a.date, date)) - Math.abs(daysBetween(b.date, date)));
  const pick = sameDay.find(k => k.person === person && CATEGORY_NAMES.includes(k.category))
    || sameDay.find(k => CATEGORY_NAMES.includes(k.category))
    || known.find(k => k.person === person && CATEGORY_NAMES.includes(k.category))
    || known.find(k => CATEGORY_NAMES.includes(k.category));
  let category = "Chores";
  if (routine) category = routine[0];
  else if (/homework/.test(n)) category = "Homework";
  else if (pick) category = pick.category;
  else if (/shower|bathroom|sink|toilet|brush teeth|deodorant/.test(n)) category = "Hygiene";

  let dueTime = "";
  if (dow === 6 && date >= TV_DEFAULT_START) {
    if (n === "devotions (5 min)" || n === "prayer time (5 min)" || n === "devotions" || n === "prayer time") dueTime = "07:00";
    else if (n.indexOf("morning:") === 0 || tvIsMorningPrepTitle(title)) dueTime = "07:15";
    else if (n === "fold laundry") dueTime = "08:00";
    else if (TV_KITCHEN.includes(n)) dueTime = "18:00";
    else if (n === "do homework" || category === "Homework") dueTime = "16:00";
    else if (routine) dueTime = routine[1];
    else dueTime = "09:00";
  } else if (routine) {
    dueTime = routine[1];
  } else if (n === "devotions" || n === "prayer time") dueTime = "07:00";
  else if (n === "do homework" || category === "Homework") dueTime = "16:00";
  else if (["hand washing", "load dish washer", "set table"].includes(n)) dueTime = "18:00";
  else if (n.indexOf("morning:") === 0) dueTime = "09:00";
  else {
    const scheduled = sameDay.find(k => k.source !== "alexa" && k.dueTime) || sameDay.find(k => k.dueTime);
    dueTime = (scheduled && scheduled.dueTime) || (dow === 0 ? "15:00" : "15:30");
  }
  return { category, dueTime: dueTime || "" };
}
function tvAutoBaseId(person, title, date) {
  return "tvtask-" + date + "-" + person.toLowerCase() + "-" + encodeURIComponent(tvNormTitle(title));
}
function tvAutoDates(def) {
  const today = tvToday();
  if (!def || def.deleted) return [];
  if (def.when.type === "date") return def.when.date >= today && tvDefAppliesOn(def, def.when.date) ? [def.when.date] : [];
  const out = [];
  for (let i = 0; i < 14; i++) {
    const d = addDaysStr(today, i);
    if (tvDefAppliesOn(def, d)) out.push(d);
  }
  if (!out.length) {
    const first = def.startDate && def.startDate > today ? def.startDate : today;
    for (let i = 0; i < 7; i++) {
      const d = addDaysStr(first, i);
      if (tvDefAppliesOn(def, d)) { out.push(d); break; }
    }
  }
  return out;
}
function tvLiveTask(t) { return Boolean(t && !t.preview && t.source !== "preview" && !isTombstone(t) && !isDeletedId(t.id)); }
function tvSameAssignment(t, person, title, date) {
  return tvLiveTask(t) && (t.person || t.assignee) === person && getTaskDate(t) === date && tvNormTitle(t.title) === tvNormTitle(title);
}
function tvRemoveAutoTask(t) {
  // Don't record a title here: removing a duplicate or an unneeded generated task must not erase the reward requirement.
  deletedTasks[String(t.id)] = { id: t.id, deleted: true, updatedAt: new Date().toISOString(), source: "app", autoRemoved: true };
  tasks = tasks.filter(x => String(x.id) !== String(t.id));
}
function tvDedupeAutoTasks() {
  let changed = false;
  const today = tvToday();
  tasks.filter(t => t && t.tvAutoCreated && tvLiveTask(t) && getTaskDate(t) >= today).forEach(auto => {
    if (!tvLiveTask(auto) || !tasks.includes(auto)) return;
    const person = auto.person || auto.assignee, date = getTaskDate(auto);
    const others = tasks.filter(t => t !== auto && tvSameAssignment(t, person, auto.title, date) && !t.earnsFreeze);
    let keep = others.find(t => !t.tvAutoCreated);
    if (!keep) {
      const autos = [auto].concat(others.filter(t => t.tvAutoCreated)).sort((a, b) => String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0);
      if (autos[0] === auto) return;
      keep = autos[0];
    }
    if ((auto.done || auto.completed) && !(keep.done || keep.completed) && !isFutureTask(keep)) {
      keep.done = true;
      keep.completed = true;
      keep.updatedAt = new Date().toISOString();
      if (keep.source === "alexa" && !isHubTask(keep) && typeof publishPendingAlexaAction === "function") publishPendingAlexaAction("complete", keep, true);
    }
    tvRemoveAutoTask(auto);
    changed = true;
  });
  return changed;
}
// Create one real, independent task per kid, title and day. Catch-all groups add no tasks.
function tvEnsureRewardTasks(defs, explicit) {
  let changed = tvDedupeAutoTasks();
  let created = 0;
  (defs || []).forEach(def => {
    if (!def || def.deleted) return;
    tvAutoDates(def).forEach(date => {
      if (typeof tvCashInRecord === "function" && tvCashInRecord(def.id, date)) return;
      (def.titles || []).forEach(raw => {
        const title = String(raw || "").trim();
        if (tvIsCatchAllTitle(title)) return;
        const person = def.person, n = tvNormTitle(title);
        const existing = tasks.some(t => tvSameAssignment(t, person, title, date) && !t.earnsFreeze);
        if (existing) return;
        const base = tvAutoBaseId(person, title, date);
        const wasDeleted = tvTitleDeleted(person, title, date);
        if (wasDeleted && !explicit) return;
        const rows = typeof forecast !== "undefined" && forecast && forecast.days && forecast.days[date];
        // Future Alexa chores are forecast until the morning sync creates the real tasks.
        if (date > tvToday() && !wasDeleted && Array.isArray(rows)
            && rows.some(r => r[0] === person && tvNormTitle(r[1]) === n)) return;
        let id = base, generation = 0;
        while (isDeletedId(id)) {
          const tomb = deletedTasks[String(id)];
          if (!(tomb && tomb.autoRemoved) && !explicit) return;
          generation++;
          id = base + "~" + generation;
        }
        if (tasks.some(t => t && String(t.id) === id)) return;
        const details = tvAutoTaskDetails(person, title, date);
        const now = new Date().toISOString();
        const task = {
          id, title, category: details.category, person, assignee: person,
          done: false, completed: false, source: "app",
          dueTime: details.dueTime, dueDate: date, days: [tvDayOfWeek(date)], repeating: false,
          earnsFreeze: false, freezeAwarded: false,
          createdBy: isParent() ? currentUser : (["Josh", "Anne"].includes(def.createdBy) ? def.createdBy : "Josh"),
          updatedAt: now, tvAutoCreated: true, tvRewardId: def.id,
          ignoreSchoolHolidays: true
        };
        tasks.push(task);
        created++;
        changed = true;
      });
    });
  });
  if (changed) {
    lastLocalEditAt = Date.now();
    save();
    publishTasksToMqtt();
  }
  tvLastAutoCreated = created;
  return created;
}
let tvLastAutoCreated = 0;
// When a parent edits or deletes a reward, remove its unfinished generated tasks that no reward still needs.
function tvCleanupRewardTasks() {
  const today = tvToday();
  let changed = false;
  tasks.filter(t => t && t.tvAutoCreated && tvLiveTask(t)).forEach(t => {
    const date = getTaskDate(t);
    if (date < today || t.done || t.completed) return;
    const person = t.person || t.assignee, n = tvNormTitle(t.title);
    // A parent may have renamed or moved the generated task; leave edited tasks alone.
    const originalId = tvAutoBaseId(person, t.title, date);
    const id = String(t.id);
    if (id !== originalId && !(id.indexOf(originalId + "~") === 0 && /^\d+$/.test(id.slice(originalId.length + 1)))) return;
    const owners = activeTvDefs();
    if (owners.some(d => d.person === person && tvDefAppliesOn(d, date) && d.titles.some(x => !tvIsCatchAllTitle(x) && tvNormTitle(x) === n))) return;
    tvRemoveAutoTask(t);
    changed = true;
  });
  if (changed) {
    lastLocalEditAt = Date.now();
    save();
    publishTasksToMqtt();
  }
  return changed;
}
let tvTasksReceived = false;
let tvAutoTimer = null;
function tvAutoReady() {
  if (!currentUser) return false;
  if (typeof flespiToken !== "undefined" && flespiToken) return Boolean(typeof mqttIsLive === "function" && mqttIsLive() && tvTasksReceived && tvDefsSynced);
  return true;
}
function scheduleTvAutoTasks() {
  if (tvAutoTimer) return;
  tvAutoTimer = setTimeout(() => {
    tvAutoTimer = null;
    if (!tvAutoReady()) return;
    const before = tasks.length;
    const deletedBefore = Object.keys(deletedTasks).length;
    const created = tvEnsureRewardTasks(activeTvDefs(), false);
    if (created || before !== tasks.length || deletedBefore !== Object.keys(deletedTasks).length) render();
  }, 100);
}

// ----- v66: built-in calendar for TV reward dates (same month grid as the day picker) -----
let tvCalendarTarget = null;
let tvCalendarMonth = null;
function tvScheduleDateIds() { return ["tvWhenDate", "tvRepeatStart", "tvRepeatEnd"]; }
function renderTvScheduleDates() {
  tvScheduleDateIds().forEach(id => {
    const input = tvEl(id), button = tvEl(id + "Button");
    if (!input || !button) return;
    const v = input.value;
    if (tvValidDate(v)) {
      const label = parseYmd(v).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
      button.textContent = "📅 " + label;
    } else button.textContent = id === "tvRepeatStart" ? "📅 Starts today" : id === "tvRepeatEnd" ? "No end date" : "📅 Pick a date";
  });
  renderTvCalendar();
}
function openTvCalendar(id) {
  if (!isParent()) return;
  if (tvCalendarTarget === id) { tvCalendarTarget = null; renderTvCalendar(); return; }
  tvCalendarTarget = id;
  const input = tvEl(id);
  tvCalendarMonth = (input && tvValidDate(input.value) ? input.value : tvToday()).slice(0, 7);
  renderTvCalendar();
}
function renderTvCalendar() {
  const box = tvEl("tvCalendar");
  if (!box) return;
  if (!tvCalendarTarget) { box.style.display = "none"; box.innerHTML = ""; return; }
  const visible = tvFormWhenType() === "date" ? tvCalendarTarget === "tvWhenDate" : tvCalendarTarget !== "tvWhenDate";
  if (!visible) { tvCalendarTarget = null; box.style.display = "none"; box.innerHTML = ""; return; }
  const input = tvEl(tvCalendarTarget);
  const sel = input ? input.value : "";
  const today = tvToday();
  const y = +tvCalendarMonth.slice(0, 4), m = +tvCalendarMonth.slice(5, 7) - 1;
  const startDow = new Date(y, m, 1, 12).getDay();
  const dim = new Date(y, m + 1, 0, 12).getDate();
  let min = today;
  if (tvCalendarTarget === "tvRepeatEnd") {
    const s = tvEl("tvRepeatStart") && tvEl("tvRepeatStart").value;
    if (tvValidDate(s) && s > min) min = s;
  }
  let cells = "";
  for (let i = 0; i < startDow; i++) cells += '<span class="cal-blank"></span>';
  for (let d = 1; d <= dim; d++) {
    const ds = y + "-" + pad2(m + 1) + "-" + pad2(d);
    const off = ds < min;
    const cls = "cal-day" + (ds === today ? " is-today" : "") + (ds === sel ? " is-selected" : "") + (off ? " is-off" : "");
    cells += '<button type="button" class="' + cls + '" data-tv-date="' + ds + '"' + (off ? " disabled" : "") + ' aria-label="' + esc(longDayLabel(ds)) + '">' + d + '</button>';
  }
  const label = new Date(y, m, 1, 12).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const heading = tvCalendarTarget === "tvWhenDate" ? "Reward date" : tvCalendarTarget === "tvRepeatStart" ? "Start repeating on" : "Stop repeating after";
  box.innerHTML = '<div class="tv-form-title">' + heading + '</div>'
    + '<div class="tv-calendar-quick"><button type="button" class="mini-btn" data-tv-date="' + today + '"' + (today < min ? " disabled" : "") + '>Today</button>'
    + '<button type="button" class="mini-btn" data-tv-date="' + addDaysStr(today, 1) + '"' + (addDaysStr(today, 1) < min ? " disabled" : "") + '>Tomorrow</button></div>'
    + '<div class="cal-head"><button type="button" class="cal-nav" data-tv-cal="prev" aria-label="Previous month"' + (tvCalendarMonth <= min.slice(0, 7) ? " disabled" : "") + '>‹</button>'
    + '<div class="cal-title">' + esc(label) + '</div><button type="button" class="cal-nav" data-tv-cal="next" aria-label="Next month">›</button></div>'
    + '<div class="cal-dow"><span>S</span><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span></div>'
    + '<div class="cal-grid">' + cells + '</div>'
    + '<div class="btn-row">' + (tvCalendarTarget !== "tvWhenDate" ? '<button type="button" class="btn btn-cancel" data-tv-cal="clear">' + (tvCalendarTarget === "tvRepeatStart" ? "No start date" : "No end date") + '</button>' : '')
    + '<button type="button" class="btn btn-cancel" data-tv-cal="close">Close</button></div>';
  box.style.display = "";
}
function handleTvScheduleClick(e) {
  if (!isParent() || !e || !e.target || !e.target.closest) return;
  const t = e.target;
  const pick = t.closest("[data-tv-pick]");
  if (pick) { openTvCalendar(pick.dataset.tvPick); return; }
  const preset = t.closest("[data-tv-preset]");
  if (preset) {
    const p = preset.dataset.tvPreset;
    const days = p === "saturday" ? [6] : p === "weekdays" ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6];
    [0, 1, 2, 3, 4, 5, 6].forEach(n => { const el = tvEl("tvDay" + n); if (el) el.checked = days.includes(n); });
    return;
  }
  const day = t.closest("[data-tv-date]");
  if (day && !day.disabled && tvCalendarTarget) {
    const input = tvEl(tvCalendarTarget);
    if (input) input.value = day.dataset.tvDate;
    tvCalendarTarget = null;
    renderTvScheduleDates();
    return;
  }
  const act = t.closest("[data-tv-cal]");
  if (act && !act.disabled && tvCalendarTarget) {
    const a = act.dataset.tvCal;
    if (a === "prev" || a === "next") {
      const d = new Date(+tvCalendarMonth.slice(0, 4), +tvCalendarMonth.slice(5, 7) - 1 + (a === "next" ? 1 : -1), 1, 12);
      tvCalendarMonth = formatLocalDate(d).slice(0, 7);
      renderTvCalendar();
    } else {
      if (a === "clear") { const input = tvEl(tvCalendarTarget); if (input) input.value = ""; }
      tvCalendarTarget = null;
      renderTvScheduleDates();
    }
    return;
  }
  if (t.closest("#tvAddCustomTitle")) tvAddCustomTitle();
}
function tvAddCustomTitle() {
  if (!isParent()) return false;
  const input = tvEl("tvCustomTitle");
  const title = input ? String(input.value || "").trim() : "";
  if (!title) return false;
  if (tvIsCatchAllTitle(title)) { tvFormError("Enter one specific task name, or use the group checkboxes above."); return false; }
  const selected = tvSelectedTitles();
  if (!selected.some(t => tvNormTitle(t) === tvNormTitle(title))) selected.push(title);
  renderTvTitleChoices(selected);
  input.value = "";
  const err = tvEl("tvFormError"); if (err) err.style.display = "none";
  return true;
}

// ===== v68: parents-only Catalog (master list of every task, one entry per title + category) =====
// Read-only. Built from the live task list (family/hub/tasks), the saved chores.json file and forecast.json.
// Kids never see the tab, and every entry point checks isParent() again.
let catalogFileTasks = null;
let catalogFileLoading = false;
let catalogFileTriedAt = 0;
let catalogSelectedKey = null;
let catalogSearch = "";
let catalogPerson = "all";
let catalogSource = "all";
const CATALOG_SOURCE_LABEL = { alexa: "Alexa", hub: "Hub-only", app: "App-added" };
const CATALOG_DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function canSeeCatalog() { return isParent(); }
function syncCatalogTab() {
  const btn = document.querySelector('.tabs button[data-tab="catalog"]');
  const show = canSeeCatalog();
  if (btn) { btn.hidden = !show; btn.style.display = show ? "" : "none"; }
  if (!show && currentTab === "catalog") {
    currentTab = "overview";
    catalogSelectedKey = null;
    document.querySelectorAll(".tabs button").forEach(b => b.classList.toggle("active", b.dataset.tab === "overview"));
  }
}
function catalogNorm(t) { return tvNormTitle(t); }
function catalogSourceOf(t) {
  if (isHubTask(t)) return "hub";
  if (t && t.source === "alexa") return "alexa";
  return "app";
}
function catalogIdentity(title, category) { return catalogNorm(title) + "||" + String(category || "Chores"); }
function catalogIsMorning(title) {
  const n = catalogNorm(title);
  return n.indexOf("morning:") === 0 && n.slice(8).trim() !== "";
}
function catalogBaseTitle(title) {
  const t = String(title || "").trim();
  return catalogIsMorning(t) ? t.slice(t.indexOf(":") + 1).trim() : t;
}
// v72: one Catalog entry per task, regardless of category, assignee, repeat days or morning round.
function catalogKey(title, category) { return catalogNorm(catalogBaseTitle(title)); }
async function loadCatalogFile(force) {
  if (!canSeeCatalog() || catalogFileLoading) return;
  if (!force && catalogFileTriedAt && Date.now() - catalogFileTriedAt < 300000) return;
  catalogFileLoading = true;
  catalogFileTriedAt = Date.now();
  try {
    const res = await fetch("./chores.json?" + Date.now());
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : (data && data.tasks) || [];
      catalogFileTasks = Array.isArray(list) ? list : [];
      if (currentTab === "catalog" && canSeeCatalog()) renderCatalog();
    }
  } catch (e) { /* the live list and forecast are still shown */ }
  catalogFileLoading = false;
}

// Every known instance: { title, category, person, date, dueTime, source, origin, live, task }
function catalogInstances() {
  const out = [];
  const seen = new Map();
  const add = (t, origin) => {
    if (!t || isTombstone(t) || t.id == null || isDeletedId(t.id) || t.preview || t.source === "preview") return;
    const title = String(t.title || "").trim();
    const person = t.person || t.assignee;
    if (!title || !person) return;
    const date = t.dueDate ? String(t.dueDate).slice(0, 10) : "";
    const source = catalogSourceOf(t);
    const k = [catalogNorm(title), person, date, t.dueTime || ""].join("|");
    const prev = seen.get(k);
    if (prev) {
      prev.sources.add(source);
      if (origin === "live" && !prev.live) { prev.live = true; prev.task = t; prev.source = source; }
      return;
    }
    const inst = { title, category: t.category || "Chores", seriesTitle: t.seriesTitle || "", seriesCategory: t.seriesCategory || "", person, date, dueTime: t.dueTime || "", source, sources: new Set([source]),
      origin, live: origin === "live", task: origin === "live" ? t : null, repeating: t.repeating, days: Array.isArray(t.days) ? t.days.map(Number) : null,
      earnsFreeze: Boolean(t.earnsFreeze), createdBy: t.createdBy || "", tvAutoCreated: Boolean(t.tvAutoCreated) };
    inst.catalogOrder = out.length;
    seen.set(k, inst);
    out.push(inst);
  };
  (Array.isArray(tasks) ? tasks : []).forEach(t => add(t, "live"));
  const liveById = new Map((Array.isArray(tasks) ? tasks : []).filter(t => t && t.id != null).map(t => [String(t.id), t]));
  const liveInstances = new Map(out.filter(i => i.task).map(i => [String(i.task.id), i]));
  (catalogFileTasks || []).forEach(t => {
    if (!t || isTombstone(t) || t.id == null || isDeletedId(t.id)) return;
    const live = liveById.get(String(t.id));
    if (live) {
      const prev = liveInstances.get(String(t.id)) || Array.from(seen.values()).find(i => i.task === live);
      if (prev) prev.sources.add(catalogSourceOf(t));
      return;
    }
    add(t, "file");
  });
  if (forecast && forecast.days) Object.keys(forecast.days).forEach(d => (forecast.days[d] || []).forEach(r0 => {
    if (multiForecastRemoved(r0, d)) return;
    const r = manualForecastRow(ovForecastRow(r0, d), d);
    const k = [catalogNorm(r[1]), r[0], d, r[3] || ""].join("|");
    if (!seen.has(k)) {
      const matches = out.filter(i => i.origin !== "forecast" && i.person === r[0] && i.date === d &&
        (catalogNorm(i.title) === catalogNorm(r[1]) || catalogNorm(i.seriesTitle || i.title) === catalogNorm(r0[1])));
      // A single occurrence whose time changed is the same occurrence. Keep distinct rounds such as twice-daily brushing.
      const planned = (forecast.days[d] || []).filter(x => x && x[0] === r[0] && catalogNorm(x[1]) === catalogNorm(r0[1]));
      if (matches.length === 1 && planned.length === 1) {
        matches[0].sources.add(r[4] === "a" ? "alexa" : "hub");
        return;
      }
    }
    add({ id: "forecast-" + d, title: r[1], person: r[0], category: r[2], dueTime: r[3] || "", dueDate: d, source: r[4] === "a" ? "alexa" : "hub", hubOnly: r[4] !== "a",
      seriesTitle: catalogNorm(r[1]) !== catalogNorm(r0[1]) ? r0[1] : "", seriesCategory: (r[2] || "Chores") !== (r0[2] || "Chores") ? (r0[2] || "Chores") : "" }, "forecast");
  }));
  return out;
}
function catalogLegacyEntries() {
  const map = new Map();
  catalogInstances().forEach(inst => {
    const key = catalogIdentity(inst.seriesTitle || inst.title, inst.seriesCategory || inst.category);
    let e = map.get(key);
    if (!e) { e = { key, title: inst.title, category: inst.category, instances: [] }; map.set(key, e); }
    e.origTitle = inst.seriesTitle || inst.title;
    e.origCategory = inst.seriesCategory || inst.category;
    if (inst.seriesTitle || inst.seriesCategory) { e.title = inst.title; e.category = inst.category; }
    e.instances.push(inst);
  });
  return Array.from(map.values()).sort((a, b) => a.title.localeCompare(b.title));
}

function catalogRound(title) { return catalogIsMorning(title) ? "morning" : "regular"; }
function catalogPartRules(part) {
  if (typeof taskOverrides === "undefined" || !taskOverrides) return [];
  return taskOverrides.overrides.filter(r => r && !r.deleted && !r.multiEdit && r.title &&
    catalogNorm(r.title) === catalogNorm(part.origTitle) &&
    catalogNorm(r.category || "Chores") === catalogNorm(part.origCategory || "Chores"))
    .sort((a, b) => String(a.updatedAt || "").localeCompare(String(b.updatedAt || "")));
}
function catalogEffectiveRules(part) {
  const out = {};
  catalogPartRules(part).forEach(r => {
    if ((r.person || "*") !== "*") return;
    Object.keys(r).forEach(k => {
      if (["dueTime", "setTitle", "setCategory", "earnsFreeze", "setPerson", "days", "repeating"].includes(k) && r[k] !== undefined && r[k] !== null) {
        if (k !== "dueTime" && k !== "days" && k !== "repeating" || r.weekday === null || r.weekday === undefined || r.weekday === "") out[k] = r[k];
      }
    });
  });
  return out;
}
function catalogMergeParts(parts, key, combinedDisplay) {
  const today = todayStr();
  const ranked = parts.map((part, index) => {
    const rules = catalogPartRules(part);
    const current = part.instances.filter(i => !isDateStr(i.date) || i.date >= today);
    return { part, index, regular: !catalogIsMorning(part.origTitle), current: current.length > 0,
      override: rules.length ? String(rules[rules.length - 1].updatedAt || "") : "",
      latest: part.instances.map(i => i.date || "").sort().pop() || "" };
  });
  ranked.sort((a, b) => Number(b.regular) - Number(a.regular) || Number(b.current) - Number(a.current) ||
    b.override.localeCompare(a.override) || b.latest.localeCompare(a.latest) || a.index - b.index);
  const primary = ranked[0].part;
  // Keep instance ordering stable; live tasks were added first.
  const members = new Set();
  parts.forEach(part => part.instances.forEach(i => members.add(i)));
  const instances = parts.length === 1 ? primary.instances.slice() :
    parts.reduce((all, part) => all.concat(part.instances), []).sort((a, b) => (a.catalogOrder || 0) - (b.catalogOrder || 0));
  const effective = catalogEffectiveRules(primary);
  let title = effective.setTitle || primary.title;
  let category = effective.setCategory || primary.category;
  if (!effective.setTitle) {
    const current = instances.filter(i => !isDateStr(i.date) || i.date >= today);
    const preferred = current.filter(i => !catalogIsMorning(i.seriesTitle || i.title));
    const display = primary.instances.filter(i => !isDateStr(i.date) || i.date >= today);
    if (display.length) title = display[0].title;
    else if (preferred.length && !catalogIsMorning(primary.origTitle)) title = preferred[0].title;
  }
  if (!effective.setCategory) {
    const display = primary.instances.filter(i => !isDateStr(i.date) || i.date >= today);
    if (display.length) category = display[0].category;
  }
  if (combinedDisplay && parts.some(part => catalogIsMorning(part.origTitle)) && parts.some(part => !catalogIsMorning(part.origTitle))) {
    title = catalogBaseTitle(title);
  }
  return { key, title, category, instances, origTitle: primary.origTitle, origCategory: primary.origCategory, catalogParts: parts };
}
function catalogEntries() {
  const groups = new Map();
  catalogLegacyEntries().forEach(part => {
    const key = catalogKey(part.origTitle || part.title, part.origCategory || part.category);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(part);
  });
  return Array.from(groups.entries()).map(([key, parts]) => catalogMergeParts(parts, key, true))
    .sort((a, b) => a.title.localeCompare(b.title));
}
function catalogHasRounds(e) {
  const parts = (e && e.catalogParts) || [];
  return parts.some(p => catalogIsMorning(p.origTitle)) && parts.some(p => !catalogIsMorning(p.origTitle));
}
function catalogEditTarget(e, fromDom) {
  if (!catalogHasRounds(e)) return e;
  let round = catalogEditor && catalogEditor.round ? catalogEditor.round : "regular";
  if (fromDom) {
    const el = document.getElementById("ovRound");
    if (el) round = el.value;
  }
  const parts = e.catalogParts.filter(p => catalogRound(p.origTitle) === round);
  return catalogMergeParts(parts.length ? parts : e.catalogParts, e.key, false);
}
function catalogDaysText(days) {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const ds = order.filter(d => days.map(Number).includes(d));
  if (!ds.length) return "No repeat days";
  if (ds.length === 7) return "Daily";
  const chunks = [];
  let i = 0;
  while (i < ds.length) {
    let j = i;
    while (j + 1 < ds.length && order.indexOf(ds[j + 1]) === order.indexOf(ds[j]) + 1) j++;
    if (j - i >= 2) chunks.push(dayNames[ds[i]] + "–" + dayNames[ds[j]]);
    else for (let k = i; k <= j; k++) chunks.push(dayNames[ds[k]]);
    i = j + 1;
  }
  return chunks.join(", ");
}
function catalogPersonPattern(instances) {
  const today = todayStr();
  let list = instances.filter(i => !i.tvAutoCreated);
  if (!list.length) list = instances;
  const current = list.filter(i => !isDateStr(i.date) || i.date >= today);
  const active = current.length ? current : list;
  const app = active.filter(i => i.source === "app" && !i.tvAutoCreated && (typeof i.repeating === "boolean" || Array.isArray(i.days)));
  if (app.length && app.length === active.length) {
    const repeating = app.filter(i => i.repeating === true);
    if (repeating.length) {
      const days = [];
      repeating.forEach(i => {
        if (i.days && i.days.length) i.days.forEach(d => days.push(Number(d)));
        else {
          // Older app tasks with no weekdays selected repeat daily.
          if (Array.isArray(i.days) && i.days.length === 0) [0, 1, 2, 3, 4, 5, 6].forEach(d => days.push(d));
          else if (isDateStr(i.date)) days.push(catalogDow(i.date));
        }
      });
      return catalogDaysText(days);
    }
    if (app.every(i => i.repeating === false)) {
      const ds = Array.from(new Set(app.map(i => i.date).filter(isDateStr))).sort();
      return "One-time" + (ds.length ? " (" + ds.map(catalogShortDate).join(", ") + ")" : "");
    }
  }
  const scheduled = active.filter(i => i.source !== "app" || !i.tvAutoCreated);
  const use = scheduled.length ? scheduled : active;
  const dates = Array.from(new Set(use.map(i => i.date).filter(isDateStr))).sort();
  // Ignore a one-time TV reward alongside a regular schedule.
  const explicit = use.filter(i => i.origin !== "forecast" && Array.isArray(i.days) && i.days.length);
  if (current.length) {
    // Include recent regular occurrences of the same weekly pattern only when upcoming data is sparse.
  }
  let basis = use;
  if (current.length && dates.length && dates[dates.length - 1] < addDaysStr(today, 13)) {
    const recent = list.filter(i => isDateStr(i.date) && i.date < today && i.date >= addDaysStr(today, -14));
    const patterns = explicit.map(i => catalogDaysText(i.days));
    basis = use.concat(recent.filter(i => !patterns.length || !Array.isArray(i.days) || !i.days.length || patterns.includes(catalogDaysText(i.days))));
  } else if (!current.length && dates.length) {
    const last = dates[dates.length - 1];
    basis = use.filter(i => !isDateStr(i.date) || i.date >= addDaysStr(last, -27));
  }
  const basisDates = Array.from(new Set(basis.map(i => i.date).filter(isDateStr))).sort();
  if (basisDates.length === 1 && basis.every(i => i.repeating !== true) && !explicit.length) {
    return "One-time (" + catalogShortDate(basisDates[0]) + ")";
  }
  if (basisDates.length) return catalogDaysText(Array.from(new Set(basisDates.map(catalogDow))));
  if (explicit.length) return catalogDaysText(explicit[0].days);
  return "No repeat schedule";
}
function catalogJoinPeople(people) {
  if (!people.length) return "";
  return people.length < 2 ? people[0] : people.slice(0, -1).join(", ") + " and " + people[people.length - 1];
}
function catalogPersonRepeat(instances) {
  const today = todayStr();
  let list = instances.filter(i => !i.tvAutoCreated);
  if (!list.length) list = instances.slice();
  const current = list.filter(i => !isDateStr(i.date) || i.date >= today);
  if (current.length) list = current;
  const pattern = catalogPattern({ instances: list });
  const allApp = list.length > 0 && list.every(i => i.source === "app" && !i.tvAutoCreated);
  if (!allApp && pattern.rotating && catalogEntryPeople({ instances: list }).length > 1) {
    const dates = Array.from(new Set(list.map(i => i.date).filter(isDateStr))).sort();
    const dows = Array.from(new Set(dates.map(catalogDow)));
    const people = catalogEntryPeople({ instances: list });
    const per = new Map();
    people.forEach(person => {
      const ds = Array.from(new Set(list.filter(i => i.person === person && isDateStr(i.date)).map(i => catalogDow(i.date))));
      const label = catalogDaysText(ds);
      if (!per.has(label)) per.set(label, []);
      per.get(label).push(person);
    });
    if (per.size === 1) {
      const only = Array.from(per.entries())[0];
      return only[0] + " for " + catalogJoinPeople(people) + " (rotating)";
    }
    if (dows.length === 7 && people.every(person => {
      const days = new Set(list.filter(i => i.person === person && isDateStr(i.date)).map(i => catalogDow(i.date)));
      return days.size >= 5;
    })) return "Daily, rotating between " + catalogJoinPeople(people);
    return Array.from(per.entries()).map(([label, who]) => label + " for " + catalogJoinPeople(who)).join("; ") + " (rotating)";
  }
  const groups = new Map();
  catalogEntryPeople({ instances: list }).forEach(person => {
    const own = list.filter(i => i.person === person);
    let label = catalogPersonPattern(own);
    if (label.indexOf("One-time") === 0 && own.every(i => i.source !== "app") &&
        (list.filter(i => isDateStr(i.date)).length > 1 || instances.filter(i => isDateStr(i.date)).length > 1)) {
      const dates = own.map(i => i.date).filter(isDateStr);
      label = catalogDaysText(Array.from(new Set(dates.map(catalogDow))));
    }
    if (label === "No repeat schedule" && own.every(i => i.repeating === false || i.repeating === undefined)) label = "One-time";
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(person);
  });
  return Array.from(groups.entries()).map(([label, people]) => label + " for " + catalogJoinPeople(people)).join("; ");
}
function catalogCombinedRepeats(e) {
  const morning = e.instances.filter(i => catalogIsMorning(i.seriesTitle || i.title));
  const regular = e.instances.filter(i => !catalogIsMorning(i.seriesTitle || i.title));
  let text;
  if (morning.length && regular.length) {
    text = "Morning: " + catalogPersonRepeat(morning) + "; Regular: " + catalogPersonRepeat(regular);
  } else text = catalogPersonRepeat(e.instances);
  return "Repeats: " + text;
}
function catalogDetailOverrides(e) {
  if (!e.catalogParts) {
    const orig = catalogSeriesOriginal(e);
    return seriesOverridesFor(orig.title, orig.category);
  }
  const found = new Set();
  e.catalogParts.forEach(part => catalogPartRules(part).forEach(r => found.add(r)));
  return Array.from(found);
}

function catalogEntrySources(e) {
  const s = new Set();
  e.instances.forEach(i => i.sources.forEach(x => s.add(x)));
  return ["alexa", "hub", "app"].filter(x => s.has(x));
}
function catalogEntryPeople(e) {
  const order = ["Josh", "Anne", "Ben", "Sarah", "Emma"];
  return Array.from(new Set(e.instances.map(i => i.person))).sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || a.localeCompare(b));
}
function catalogDow(d) { return parseYmd(d).getDay(); }
function catalogShortDate(d) {
  return parseYmd(d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}
function catalogTime(t) { return t ? formatDue(t) : "No set time"; }

// Work out how the task repeats from its dates and who gets it.
function catalogPattern(e) {
  const dated = e.instances.filter(i => isDateStr(i.date));
  const dates = Array.from(new Set(dated.map(i => i.date))).sort();
  const people = catalogEntryPeople(e);
  const kids = people.filter(p => TV_KIDS.includes(p));
  const explicit = e.instances.filter(i => i.origin !== "forecast" && typeof i.repeating === "boolean");
  if (dates.length <= 1 && !explicit.some(i => i.repeating === true)) {
    const days = explicit.find(i => i.days && i.days.length);
    return { kind: "once", label: "One-time" + (dates.length ? " (" + catalogShortDate(dates[0]) + ")" : ""), dates };
  }
  // Rotation: on the dates it appears, different people take turns.
  const byDate = {};
  dated.forEach(i => { (byDate[i.date] = byDate[i.date] || new Set()).add(i.person); });
  let rotating = false;
  if (people.length > 1 && dates.length > 1) {
    // Rotating: the people who share it take turns, so nobody who shares it has it on most of its dates.
    // Someone who has it on most dates (e.g. all kids brush their teeth daily) means it isn't a rotation.
    const share = people.map(person => dates.filter(d => byDate[d].has(person)).length / dates.length);
    rotating = Math.max.apply(null, share) < 0.6;
  }
  const dows = Array.from(new Set(dates.map(catalogDow))).sort();
  if (rotating) {
    const gaps = [];
    for (let i = 1; i < dates.length; i++) gaps.push(daysBetween(dates[i - 1], dates[i]));
    const daily = gaps.length && gaps.filter(g => g === 1).length >= gaps.length / 2;
    return { kind: daily ? "daily-rotation" : "weekly-rotation", label: daily ? "Rotating (daily rotation)" : "Weekly rotation", dates, rotating: true };
  }
  if (dows.length === 7) return { kind: "daily", label: "Repeats daily", dates };
  if (dows.length === 5 && [1, 2, 3, 4, 5].every(d => dows.includes(d))) return { kind: "weekdays", label: "Repeats on weekdays (Mon–Fri)", dates };
  if (dows.length === 1) return { kind: "weekly", label: "Repeats every " + CATALOG_DOW[dows[0]], dates };
  if (!dates.length && explicit.length) {
    const i = explicit[0];
    if (i.repeating === false) return { kind: "once", label: "One-time", dates };
    if (i.days) return { kind: "days", label: "Repeats: " + formatDays(i.days), dates };
  }
  return { kind: "days", label: "Repeats on " + dows.map(d => CATALOG_DOW[d] + "s").join(", "), dates };
}

function catalogTvRewards(e) {
  const titles = Array.from(new Set([e.title].concat(e.instances.map(i => i.title))));
  return activeTvDefs().filter(d => titles.some(title =>
    d.titles.some(t => catalogNorm(t) === catalogNorm(title)) ||
    (d.morningRound && tvIsMorningTitle(title)) ||
    (d.prepTasks && tvIsPrepTitle(title)) ||
    (d.morningPrepTasks && tvIsMorningPrepTitle(title))));
}
function catalogSnoozes(e) {
  const titles = Array.from(new Set([e.title].concat(e.instances.map(i => i.title)).map(normSnoozeTitle)));
  const today = todayStr();
  return (snoozes || []).filter(r => !r.deleted && titles.includes(normSnoozeTitle(r.title)) && r.endDate >= today);
}
function catalogCreators(e) {
  const out = new Set();
  e.instances.forEach(i => {
    if (i.origin === "forecast") return;
    if (i.createdBy) out.add(i.createdBy === "default" ? "Family Hub schedule" : i.createdBy);
    else if (i.tvAutoCreated) out.add("TV reward");
    else if (i.source === "alexa") out.add("Alexa chore schedule");
    else if (i.source === "hub") out.add("Family Hub schedule");
    else out.add("Added in the app (creator not recorded)");
  });
  if (!out.size) out.add(catalogEntrySources(e).includes("alexa") ? "Alexa chore schedule" : "Family Hub schedule");
  return Array.from(out);
}

function catalogShell(inner) {
  return '<div class="catalog-wrap"><div id="catalogScroll" class="catalog-scroll">' + inner + '</div>' +
    '<div id="catalogScrollbar" class="catalog-scrollbar" aria-hidden="true"><div id="catalogScrollbarThumb"></div></div></div>';
}
function updateCatalogScrollbar() {
  const box = document.getElementById("catalogScroll");
  const bar = document.getElementById("catalogScrollbar");
  const thumb = document.getElementById("catalogScrollbarThumb");
  if (!box || !bar || !thumb) return;
  const range = box.scrollHeight - box.clientHeight;
  if (range <= 1) { bar.style.display = "none"; return; }
  bar.style.display = "block";
  const h = bar.clientHeight || box.clientHeight;
  const th = Math.min(h, Math.max(36, h * box.clientHeight / box.scrollHeight));
  thumb.style.height = th + "px";
  thumb.style.transform = "translateY(" + ((h - th) * box.scrollTop / range) + "px)";
}
function bindCatalogScrollbar() {
  const box = document.getElementById("catalogScroll");
  const bar = document.getElementById("catalogScrollbar");
  const thumb = document.getElementById("catalogScrollbarThumb");
  if (!box || !bar || !thumb) return;
  box.addEventListener("scroll", updateCatalogScrollbar, { passive: true });
  if (typeof ResizeObserver !== "undefined") { const o = new ResizeObserver(updateCatalogScrollbar); o.observe(box); if (box.firstElementChild) o.observe(box.firstElementChild); }
  let dragging = false, grab = 0;
  bar.addEventListener("pointerdown", e => {
    dragging = true;
    const t = thumb.getBoundingClientRect();
    grab = e.target === thumb ? e.clientY - t.top : t.height / 2;
    if (bar.setPointerCapture) { try { bar.setPointerCapture(e.pointerId); } catch (x) {} }
    move(e);
    e.preventDefault();
  });
  const move = e => {
    if (!dragging) return;
    const b = bar.getBoundingClientRect();
    const travel = b.height - thumb.getBoundingClientRect().height;
    if (travel > 0) box.scrollTop = Math.max(0, Math.min(1, (e.clientY - b.top - grab) / travel)) * (box.scrollHeight - box.clientHeight);
    updateCatalogScrollbar();
  };
  bar.addEventListener("pointermove", move);
  bar.addEventListener("pointerup", () => { dragging = false; });
  bar.addEventListener("pointercancel", () => { dragging = false; });
  updateCatalogScrollbar();
}

function renderCatalog() {
  if (!canSeeCatalog()) { currentTab = "overview"; render(); return; } // v68: parents only
  const bar = document.getElementById("dateBar");
  if (bar) bar.style.display = "none";
  loadCatalogFile(false);
  const prevBox = document.getElementById("catalogScroll");
  const keepScroll = prevBox ? prevBox.scrollTop : 0;
  const entries = catalogEntries();
  const selected = catalogSelectedKey ? entries.find(e => e.key === catalogSelectedKey) : null;
  content.innerHTML = catalogShell(selected ? catalogDetailHtml(selected) : catalogListHtml(entries));
  bindCatalogEvents();
  syncCatalogAssigneeDropdowns();
  const box = document.getElementById("catalogScroll");
  if (box && !selected) box.scrollTop = keepScroll;
  bindCatalogScrollbar();
}
function catalogListHtml(entries) {
  const q = catalogSearch.trim().toLowerCase();
  const shown = entries.filter(e =>
    (!q || e.title.toLowerCase().includes(q) || e.instances.some(i => i.title.toLowerCase().includes(q))) &&
    (catalogPerson === "all" || e.instances.some(i => i.person === catalogPerson)) &&
    (catalogSource === "all" || catalogEntrySources(e).includes(catalogSource)));
  const cats = CATEGORY_NAMES.concat(Array.from(new Set(entries.map(e => e.category))).filter(c => !CATEGORY_NAMES.includes(c)));
  const personOpts = ["all"].concat(catalogFilterPeople()).map(p => '<option value="' + esc(p) + '"' + (catalogPerson === p ? " selected" : "") + '>' + (p === "all" ? "Everyone" : esc(p)) + '</option>').join("");
  const sourceOpts = [["all", "All sources"], ["alexa", "Alexa"], ["hub", "Hub-only"], ["app", "App-added"]].map(s => '<option value="' + s[0] + '"' + (catalogSource === s[1] || catalogSource === s[0] ? " selected" : "") + '>' + s[1] + '</option>').join("");
  let html = '<div class="section-title catalog-title"><span><span class="icon">📚</span> Catalog</span><small class="t-meta">' + shown.length + ' of ' + entries.length + ' tasks</small></div>' +
    '<p class="modal-note small catalog-note">Every task that has been entered, listed once. Parents only.</p>' +
    '<div class="catalog-filters">' +
      '<input id="catalogSearch" class="field" type="search" placeholder="Search tasks" value="' + esc(catalogSearch) + '" aria-label="Search tasks">' +
      '<div class="catalog-person-filter"><select id="catalogPerson" class="field assignee-native-hidden" aria-label="Filter by person">' + personOpts + '</select>' + assigneeDropdownHtml("catalogPerson") + '</div>' +
      '<select id="catalogSource" class="field" aria-label="Filter by source">' + sourceOpts + '</select>' +
    '</div>';
  let any = false;
  cats.forEach(cat => {
    const list = shown.filter(e => e.category === cat);
    if (!list.length) return;
    any = true;
    html += '<div class="card catalog-group"><div class="section-title"><span class="icon">' + getIcon(cat) + '</span> ' + esc(cat) + ' <small class="t-meta">· ' + list.length + '</small></div>' +
      list.map(e => {
        const p = catalogPattern(e);
        const src = catalogEntrySources(e).map(s => '<span class="catalog-chip catalog-src-' + s + '">' + CATALOG_SOURCE_LABEL[s] + '</span>').join("");
        return '<button type="button" class="catalog-row" data-catalog-key="' + esc(e.key) + '"><span class="catalog-row-title">' + esc(e.title) + '</span>' +
          '<span class="catalog-row-meta">' + esc(catalogEntryPeople(e).join(", ")) + ' · ' + esc(p.label) + '</span>' +
          '<span class="catalog-chips">' + src + '</span><span class="catalog-arrow" aria-hidden="true">›</span></button>';
      }).join("") + '</div>';
  });
  if (!any) html += '<div class="card"><p class="muted-p">No tasks match.</p></div>';
  return html;
}
function catalogDetailHtml(e) {
  const today = todayStr();
  const p = catalogPattern(e);
  const inst = e.instances.filter(i => isDateStr(i.date));
  const srcs = catalogEntrySources(e);
  const row = (label, value) => '<div class="catalog-detail-row"><div class="catalog-detail-label">' + label + '</div><div class="catalog-detail-value">' + value + '</div></div>';
  const times = Array.from(new Set(e.instances.map(i => i.dueTime || ""))).sort();
  const timeText = times.map(t => {
    const ds = Array.from(new Set(e.instances.filter(i => (i.dueTime || "") === t && isDateStr(i.date)).map(i => catalogDow(i.date)))).sort();
    const when = ds.length && ds.length < 7 ? " (" + ds.map(d => CATALOG_DOW[d].slice(0, 3)).join(", ") + ")" : "";
    return esc(catalogTime(t)) + when;
  }).join(", ");
  const srcText = srcs.map(s => CATALOG_SOURCE_LABEL[s]).join(" and ") + (srcs.includes("alexa") && srcs.includes("hub") ? " (some instances in Alexa, others hub-only)" : srcs.includes("hub") ? " (never sent to Alexa)" : "");
  const freezers = e.instances.filter(i => i.earnsFreeze);
  const freezeText = freezers.length ? "Yes, +1 Streak Freeze when completed" + (freezers.length < e.instances.length ? " (some instances)" : "") : "No";
  const rewards = catalogTvRewards(e);
  const rewardText = rewards.length ? rewards.map(d => {
    const group = (d.morningRound ? ["all morning kitchen chores"] : []).concat(d.morningPrepTasks ? ["morning vacuuming prep"] : []).concat(d.prepTasks ? ["all vacuuming prep"] : []).concat(d.titles);
    return '<div>📺 <strong>' + esc(d.name) + '</strong> · ' + esc(d.person) + ' · ' + esc(tvWhenLabel(d)) + '<br><small class="t-meta">Grouped with: ' + esc(group.join(", ")) + '</small></div>';
  }).join("") : "Not part of any TV reward";
  const snz = catalogSnoozes(e);
  const snzText = snz.length ? snz.map(r => esc(r.person === "*" ? "Everyone" : r.person) + ": " + esc(catalogShortDate(r.startDate)) + " – " + esc(catalogShortDate(r.endDate))).join("<br>") : "None";
  const extra = e.instances.length && e.instances.every(i => i.earnsFreeze);
  const streakText = extra ? "No. Extra chores (streak freeze) never count toward streaks." : "Yes, it counts toward " + esc(e.category) + " and overall streaks" + (freezers.length ? " (except instances marked as extra chores)" : "") + ". Snoozed days don't count.";

  // Who has it on which dates: recent (last 14 days) and upcoming.
  const from = addDaysStr(today, -14);
  const recent = inst.filter(i => i.date >= from && i.date <= today).sort((a, b) => b.date.localeCompare(a.date) || a.person.localeCompare(b.person));
  const upcoming = inst.filter(i => i.date > today).sort((a, b) => a.date.localeCompare(b.date) || a.person.localeCompare(b.person));
  const line = i => '<div class="catalog-inst"><span class="catalog-inst-date">' + esc(i.date === today ? "Today" : catalogShortDate(i.date)) + '</span> ' + catalogPersonHtml(i.person) +
    (i.dueTime ? ' <small class="t-meta">· ' + esc(catalogTime(i.dueTime)) + '</small>' : "") + ' <small class="t-meta">· ' + esc(Array.from(i.sources).map(s => CATALOG_SOURCE_LABEL[s]).join("/")) + '</small>' +
    (catalogHasRounds(e) ? ' <small class="t-meta">· ' + (catalogIsMorning(i.seriesTitle || i.title) ? "Morning" : "Regular") + '</small>' : "") +
    (i.origin === "forecast" ? ' <small class="t-meta">· planned</small>' : "") + '</div>';
  const limit = 40;
  const listHtml = (arr, empty) => arr.length ? arr.slice(0, limit).map(line).join("") + (arr.length > limit ? '<div class="t-meta">…and ' + (arr.length - limit) + ' more</div>' : "") : '<div class="t-meta">' + empty + '</div>';

  let rotation = "";
  if (p.rotating) {
    const end = addDaysStr(today, 28);
    const dates = Array.from(new Set(inst.filter(i => i.date >= today && i.date <= end).map(i => i.date))).sort();
    rotation = '<div class="catalog-subtitle">Rotation over the next 4 weeks</div>' + (dates.length ? '<div class="catalog-rotation">' + dates.map(d => {
      const who = Array.from(new Set(inst.filter(i => i.date === d).map(i => i.person)));
      return '<div class="catalog-inst"><span class="catalog-inst-date">' + esc(d === today ? "Today" : catalogShortDate(d)) + '</span> ' + who.map(w => catalogPersonHtml(w)).join(", ") + '</div>';
    }).join("") + '</div>' : '<div class="t-meta">No upcoming rotation dates known.</div>');
  }

  // Edit / snooze links for specific live instances (parents can edit any task).
  const liveInst = e.instances.filter(i => i.live && i.task && canModifyTask(i.task))
    .sort((a, b) => (a.date || today).localeCompare(b.date || today));
  const editable = liveInst.filter(i => !i.date || i.date >= addDaysStr(today, -14)).slice(0, 30);
  const editHtml = editable.length ? editable.map(i => '<div class="catalog-edit-row"><span>' + esc(i.date ? (i.date === today ? "Today" : catalogShortDate(i.date)) : "Today") + ' · ' + catalogPersonHtml(i.person) + (catalogHasRounds(e) ? ' · ' + (catalogIsMorning(i.seriesTitle || i.title) ? "Morning" : "Regular") : "") + '</span>' +
      '<span class="catalog-edit-actions"><button type="button" class="mini-btn" data-catalog-edit="' + esc(String(i.task.id)) + '">✏️ Edit</button>' +
      '<button type="button" class="mini-btn" data-catalog-snooze="' + esc(String(i.task.id)) + '">😴 Snooze</button></span></div>').join("")
    : '<div class="t-meta">No current instance can be edited here. Future planned tasks can be edited once they are created.</div>';

  const editEntry = catalogEditTarget(e);
  const orig = catalogSeriesOriginal(editEntry);
  const generated = catalogSeriesGenerated(editEntry);
  const seenOvGroups = new Set();
  const ovs = catalogDetailOverrides(e).sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")))
    .filter(r => {
      if (!r.catalogEditGroup) return true;
      if (seenOvGroups.has(r.catalogEditGroup)) return false;
      seenOvGroups.add(r.catalogEditGroup);
      return true;
    });
  const ovHtml = '<div class="card"><div class="catalog-series-actions">' +
    '<button type="button" class="mini-btn" data-catalog-series="series">✏️ Edit task</button>' +
    '<button type="button" class="mini-btn" data-catalog-series="time">🕒 Edit due time</button></div>' +
    '<div class="t-meta">Edit task changes the whole series, even when no instance is coming up soon. Edit due time changes the time for the whole series, or only for one person or one weekday.</div>' +
    (ovs.length ? '<div class="catalog-subtitle">Series changes</div>' + ovs.map(r => '<div class="catalog-edit-row"><span>' + esc(ovDescribe(r)) + '</span><button type="button" class="mini-btn" data-catalog-ov-remove="' + esc(String(r.id)) + '">Undo</button></div>').join("") : "") +
    '</div>' +
    (catalogEditor && catalogEditor.key === e.key ? catalogEditorHtml(editEntry, orig, generated) : "");
  return '<button type="button" class="mini-btn catalog-back" data-catalog-back="1">‹ Back to Catalog</button>' +
    ovHtml +
    '<div class="card catalog-detail"><div class="section-title"><span class="icon">' + getIcon(e.category) + '</span> ' + esc(e.title) + '</div>' +
    row("Repeats", esc(catalogCombinedRepeats(e).replace("Repeats: ", ""))) +
    row("Assigned to", '<div class="catalog-people">' + multiDetailPeople(e).map(catalogPersonHtml).join("") + '</div>') +
    row("Category", esc(e.category)) +
    row("Due time", timeText || "No set time") +
    row("Source", esc(srcText)) +
    row("Streak freeze", esc(freezeText)) +
    row("TV rewards", rewardText) +
    row("Active snoozes", snzText) +
    row("Streaks", streakText) +
    row("Created by", esc(catalogCreators(e).join(", "))) +
    '</div>' +
    (rotation ? '<div class="card">' + rotation + '</div>' : "") +
    '<div class="card"><div class="catalog-subtitle">Recent (last 14 days, including today)</div>' + listHtml(recent, "No recent instances.") +
    '<div class="catalog-subtitle">Upcoming</div>' + listHtml(upcoming, "No upcoming instances known.") + '</div>' +
    '<div class="card"><div class="catalog-subtitle">Edit or snooze an instance</div>' + editHtml + '</div>';
}
function catalogOpenInstance(id, snooze) {
  if (!canSeeCatalog()) return false;
  const task = tasks.find(t => String(t.id) === String(id));
  if (!task || !canModifyTask(task)) return false;
  openAddModal(task);
  if (snooze) {
    const s = document.getElementById("snoozeSection");
    if (s) { s.style.display = "block"; if (s.scrollIntoView) s.scrollIntoView({ block: "center" }); }
  }
  return true;
}
function bindCatalogEvents() {
  if (!canSeeCatalog()) return;
  const s = document.getElementById("catalogSearch");
  if (s) s.addEventListener("input", () => {
    catalogSearch = s.value;
    const pos = s.selectionStart;
    renderCatalog();
    const n = document.getElementById("catalogSearch");
    if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) {} }
  });
  const pf = document.getElementById("catalogPerson");
  if (pf) pf.onchange = () => { catalogPerson = pf.value; renderCatalog(); };
  const sf = document.getElementById("catalogSource");
  if (sf) sf.onchange = () => { catalogSource = sf.value; renderCatalog(); };
  content.querySelectorAll("[data-catalog-key]").forEach(b => { b.onclick = () => { if (!canSeeCatalog()) return; catalogSelectedKey = b.dataset.catalogKey; renderCatalog(); }; });
  content.querySelectorAll("[data-catalog-back]").forEach(b => { b.onclick = () => { catalogSelectedKey = null; catalogEditor = null; renderCatalog(); }; });
  content.querySelectorAll("[data-catalog-edit]").forEach(b => { b.onclick = () => catalogOpenInstance(b.dataset.catalogEdit, false); });
  content.querySelectorAll("[data-catalog-series]").forEach(b => { b.onclick = () => {
    if (!canSeeCatalog()) return;
    catalogEditor = { key: catalogSelectedKey, mode: b.dataset.catalogSeries };
    renderCatalog();
    const ed = document.getElementById("catalogEditor");
    if (ed && ed.scrollIntoView) ed.scrollIntoView({ block: "nearest" });
  }; });
  content.querySelectorAll("[data-catalog-ov-remove]").forEach(b => { b.onclick = () => catalogRemoveOverride(b.dataset.catalogOvRemove); });
  const roundSelect = document.getElementById("ovRound");
  if (roundSelect) roundSelect.onchange = () => {
    if (!canSeeCatalog() || !catalogEditor) return;
    catalogEditor.round = roundSelect.value;
    delete catalogEditor.day;
    renderCatalog();
  };
  const ovSave = document.getElementById("ovSave");
  if (ovSave) ovSave.onclick = () => { const e = catalogEntries().find(x => x.key === catalogSelectedKey); if (e) catalogSaveEditor(e); };
  const ovCancel = document.getElementById("ovCancel");
  if (ovCancel) ovCancel.onclick = () => { catalogEditor = null; renderCatalog(); };
  content.querySelectorAll("[data-catalog-snooze]").forEach(b => { b.onclick = () => catalogOpenInstance(b.dataset.catalogSnooze, true); });
}


// ===== v70: manual assignee selection with avatar dropdowns =====
const ASSIGNEE_PEOPLE = ["Josh", "Anne", "Ben", "Sarah", "Emma"];
function assigneeAvatarHtml(person, size) {
  if (person === "all" || person === "*") return '<span class="avatar-emoji person-dd-family" aria-hidden="true">👨‍👩‍👧‍👦</span>';
  if (!PEOPLE.includes(person)) return "";
  return getAvatarImgHtml(person, size || 26);
}
function assigneeLabel(selectId) {
  const sel = document.getElementById(selectId);
  if (!sel) return "";
  const o = Array.from(sel.options || []).find(x => x.value === sel.value);
  return o ? o.textContent : sel.value;
}
function assigneeDropdownHtml(id) {
  return '<div class="person-dd assignee-dd" data-assignee-dd="' + id + '">' +
    '<button type="button" class="person-dd-btn" id="' + id + 'AvatarBtn" aria-haspopup="listbox" aria-expanded="false" aria-label="' +
    (id === "catalogPerson" ? "Filter by person" : "Assigned to") + '">' +
    '<span class="person-dd-avatar" aria-hidden="true"></span><span class="person-dd-label"></span><span class="person-dd-chevron" aria-hidden="true">▾</span></button>' +
    '<div class="person-dd-menu" role="listbox" hidden></div></div>';
}
function closeAssigneeDropdowns(except) {
  document.querySelectorAll("[data-assignee-dd]").forEach(w => {
    if (w === except) return;
    const m = w.querySelector(".person-dd-menu"), b = w.querySelector(".person-dd-btn");
    if (m) m.hidden = true;
    if (b) b.setAttribute("aria-expanded", "false");
  });
}
function refreshAssigneeDropdown(id) {
  const sel = document.getElementById(id);
  const w = Array.from(document.querySelectorAll("[data-assignee-dd]")).find(x => x.dataset.assigneeDd === id);
  if (!sel || !w) return;
  const label = assigneeLabel(id);
  w.querySelector(".person-dd-btn .person-dd-avatar").innerHTML = assigneeAvatarHtml(sel.value, 26);
  w.querySelector(".person-dd-label").textContent = label;
  const b = w.querySelector(".person-dd-btn");
  b.setAttribute("aria-label", (id === "catalogPerson" ? "Filter by person: " : "Assigned to: ") + label);
  w.querySelector(".person-dd-menu").innerHTML = Array.from(sel.options || []).filter(o => !o.disabled && !o.hidden).map(o =>
    '<button type="button" class="person-dd-option" role="option" data-assignee-value="' + esc(o.value) + '" aria-selected="' + (o.value === sel.value ? "true" : "false") + '">' +
    '<span class="person-dd-avatar" aria-hidden="true">' + assigneeAvatarHtml(o.value, 30) + '</span><span class="person-dd-name">' + esc(o.textContent) +
    ((o.value === "Josh" || o.value === "Anne") ? " (Parent)" : "") + '</span></button>').join("");
}
function syncCatalogAssigneeDropdowns() {
  // The only parent-only pickers live inside the Catalog.
  document.querySelectorAll("[data-assignee-dd]").forEach(w => {
    const id = w.dataset.assigneeDd, sel = document.getElementById(id);
    if (!sel) return;
    const show = isParent();
    w.hidden = !show;
    sel.classList.toggle("assignee-native-hidden", show);
    if (show) refreshAssigneeDropdown(id);
  });
}
function syncTaskAssigneeDropdown() {
  const sel = document.getElementById("taskPerson");
  if (!sel || typeof sel.insertAdjacentHTML !== "function" || typeof sel.classList === "undefined") return;
  let w = Array.from(document.querySelectorAll("[data-assignee-dd]")).find(x => x.dataset.assigneeDd === "taskPerson");
  if (!w) {
    sel.insertAdjacentHTML("afterend", assigneeDropdownHtml("taskPerson"));
    w = Array.from(document.querySelectorAll("[data-assignee-dd]")).find(x => x.dataset.assigneeDd === "taskPerson");
  }
  if (!w) return;
  if (multiShowModal()) return;
  multiHideModal();
  const show = Boolean(isParent() && editingTaskId);
  const modalMenu = w.querySelector(".person-dd-menu");
  if (modalMenu) modalMenu.hidden = true;
  w.querySelector(".person-dd-btn").setAttribute("aria-expanded", "false");
  w.hidden = !show;
  sel.classList.toggle("assignee-native-hidden", show);
  if (show) refreshAssigneeDropdown("taskPerson");
}
function chooseAssignee(id, value) {
  if (!isParent() || (id !== "taskPerson" && !canSeeCatalog())) return false;
  if (id === "taskPerson") {
    const task = tasks.find(t => String(t.id) === String(editingTaskId));
    if (!task || !canModifyTask(task)) return false;
  }
  const sel = document.getElementById(id);
  if (!sel || !Array.from(sel.options).some(o => o.value === value && !o.disabled && !o.hidden)) return false;
  sel.value = value;
  closeAssigneeDropdowns(null);
  refreshAssigneeDropdown(id);
  if (id === "catalogPerson" && typeof sel.onchange === "function") sel.onchange();
  else {
    const b = document.getElementById(id + "AvatarBtn");
    if (b) b.focus();
  }
  return true;
}
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("click", e => {
    const target = e.target;
    if (!target || !target.closest) return;
    const w = target.closest("[data-assignee-dd]");
    if (!w) { closeAssigneeDropdowns(null); return; }
    const id = w.dataset.assigneeDd;
    if (!isParent() || (id !== "taskPerson" && !canSeeCatalog())) { closeAssigneeDropdowns(null); return; }
    const option = target.closest("[data-assignee-value]");
    if (option) { e.preventDefault(); chooseAssignee(id, option.dataset.assigneeValue); return; }
    const b = target.closest(".person-dd-btn");
    if (b) {
      e.preventDefault();
      const m = w.querySelector(".person-dd-menu");
      const opening = m.hidden;
      closeAssigneeDropdowns(w);
      if (opening) refreshAssigneeDropdown(id);
      m.hidden = !opening;
      b.setAttribute("aria-expanded", opening ? "true" : "false");
    }
  });
  document.addEventListener("keydown", e => {
    const target = e.target;
    const w = target && target.closest ? target.closest("[data-assignee-dd]") : null;
    if (!w) return;
    const m = w.querySelector(".person-dd-menu"), b = w.querySelector(".person-dd-btn");
    if (e.key === "Escape" && !m.hidden) {
      e.preventDefault(); e.stopPropagation();
      closeAssigneeDropdowns(null); b.focus(); return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!isParent()) return;
      e.preventDefault();
      closeAssigneeDropdowns(w);
      if (m.hidden) { refreshAssigneeDropdown(w.dataset.assigneeDd); m.hidden = false; b.setAttribute("aria-expanded", "true"); }
      const opts = Array.from(m.querySelectorAll("[data-assignee-value]"));
      if (!opts.length) return;
      const i = opts.indexOf(target);
      const n = i < 0 ? (e.key === "ArrowDown" ? 0 : opts.length - 1) : (i + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length;
      opts[n].focus();
    }
  });
}

// Manual per-instance assignments ride in the existing overrides list. They have no series title,
// so the existing pipeline ignores them; the app keeps this one instance assigned as the parent chose.
function manualAssigneeEdit(id) {
  return taskOverrides.overrides.find(r => r && r.assigneeEdit && !r.deleted && String(r.instanceId) === String(id)) || null;
}
function recordManualAssignee(task, before) {
  if (!isParent() || !task || !PEOPLE.includes(task.person)) return false;
  if (task.person === before) return false;
  const now = new Date().toISOString();
  const prev = manualAssigneeEdit(task.id);
  const rec = {
    id: "manual-assignee-" + String(task.id), assigneeEdit: true, instanceId: String(task.id),
    assignee: task.person,
    originalPeople: Array.from(new Set((prev && prev.originalPeople || []).concat([before]))).filter(Boolean),
    titleOriginal: task.seriesTitle || task.title, categoryOriginal: task.seriesCategory || task.category || "Chores",
    dueDate: String(task.dueDate || "").slice(0, 10), updatedAt: now, createdBy: currentUser
  };
  task.assignee = task.person;
  taskOverrides.overrides = taskOverrides.overrides.filter(r => !(r && r.id === rec.id));
  taskOverrides.overrides.push(rec);
  publishTaskOverrides();
  return true;
}
function isManualAssigneeCurrent(task, rec) {
  if (!rec) return false;
  if (ovIsAppSeries(task)) {
    const title = task.seriesTitle || task.title, category = task.seriesCategory || task.category || "Chores";
    const ds = String(task.dueDate || "").slice(0, 10);
    const later = taskOverrides.overrides.some(r => r && !r.deleted && r.title && r.setPerson &&
      String(r.updatedAt || "") > String(rec.updatedAt || "") &&
      (ovRuleMatches(r, title, category, rec.assignee, ds) ||
       (rec.originalPeople || []).some(p => ovRuleMatches(r, title, category, p, ds)) ||
       ovRuleMatches(r, title, category, task.person || task.assignee, ds)));
    if (later) return false;
  }
  return true;
}
function applyManualAssignees() {
  if (!Array.isArray(tasks) || typeof taskOverrides === "undefined") return false;
  const recs = taskOverrides.overrides.filter(r => r && r.assigneeEdit && !r.deleted);
  if (!recs.length) return false;
  const map = new Map(recs.map(r => [String(r.instanceId), r]));
  let changed = false;
  tasks.forEach(t => {
    if (!t || t.id == null || isTombstone(t)) return;
    const rec = map.get(String(t.id));
    if (!rec || !PEOPLE.includes(rec.assignee) || !isManualAssigneeCurrent(t, rec)) return;
    if (t.person !== rec.assignee || t.assignee !== rec.assignee) {
      t.person = rec.assignee;
      t.assignee = rec.assignee;
      changed = true;
    }
  });
  return changed;
}
function manualForecastRow(r, ds) {
  if (!Array.isArray(r) || typeof taskOverrides === "undefined") return r;
  const rec = taskOverrides.overrides.find(x => x && x.assigneeEdit && !x.deleted && x.dueDate === ds &&
    (x.originalPeople || []).includes(r[0]) &&
    catalogNorm(x.titleOriginal) === catalogNorm(r[1]));
  if (!rec) {
    // The forecast may already contain a renamed title/category.
    const live = (tasks || []).find(t => t && !isTombstone(t) && String(t.dueDate || "").slice(0, 10) === ds &&
      manualAssigneeEdit(t.id) && catalogNorm(t.title) === catalogNorm(r[1]) &&
      (manualAssigneeEdit(t.id).originalPeople || []).includes(r[0]));
    if (!live) return r;
    const c = r.slice(); c[0] = live.person; return c;
  }
  const task = (tasks || []).find(t => t && String(t.id) === String(rec.instanceId));
  if (!task || !isManualAssigneeCurrent(task, rec)) return r;
  if (catalogNorm(rec.categoryOriginal || "Chores") !== catalogNorm(r[2] || "Chores") &&
      catalogNorm(task.category || "Chores") !== catalogNorm(r[2] || "Chores")) return r;
  const c = r.slice(); c[0] = rec.assignee; return c;
}
function catalogPersonHtml(person) {
  return '<span class="catalog-person ' + personClass(person) + '"><span class="catalog-person-avatar" aria-hidden="true">' +
    assigneeAvatarHtml(person, 24) + '</span><span class="catalog-person-name">' + esc(person) + '</span></span>';
}
function catalogFilterPeople() {
  return ["Josh", "Anne", "Ben", "Sarah", "Emma"].concat(PEOPLE.filter(p => !ASSIGNEE_PEOPLE.includes(p)));
}
function catalogAppTargets(e) {
  return e.instances.filter(i => i.live && i.task && ovIsAppSeries(i.task)).map(i => i.task);
}
function catalogInitialAssignees(e) {
  const today = todayStr();
  const live = catalogAppTargets(e);
  const current = live.filter(t => !t.dueDate || String(t.dueDate).slice(0, 10) >= today);
  let use = current;
  if (!use.length && live.length) {
    use = live.slice().sort((a, b) => String(b.dueDate || "").localeCompare(String(a.dueDate || ""))).slice(0, 1);
  }
  return use.length ? Array.from(new Set(use.map(t => t.person || t.assignee))) : catalogEntryPeople(e);
}
function catalogGeneratedChoices(e) {
  const today = todayStr();
  const live = e.instances.filter(i => i.live && i.task && canModifyTask(i.task));
  const next = live.filter(i => !i.date || i.date >= today).sort((a, b) => (a.date || today).localeCompare(b.date || today));
  const past = live.filter(i => i.date && i.date < today).sort((a, b) => b.date.localeCompare(a.date));
  return next.concat(past).slice(0, 30);
}

// ===== v71: parents can assign any combination of family members, one task per person =====
let multiSeq = 0;
let multiLastStamp = "";
function multiStamp() {
  let n = Date.now();
  const prev = multiLastStamp ? Date.parse(multiLastStamp) : 0;
  if (prev && n <= prev) n = prev + 1;
  multiLastStamp = new Date(n).toISOString();
  return multiLastStamp;
}
function multiNewId() {
  let id;
  do {
    id = "multi-" + Date.now() + "-" + (++multiSeq) + "-" + Math.random().toString(36).slice(2, 8);
  } while (tasks.some(t => t && String(t.id) === id) || isDeletedId(id));
  return id;
}
function multiDone(t) { return Boolean(t && (t.done || t.completed)); }
function multiDate(t) { return String((t && t.dueDate) || "").slice(0, 10); }
function multiDay(t) { return multiDate(t) || todayStr(); }
function multiPerson(t) { return (t && (t.person || t.assignee)) || ""; }
function multiSameSeries(a, b) {
  if (catalogNorm(a.seriesTitle || a.title) !== catalogNorm(b.seriesTitle || b.title)) return false;
  if (catalogNorm(a.seriesCategory || a.category || "Chores") === catalogNorm(b.seriesCategory || b.category || "Chores")) return true;
  // A category change splits older and newer instances, but they are still one series.
  const titles = [a.title, a.seriesTitle || a.title, b.title, b.seriesTitle || b.title].map(catalogNorm);
  if (typeof taskOverrides === "undefined" || !taskOverrides) return false;
  const cats = new Set([a.seriesCategory || a.category || "Chores", a.category || "Chores", b.seriesCategory || b.category || "Chores", b.category || "Chores"].map(catalogNorm));
  return taskOverrides.overrides.some(r => r && !r.deleted && !r.multiEdit && r.title && r.setCategory &&
    titles.includes(catalogNorm(r.title)) &&
    (catalogNorm(r.category || "Chores") === catalogNorm(a.seriesCategory || a.category || "Chores") || catalogNorm(r.setCategory) === catalogNorm(a.seriesCategory || a.category || "Chores")) &&
    (catalogNorm(r.category || "Chores") === catalogNorm(b.seriesCategory || b.category || "Chores") || catalogNorm(r.setCategory) === catalogNorm(b.seriesCategory || b.category || "Chores")) && cats.size > 0);
}
function multiLive(t) { return Boolean(t && t.id != null && !isTombstone(t) && !isDeletedId(t.id) && !t.preview && t.source !== "preview"); }
function multiGenerated(t) {
  if (!ovIsAppSeries(t)) return true;
  return tasks.some(x => multiLive(x) && multiSameSeries(x, t) && !ovIsAppSeries(x));
}
function multiSameDay(a, b) { return multiDay(a) === multiDay(b); }
function multiExact(t, template, person) {
  return multiPerson(t) === person && multiSameDay(t, template) &&
    (catalogNorm(t.category || "Chores") === catalogNorm(template.category || "Chores") || multiSameSeries(t, template)) &&
    (catalogNorm(t.title) === catalogNorm(template.title) ||
     catalogNorm(t.seriesTitle || t.title) === catalogNorm(template.seriesTitle || template.title));
}
function multiGroup(anchor, wholeSeries) {
  if (!anchor) return [];
  const same = tasks.filter(t => multiLive(t) && multiSameSeries(anchor, t));
  if (wholeSeries && ovIsAppSeries(anchor)) {
    const today = todayStr();
    const app = same.filter(ovIsAppSeries);
    const current = app.filter(t => !multiDate(t) || multiDate(t) >= today);
    if (current.length) return current;
    return app.filter(t => multiSameDay(t, anchor));
  }
  return same.filter(t => multiSameDay(t, anchor));
}
function multiPeopleOf(group) {
  const set = new Set(group.map(multiPerson));
  return ASSIGNEE_PEOPLE.filter(p => set.has(p));
}
function multiSameList(a, b) {
  return ASSIGNEE_PEOPLE.filter(p => a.includes(p)).join("|") === ASSIGNEE_PEOPLE.filter(p => b.includes(p)).join("|");
}
function multiPickerHtml(id, selected, note) {
  if (!isParent()) return "";
  const initial = ASSIGNEE_PEOPLE.filter(p => selected.includes(p)).join(",");
  return '<div class="multi-assignees" id="' + id + 'Multi" data-multi="' + id + '" data-initial="' + esc(initial) + '" role="group" aria-label="Assigned to">' +
    '<div class="multi-assignee-label">Assigned to <small>Choose one or more</small></div><div class="multi-assignee-options">' +
    ASSIGNEE_PEOPLE.map(p => '<label class="multi-assignee"><input type="checkbox" value="' + p + '"' + (selected.includes(p) ? " checked" : "") + '>' +
      '<span class="multi-assignee-avatar" aria-hidden="true">' + assigneeAvatarHtml(p, 26) + '</span><span>' + p + '</span></label>').join("") +
    '</div>' + (note ? '<div class="multi-assignee-note">' + esc(note) + '</div>' : "") + '</div>';
}
function multiRead(id) {
  const w = document.getElementById(id + "Multi");
  if (!w) return null;
  return Array.from(w.querySelectorAll("input:checked")).map(x => x.value).filter(p => ASSIGNEE_PEOPLE.includes(p));
}
function multiInitial(id) {
  const w = document.getElementById(id + "Multi");
  return w && w.dataset.initial ? w.dataset.initial.split(",") : [];
}
function multiChanged(id) {
  const now = multiRead(id);
  return now !== null && !multiSameList(now, multiInitial(id));
}
function multiValidate(id) {
  const v = multiRead(id);
  if (v !== null && !v.length) { alert("Please choose at least one person"); return false; }
  return true;
}
function multiTombstone(t) {
  deletedTasks[String(t.id)] = {
    id: t.id, deleted: true, updatedAt: new Date().toISOString(), source: t.source,
    title: t.title, person: multiPerson(t), dueDate: t.dueDate || ""
  };
}
function multiCopy(template, person, app) {
  const c = JSON.parse(JSON.stringify(template));
  c.id = multiNewId();
  c.person = person;
  c.assignee = person;
  c.done = false;
  c.completed = false;
  c.freezeAwarded = false;
  delete c.completedAt;
  delete c.completedBy;
  delete c.deleted;
  delete c.pendingAlexa;
  c.multiCopy = true;
  c.updatedAt = new Date().toISOString();
  if (app) {
    // Manual app tasks stay in Family Hub and are never sent to Alexa.
    c.source = "app";
    delete c.hubOnly;
    if (!c.createdBy) c.createdBy = currentUser;
  } else {
    c.source = "hub";
    c.hubOnly = true;
    c.createdBy = currentUser;
    delete c.tvAutoCreated;
    delete c.tvRewardId;
    delete c.alexaTime;
    delete c.alexaId;
  }
  if (isKidCreatedTask(c)) c.earnsFreeze = false;
  return c;
}

function multiApplySelection(anchor, group, selected, wholeSeries) {
  if (!isParent() || !anchor) return false;
  selected = ASSIGNEE_PEOPLE.filter(p => selected.includes(p));
  if (!selected.length) return false;
  const app = Boolean(wholeSeries && ovIsAppSeries(anchor));
  const days = new Map();
  group.forEach(t => {
    const d = multiDay(t);
    if (!days.has(d)) days.set(d, []);
    days.get(d).push(t);
  });
  if (!days.size) days.set(multiDay(anchor), []);

  // If the edited task itself was retitled, keep grouping tied to the original captured group.
  const rec = {
    id: "multi-edit-" + multiNewId(),
    multiEdit: true,
    updatedAt: multiStamp(),
    createdBy: currentUser,
    keep: {},
    removed: [],
    removedRows: [],
    copies: []
  };
  days.forEach((list, day) => {
    let template = list.find(t => String(t.id) === String(anchor.id)) || list.find(t => !multiDone(t)) || list[0] || anchor;
    // Use the saved edits from the anchor when it is the same series; otherwise use this day's task.
    if (String(template.id) !== String(anchor.id) && app) {
      template = Object.assign({}, template);
    }
    const sourceTemplate = (app || multiSameDay(anchor, template)) ? anchor : template;
    const copyBase = Object.assign({}, template);
    ["title", "category", "seriesTitle", "seriesCategory", "dueTime", "days", "repeating", "earnsFreeze"].forEach(k => {
      if (app || multiSameDay(anchor, template)) {
        if (sourceTemplate[k] !== undefined) copyBase[k] = sourceTemplate[k];
      }
    });
    if (!multiDate(template)) {
      if (template.dueDate) copyBase.dueDate = template.dueDate; else delete copyBase.dueDate;
    } else copyBase.dueDate = template.dueDate;

    list.forEach(t => {
      const p = multiPerson(t);
      if (!selected.includes(p) && !multiDone(t)) {
        multiTombstone(t);
        rec.removed.push(String(t.id));
        rec.removedRows.push({
          person: p, date: day, title: t.title, originalTitle: t.seriesTitle || t.title,
          category: t.category || "Chores", originalCategory: t.seriesCategory || t.category || "Chores"
        });
        const legacy = manualAssigneeEdit(t.id);
        if (legacy) (legacy.originalPeople || []).forEach(op => {
          if (op !== p && !selected.includes(op)) rec.removedRows.push({
            person: op, date: day, title: t.title, originalTitle: t.seriesTitle || t.title,
            category: t.category || "Chores", originalCategory: t.seriesCategory || t.category || "Chores"
          });
        });
      } else {
        rec.keep[String(t.id)] = p;
      }
    });
    tasks = tasks.filter(t => !(t && rec.removed.includes(String(t.id)) && !multiDone(t)));

    selected.forEach(p => {
      const existing = tasks.find(t => multiLive(t) && multiExact(t, copyBase, p));
      const inGroup = list.find(t => multiLive(t) && multiPerson(t) === p);
      if (existing || inGroup) {
        const found = existing || inGroup;
        rec.keep[String(found.id)] = p;
        return;
      }
      const c = multiCopy(copyBase, p, app);
      tasks.push(c);
      rememberFlags(c);
      rec.copies.push(JSON.parse(JSON.stringify(c)));
      rec.keep[String(c.id)] = p;
    });
  });
  taskOverrides.overrides.push(rec);
  dropDeletedTasks();
  updateStreaks();
  save();
  lastLocalEditAt = Date.now();
  publishTaskOverrides();
  publishTasksToMqtt();
  return true;
}

function multiRules() {
  if (typeof taskOverrides === "undefined" || !taskOverrides) return [];
  return taskOverrides.overrides.filter(r => r && r.multiEdit && !r.deleted)
    .sort((a, b) => String(a.updatedAt || "").localeCompare(String(b.updatedAt || "")));
}
function applyMultiAssignees() {
  if (!Array.isArray(tasks)) return false;
  const rules = multiRules();
  if (!rules.length) return false;
  const latest = new Map();
  rules.forEach(r => {
    Object.keys(r.keep || {}).forEach(id => latest.set(id, { removed: false, person: r.keep[id] }));
    (r.removed || []).forEach(id => latest.set(String(id), { removed: true }));
    (r.copies || []).forEach(c => latest.set(String(c.id), { removed: false, person: multiPerson(c), copy: c, rule: r }));
  });
  // Removed tasks copied later in the same rule can't happen, but later rules take precedence above.
  let changed = false;
  const byId = new Map(tasks.filter(t => t && t.id != null).map(t => [String(t.id), t]));
  const drop = new Set();
  latest.forEach((state, id) => {
    const t = byId.get(id);
    if (state.removed) {
      if (t && !multiDone(t)) { multiTombstone(t); drop.add(id); }
      return;
    }
    if (t) {
      if (!multiDone(t) && PEOPLE.includes(state.person) && (t.person !== state.person || t.assignee !== state.person)) {
        t.person = state.person;
        t.assignee = state.person;
        changed = true;
      }
      return;
    }
    if (!state.copy || isDeletedId(id)) return;
    const c = state.copy;
    const d = multiDate(c);
    if (d && d < addDaysStr(todayStr(), -1)) return;
    if (tasks.some(x => multiLive(x) && multiExact(x, c, multiPerson(c)))) return;
    const restored = JSON.parse(JSON.stringify(c));
    tasks.push(restored);
    byId.set(id, restored);
    changed = true;
  });
  if (drop.size) {
    tasks = tasks.filter(t => !(t && drop.has(String(t.id)) && !multiDone(t)));
    try { localStorage.setItem(DELETED_TASKS_KEY, JSON.stringify(deletedTasks)); } catch (e) {}
    changed = true;
  }
  return changed;
}
function multiForecastRemoved(row, ds) {
  if (!Array.isArray(row)) return false;
  const rules = multiRules();
  let removed = false;
  rules.forEach(r => {
    (r.removedRows || []).forEach(x => {
      if (x.date !== ds || x.person !== row[0]) return;
      const titleMatch = catalogNorm(row[1]) === catalogNorm(x.title) || catalogNorm(row[1]) === catalogNorm(x.originalTitle);
      const catMatch = catalogNorm(row[2] || "Chores") === catalogNorm(x.category) || catalogNorm(row[2] || "Chores") === catalogNorm(x.originalCategory);
      if (titleMatch && catMatch) removed = true;
    });
    // A later edit may have added this person back.
    (r.copies || []).forEach(c => {
      if (multiDay(c) === ds && multiPerson(c) === row[0] &&
          (catalogNorm(c.title) === catalogNorm(row[1]) || catalogNorm(c.seriesTitle || c.title) === catalogNorm(row[1]))) removed = false;
    });
    Object.keys(r.keep || {}).forEach(id => {
      if (r.keep[id] !== row[0]) return;
      const t = tasks.find(x => x && String(x.id) === id);
      if (t && multiDay(t) === ds && (catalogNorm(t.title) === catalogNorm(row[1]) || catalogNorm(t.seriesTitle || t.title) === catalogNorm(row[1]))) removed = false;
    });
  });
  return removed;
}

function multiDetailPeople(e) {
  const hasMulti = multiRules().length > 0 || e.instances.some(i => i.task && i.task.multiCopy);
  if (!hasMulti) return catalogEntryPeople(e);
  const orig = catalogSeriesOriginal(e);
  const related = multiRules().some(r => (r.copies || []).concat([]).some(c => catalogKey(c.seriesTitle || c.title, c.seriesCategory || c.category || "Chores") === e.key) ||
    (r.removedRows || []).some(x => catalogKey(x.originalTitle, x.originalCategory) === e.key));
  if (!related) return catalogEntryPeople(e);
  const today = todayStr();
  const current = e.instances.filter(i => !i.date || i.date >= today);
  if (!current.length) return catalogEntryPeople(e);
  return catalogEntryPeople({ instances: current });
}
function multiCatalogDays(e) {
  const choices = catalogGeneratedChoices(e);
  const seen = new Set();
  return choices.filter(i => {
    const d = multiDay(i.task);
    if (seen.has(d)) return false;
    seen.add(d);
    return true;
  });
}
function multiCatalogDay(e) {
  const days = multiCatalogDays(e);
  if (!days.length) return "";
  if (catalogEditor && catalogEditor.key === e.key && catalogEditor.day && days.some(i => multiDay(i.task) === catalogEditor.day)) return catalogEditor.day;
  return multiDay(days[0].task);
}
function multiAppGroup(e) {
  const targets = catalogAppTargets(e);
  if (!targets.length) return null;
  const today = todayStr();
  const anchor = targets.find(t => !multiDate(t) || multiDate(t) >= today) ||
    targets.slice().sort((a, b) => multiDate(b).localeCompare(multiDate(a)))[0];
  return { anchor, group: multiGroup(anchor, true) };
}
function multiShowModal() {
  const sel = document.getElementById("taskPerson");
  if (!sel || typeof sel.insertAdjacentHTML !== "function") return false;
  const old = document.getElementById("taskPersonMulti");
  if (old && typeof old.remove === "function") old.remove();
  if (!isParent()) return false;
  const task = editingTaskId ? tasks.find(t => String(t.id) === String(editingTaskId)) : null;
  let selected = PEOPLE.includes(sel.value) ? [sel.value] : [];
  let note = "Each person gets their own copy of the task.";
  if (task) {
    const whole = !multiGenerated(task);
    selected = multiPeopleOf(multiGroup(task, whole));
    if (!selected.length && PEOPLE.includes(multiPerson(task))) selected = [multiPerson(task)];
    note = (whole ? "Assignment changes apply to the whole series." : "Assignment changes apply to this task on this day.") +
      " Unchecking someone removes their unfinished copy; completed tasks are kept.";
  }
  sel.insertAdjacentHTML("afterend", multiPickerHtml("taskPerson", selected, note));
  sel.classList.add("assignee-native-hidden");
  const w = document.getElementById("taskPersonMulti");
  w.dataset.mirror = sel.value;
  const legacy = Array.from(document.querySelectorAll('[data-assignee-dd="taskPerson"]'))[0];
  if (legacy) legacy.hidden = true;
  return true;
}
function multiHideModal() {
  const w = document.getElementById("taskPersonMulti");
  if (w && typeof w.remove === "function") w.remove();
  const sel = document.getElementById("taskPerson");
  if (sel && sel.classList) sel.classList.remove("assignee-native-hidden");
}
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("change", e => {
    const t = e.target;
    if (!t || !t.closest) return;
    const w = t.closest('[data-multi="taskPerson"]');
    if (w) {
      if (!isParent()) return;
      const sel = document.getElementById("taskPerson");
      const vals = multiRead("taskPerson") || [];
      const editing = editingTaskId ? tasks.find(x => String(x.id) === String(editingTaskId)) : null;
      const current = editing ? multiPerson(editing) : sel.value;
      sel.value = vals.includes(current) ? current : (vals[0] || current || "");
      w.dataset.mirror = sel.value;
    }
    if (t.id === "ovGenInstance" && isParent()) {
      const selectedEntry = catalogEntries().find(x => x.key === catalogSelectedKey);
      const e2 = selectedEntry && catalogEditTarget(selectedEntry);
      const anchor = e2 && catalogGeneratedChoices(e2).map(i => i.task).find(x => String(x.id) === String(t.value));
      const old = document.getElementById("ovGenAssigneeMulti");
      if (anchor && old) {
        catalogEditor.day = multiDay(anchor);
        old.insertAdjacentHTML("afterend", multiPickerHtml("ovGenAssignee", multiPeopleOf(multiGroup(anchor, false)),
          "Only this day changes. Added copies stay in Family Hub and never go to Alexa."));
        old.remove();
      }
    }
  });
}

function multiSaveNewTasks(selected) {
  const title = document.getElementById("taskTitle").value.trim();
  const category = document.getElementById("taskCategory").value;
  const dueTime = document.getElementById("taskDue").value;
  const days = Array.from(document.querySelectorAll("#dayCheckboxes input:checked")).map(cb => +cb.value);
  const repeating = document.querySelector('input[name="repeat"]:checked').value === "repeating";
  const earnsFreeze = Boolean(isParent() && document.getElementById("taskEarnsFreeze") && document.getElementById("taskEarnsFreeze").checked);
  selected.forEach((person, index) => {
    const template = { title, category, dueDate: todayStr() };
    if (tasks.some(t => multiLive(t) && multiExact(t, template, person))) return;
    const viaAlexa = Boolean(KID_NAMES.includes(person) && (mqttIsLive() || flespiToken || (gasWebhookUrl && gasWebhookSecret)));
    const newTask = {
      id: multiNewId(), title, category, person, assignee: person, done: false,
      source: viaAlexa ? "alexa" : "app", dueTime, days: days.slice(), repeating,
      dueDate: todayStr(), earnsFreeze, freezeAwarded: false
    };
    if (newTask.source === "app") newTask.createdBy = currentUser;
    rememberFlags(newTask);
    tasks.push(newTask);
    if (viaAlexa) {
      publishPendingAlexaAction("add", newTask, false);
      syncChoreToAlexa("added", newTask.title, person);
    } else {
      newTask.updatedAt = new Date().toISOString();
    }
  });
  lastLocalEditAt = Date.now();
  publishTasksToMqtt();
  save();
  closeAddModal();
  const tabMap = { "Hygiene": "hygiene", "School Prep": "school", "Homework": "homework", "Chores": "chores" };
  if (tabMap[category]) switchToTab(tabMap[category]); else render();
}


function catalogSaveEditor(e) {
  if (!canSeeCatalog() || !catalogEditor) return false;
  e = catalogEditTarget(e, true);
  if (catalogEditor.mode !== "series") return catalogSaveEditorV70(e);
  const generated = catalogSeriesGenerated(e);
  const id = generated ? "ovGenAssignee" : "ovAssignee";
  const picker = document.getElementById(id + "Multi");
  if (!picker) return catalogSaveEditorV70(e);
  if (!multiValidate(id)) return false;
  const selected = multiRead(id);
  const changed = multiChanged(id);
  let anchor = null, group = [];
  if (changed) {
    if (generated) {
      const gi = document.getElementById("ovGenInstance");
      anchor = gi ? tasks.find(t => String(t.id) === String(gi.value)) : null;
      group = multiGroup(anchor, false);
    } else {
      const g = multiAppGroup(e);
      if (g) { anchor = g.anchor; group = g.group; }
    }
  }
  const old = document.getElementById(id);
  if (old) old.value = generated ? "" : (old.dataset.initial || "");
  const result = catalogSaveEditorV70(e);
  if (!result) return result;
  if (changed && anchor) {
    multiApplySelection(anchor, group.filter(t => tasks.includes(t)), selected, !generated);
    renderCatalog();
  }
  return result;
}

function saveNewTask() {
  if (!canOpenAddTask()) return;
  const picker = document.getElementById("taskPersonMulti");
  const sel = document.getElementById("taskPerson");
  if (!isParent() || !picker || !sel) return saveNewTaskV70();
  // Preserve compatibility with code that sets the underlying select directly.
  if (sel.value !== picker.dataset.mirror) return saveNewTaskV70();
  if (!document.getElementById("taskTitle").value.trim()) return saveNewTaskV70();
  if (!multiValidate("taskPerson")) return;
  const selected = multiRead("taskPerson");
  if (!editingTaskId) {
    if (selected.length === 1) {
      sel.value = selected[0];
      return saveNewTaskV70();
    }
    return multiSaveNewTasks(selected);
  }
  const task = tasks.find(t => String(t.id) === String(editingTaskId));
  if (!task || !canModifyTask(task)) return saveNewTaskV70();
  const whole = !multiGenerated(task);
  const group = multiGroup(task, whole);
  const changed = multiChanged("taskPerson");
  sel.value = multiPerson(task);
  const before = task.updatedAt;
  const result = saveNewTaskV70();
  if (addModal.style.display === "none" && changed) {
    if (!group.includes(task)) group.push(task);
    multiApplySelection(task, group, selected, whole);
    render();
  }
  return result;
}

// ===== v69: parent Catalog series edits (durable overrides) =====
// Retained on family/hub/task_overrides. Rules match a series by its ORIGINAL title + category,
// optionally limited to one person and/or one weekday. The pipeline (task_overrides.py) applies
// the same rules on every sync, so regenerated tasks keep the parent's changes.
const TASK_OVERRIDES_TOPIC = "family/hub/task_overrides";
const TASK_OVERRIDES_KEY = "family_hub_task_overrides_v1";
let taskOverrides = loadTaskOverridesLocal();
let taskOverridesSynced = false;
let catalogEditor = null; // { key, mode: "series" | "time" } while the Catalog editor is open

function loadTaskOverridesLocal() {
  try {
    const d = JSON.parse(localStorage.getItem(TASK_OVERRIDES_KEY) || "null");
    if (d && typeof d === "object") return { overrides: Array.isArray(d.overrides) ? d.overrides : [], instanceEdits: Array.isArray(d.instanceEdits) ? d.instanceEdits : [] };
  } catch (e) {}
  return { overrides: [], instanceEdits: [] };
}
function saveTaskOverridesLocal() {
  try { localStorage.setItem(TASK_OVERRIDES_KEY, JSON.stringify(taskOverrides)); } catch (e) {}
}
function ovMergeList(local, incoming) {
  const map = new Map();
  (local || []).forEach(r => { if (r && r.id != null) map.set(String(r.id), r); });
  let changed = false;
  (incoming || []).forEach(r => {
    if (!r || r.id == null) return;
    const prev = map.get(String(r.id));
    if (!prev || String(r.updatedAt || "") > String(prev.updatedAt || "")) { map.set(String(r.id), r); changed = true; }
  });
  return { list: Array.from(map.values()), changed };
}
function handleTaskOverridesPayload(text) {
  taskOverridesSynced = true;
  let data;
  try { data = JSON.parse(text); } catch (e) { return; }
  if (!data || typeof data !== "object") return;
  const a = ovMergeList(taskOverrides.overrides, data.overrides);
  const b = ovMergeList(taskOverrides.instanceEdits, data.instanceEdits);
  if (a.changed || b.changed) {
    taskOverrides = { overrides: a.list, instanceEdits: b.list };
    saveTaskOverridesLocal();
  }
  const changed = applyTaskOverrides();
  if (changed) save();
  if (currentUser) render();
}
function publishTaskOverrides() {
  saveTaskOverridesLocal();
  if (!mqttIsLive()) return false;
  try {
    mqttClient.publish(TASK_OVERRIDES_TOPIC, JSON.stringify({ v: 1, updatedAt: new Date().toISOString(), overrides: taskOverrides.overrides, instanceEdits: taskOverrides.instanceEdits }), { qos: 1, retain: true });
    return true;
  } catch (e) { return false; }
}
function ovDow(ds) { return new Date(ds + "T12:00:00").getDay(); }
function ovRuleMatches(r, title, category, person, ds) {
  if (catalogNorm(r.title) !== catalogNorm(title)) return false;
  if (catalogNorm(r.category || "Chores") !== catalogNorm(category || "Chores")) return false;
  const rp = r.person || "*";
  if (rp !== "*" && rp !== person) return false;
  if (r.weekday !== null && r.weekday !== undefined && r.weekday !== "" && ds && ovDow(ds) !== Number(r.weekday)) return false;
  return true;
}
function ovSpecificity(r) { return ((r.person || "*") !== "*" ? 1 : 0) + (r.weekday !== null && r.weekday !== undefined && r.weekday !== "" ? 1 : 0); }
function resolveTaskOverride(title, category, person, ds, taskId) {
  const rules = taskOverrides.overrides.filter(r => r && !r.deleted && r.title && ovRuleMatches(r, title, category, person, ds))
    .sort((a, b) => String(a.updatedAt || "").localeCompare(String(b.updatedAt || "")) || ovSpecificity(a) - ovSpecificity(b));
  const out = {};
  let dueStamp = null;
  rules.forEach(r => {
    ["dueTime", "setTitle", "setCategory", "earnsFreeze", "setPerson", "days", "repeating"].forEach(k => { if (r[k] !== undefined && r[k] !== null) out[k] = r[k]; });
    if (r.dueTime !== undefined && r.dueTime !== null) dueStamp = String(r.updatedAt || "");
  });
  if (taskId != null) {
    const ie = taskOverrides.instanceEdits.find(e => e && !e.deleted && String(e.id) === String(taskId));
    if (ie && (dueStamp === null || String(ie.updatedAt || "") > dueStamp)) out.dueTime = ie.dueTime;
  }
  return { out, any: Object.keys(out).length > 0 };
}
function ovIsAppSeries(t) { return t && t.source === "app" && !t.tvAutoCreated && !isHubTask(t); }
// Apply overrides to the live task list. Returns true if anything changed.
function applyTaskOverrides() {
  const seriesChanged = applySeriesTaskOverrides();
  const manualChanged = applyManualAssignees();
  const multiChanged = applyMultiAssignees();
  return seriesChanged || manualChanged || multiChanged;
}
function applySeriesTaskOverrides() {
  if (!Array.isArray(tasks)) return false;
  const today = todayStr();
  let changed = false;
  tasks.forEach(t => {
    if (!t || isTombstone(t) || t.id == null) return;
    const ds = String(t.dueDate || "").slice(0, 10);
    if (ds && ds < today) return;
    const title = t.seriesTitle || t.title;
    const category = t.seriesCategory || t.category || "Chores";
    const person = t.person || t.assignee;
    const res = resolveTaskOverride(title, category, person, ds, t.id);
    const o = res.out;
    const set = (k, v) => { if (t[k] !== v) { t[k] = v; changed = true; } };
    if (!res.any) {
      // Override removed: put back what the task had before.
      if (t.seriesTitle) { set("title", t.seriesTitle); delete t.seriesTitle; changed = true; }
      if (t.seriesCategory) { set("category", t.seriesCategory); delete t.seriesCategory; changed = true; }
      if ("baseDueTime" in t) { set("dueTime", t.baseDueTime); delete t.baseDueTime; changed = true; }
      return;
    }
    if (o.dueTime !== undefined) {
      if (!("baseDueTime" in t)) t.baseDueTime = t.dueTime == null ? null : t.dueTime;
      set("dueTime", o.dueTime || null);
    } else if ("baseDueTime" in t) { set("dueTime", t.baseDueTime); delete t.baseDueTime; changed = true; }
    if (o.setTitle && catalogNorm(o.setTitle) !== catalogNorm(title)) {
      if (!t.seriesTitle) t.seriesTitle = title;
      set("title", o.setTitle);
    } else if (t.seriesTitle) { set("title", t.seriesTitle); delete t.seriesTitle; changed = true; }
    if (o.setCategory && o.setCategory !== category) {
      if (!t.seriesCategory) t.seriesCategory = category;
      set("category", o.setCategory);
    } else if (t.seriesCategory) { set("category", t.seriesCategory); delete t.seriesCategory; changed = true; }
    if (o.earnsFreeze !== undefined && !isKidCreatedTask(t)) set("earnsFreeze", Boolean(o.earnsFreeze));
    if (o.setPerson && ovIsAppSeries(t)) { set("person", o.setPerson); set("assignee", o.setPerson); }
    if (ovIsAppSeries(t) && !multiDone(t)) {
      if (Array.isArray(o.days)) { if (JSON.stringify(t.days || []) !== JSON.stringify(o.days)) { t.days = o.days.map(Number); changed = true; } }
      if (o.repeating !== undefined) set("repeating", Boolean(o.repeating));
    }
  });
  return changed;
}
function ovForecastRow(r, ds) {
  const res = resolveTaskOverride(r[1], r[2], r[0], ds, null);
  if (!res.any) return r;
  const c = r.slice();
  if (res.out.dueTime !== undefined) c[3] = res.out.dueTime || null;
  if (res.out.setTitle) c[1] = res.out.setTitle;
  if (res.out.setCategory) c[2] = res.out.setCategory;
  return c;
}
function seriesOverridesFor(title, category) {
  return taskOverrides.overrides.filter(r => r && !r.deleted && catalogNorm(r.title) === catalogNorm(title) && catalogNorm(r.category || "Chores") === catalogNorm(category || "Chores"));
}
function catalogSeriesGenerated(e) {
  const src = catalogEntrySources(e);
  return src.includes("alexa") || src.includes("hub") || e.instances.some(i => i.tvAutoCreated || i.origin === "forecast");
}
function catalogSeriesOriginal(e) {
  const i = e.instances.find(x => x.seriesTitle || x.seriesCategory) || null;
  return { title: e.origTitle || e.title, category: e.origCategory || e.category };
}
const OV_DOW_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function ovScopeLabel(r) {
  const bits = [];
  if ((r.person || "*") !== "*") bits.push(r.person + " only");
  if (r.weekday !== null && r.weekday !== undefined && r.weekday !== "") bits.push(OV_DOW_NAMES[Number(r.weekday)] + "s only");
  return bits.length ? bits.join(", ") : "everyone, every day";
}
function ovDescribe(r) {
  const bits = [];
  if (r.dueTime !== undefined && r.dueTime !== null) bits.push("due " + (r.dueTime ? catalogTime(r.dueTime) : "no set time"));
  if (r.setTitle) bits.push("renamed to “" + r.setTitle + "”");
  if (r.setCategory) bits.push("category " + r.setCategory);
  if (r.earnsFreeze !== undefined && r.earnsFreeze !== null) bits.push(r.earnsFreeze ? "extra chore (earns a freeze)" : "counts toward streaks");
  if (r.setPerson) bits.push("assigned to " + r.setPerson);
  if (r.repeating === false) bits.push("one-time");
  else if (Array.isArray(r.days)) bits.push("repeats " + formatDays(r.days));
  return bits.join("; ") + " · " + ovScopeLabel(r);
}
function catalogEditorHtml(e, orig, generated) {
  const mode = catalogEditor.mode;
  const people = ["Josh", "Anne", "Ben", "Sarah", "Emma"];
  const cur = e.catalogParts ? catalogEffectiveRules({ origTitle: orig.title, origCategory: orig.category }) :
    seriesOverridesFor(orig.title, orig.category).sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")))[0] || {};
  const sample = e.instances.find(i => i.task && (!i.date || i.date >= todayStr())) || e.instances.find(i => i.task) || e.instances[0] || {};
  const liveTask = sample.task || {};
  const timeVal = cur.dueTime || e.instances.map(i => i.dueTime).find(Boolean) || "";
  const opt = (v, label, sel) => '<option value="' + esc(String(v)) + '"' + (String(sel) === String(v) ? " selected" : "") + '>' + esc(label) + '</option>';
  const appInstances = catalogAppTargets(e);
  const currentApp = appInstances.filter(t => !t.dueDate || String(t.dueDate).slice(0, 10) >= todayStr());
  const appSample = currentApp[0] || appInstances.slice().sort((a, b) => String(b.dueDate || "").localeCompare(String(a.dueDate || "")))[0] || liveTask;
  const days = Array.isArray(appSample.days) ? appSample.days.map(Number) : (Array.isArray(cur.days) ? cur.days : (Array.isArray(liveTask.days) ? liveTask.days.map(Number) : []));
  const repeating = ovIsAppSeries(appSample) && typeof appSample.repeating === "boolean" ? appSample.repeating :
    (cur.repeating !== undefined ? cur.repeating : liveTask.repeating !== false);
  let h = '<div class="card catalog-editor" id="catalogEditor"><div class="catalog-subtitle">' + (mode === "time" ? "Edit due time for the whole series" : "Edit task series") + '</div>';
  const fullEntry = catalogEntries().find(x => x.key === e.key);
  if (fullEntry && catalogHasRounds(fullEntry)) {
    const round = catalogRound(orig.title);
    h += '<label class="catalog-field">Round to edit<select id="ovRound">' + opt("regular", "Regular round", round) + opt("morning", "Morning round", round) + '</select></label>';
  }
  h += '<div class="t-meta" style="margin-bottom:8px">Changes apply to every current, future and planned instance of “' + esc(e.title) + '” (' + esc(e.category) + '), and stay in place through the daily syncs.</div>';
  if (mode !== "time") {
    h += '<label class="catalog-field">Title<input id="ovTitle" type="text" value="' + esc(cur.setTitle || e.title) + '"></label>';
    h += '<label class="catalog-field">Category<select id="ovCategory">' + ["Hygiene", "School Prep", "Homework", "Chores"].map(c => opt(c, c, cur.setCategory || e.category)).join("") + '</select></label>';
  }
  h += '<label class="catalog-field">Due time<input id="ovDue" type="time" value="' + esc(timeVal || "") + '"></label>';
  h += '<label class="catalog-field">Apply the due time to<select id="ovPerson">' + opt("*", "Everyone", "*") + Array.from(new Set(catalogEntryPeople(e).concat(["Josh", "Anne"]))).map(p => opt(p, p + " only", "*")).join("") + '</select></label>';
  h += '<label class="catalog-field">On<select id="ovWeekday">' + opt("", "Every day", "") + OV_DOW_NAMES.map((d, i) => opt(i, d + "s only", "")).join("") + '</select></label>';
  if (mode !== "time") {
    const freeze = cur.earnsFreeze !== undefined && cur.earnsFreeze !== null ? cur.earnsFreeze : Boolean(sample.earnsFreeze);
    h += '<label class="catalog-check"><input id="ovFreeze" type="checkbox"' + (freeze ? " checked" : "") + '> Extra chore: earns a Streak Freeze and does not count toward streaks</label>';
    if (!generated) {
      const currentAssignees = catalogInitialAssignees(e);
      const who = currentAssignees.length === 1 ? currentAssignees[0] : currentAssignees.length > 1 ? "" : (cur.setPerson || "Josh");
      h += '<div class="catalog-field"><span class="catalog-field-name" hidden>Assigned to</span>' + multiPickerHtml("ovAssignee", currentAssignees, "Applies to the whole series. Unchecking someone removes their unfinished copies; completed tasks are kept.") + '<select id="ovAssignee" class="assignee-native-hidden" data-initial="' + esc(who) + '" aria-label="Assigned to">' +
        (currentAssignees.length > 1 ? opt("", "Keep current assignments", who) : "") + people.map(p => opt(p, p, who)).join("") + '</select></div>';
      h += '<label class="catalog-field">Repeat<select id="ovRepeat" data-initial="' + (repeating ? "repeating" : "once") + '" data-days="' + esc(Array.from(new Set(days)).sort().join(",")) + '">' + opt("repeating", "Repeats", repeating ? "repeating" : "once") + opt("once", "One-time", repeating ? "repeating" : "once") + '</select></label>';
      h += '<div class="catalog-days" id="ovDays">' + OV_DOW_NAMES.map((d, i) => '<label class="catalog-check"><input type="checkbox" value="' + i + '"' + (days.includes(i) ? " checked" : "") + '> ' + d.slice(0, 3) + '</label>').join("") + '</div>';
    } else {
      const choices = multiCatalogDays(e);
      if (choices.length) {
        const chosenDay = multiCatalogDay(e);
        const chosen = choices.find(i => multiDay(i.task) === chosenDay) || choices[0];
        const dayPeople = multiPeopleOf(multiGroup(chosen.task, false));
        h += '<div class="catalog-field"><label for="ovGenInstance" class="catalog-field-name">Day to change</label>' +
          '<select id="ovGenInstance">' + choices.map(i => {
            const d = multiDay(i.task);
            const who = multiPeopleOf(multiGroup(i.task, false)).join(", ");
            return '<option value="' + esc(String(i.task.id)) + '"' + (d === chosenDay ? " selected" : "") + '>' +
              esc((d === todayStr() ? "Today" : catalogShortDate(d)) + " · " + who) + '</option>';
          }).join("") + '</select>' +
          multiPickerHtml("ovGenAssignee", dayPeople, "Only this day changes. Added copies stay in Family Hub and never go to Alexa.") +
          '<select id="ovGenAssignee" class="assignee-native-hidden" aria-label="Assigned to"><option value="">Keep current assignee</option>' +
          people.map(p => opt(p, p, "")).join("") + '</select></div>';
      }
      h += '<div class="catalog-note" id="catalogGeneratedNote">This chore comes from the Family Hub or Alexa schedule, which decides who gets it and how it rotates. From here you can change its title, category, due time and streak freeze for the whole series. You can choose any combination of people for one day; the rest of the rotation stays the same.</div>';
    }
  }
  h += '<div class="catalog-edit-actions" style="margin-top:10px"><button type="button" class="mini-btn" id="ovSave">💾 Save</button><button type="button" class="mini-btn" id="ovCancel">Cancel</button></div>';
  h += '<div id="ovMsg" class="t-meta"></div></div>';
  return h;
}
function catalogRepeatSignature(repeating, days) {
  if (!repeating) return "once";
  return "repeat:" + Array.from(new Set((Array.isArray(days) ? days : []).map(Number))).sort().join(",");
}
function catalogClearRuleFields(title, category, fields, now) {
  let changed = false;
  taskOverrides.overrides.forEach(r => {
    if (!r || r.deleted || r.multiEdit || !r.title) return;
    if (catalogNorm(r.title) !== catalogNorm(title) || catalogNorm(r.category || "Chores") !== catalogNorm(category || "Chores")) return;
    let hit = false;
    fields.forEach(k => { if (r[k] !== undefined && r[k] !== null) { delete r[k]; hit = true; } });
    if (!hit) return;
    changed = true;
    r.updatedAt = now;
    if (!["dueTime", "setTitle", "setCategory", "earnsFreeze", "setPerson", "days", "repeating"].some(k => r[k] !== undefined && r[k] !== null)) r.deleted = true;
  });
  return changed;
}
function catalogClearRecurrenceRules(title, category, now) {
  return catalogClearRuleFields(title, category, ["days", "repeating"], now);
}
function replaceModalRecurrence(task, before, days, repeating) {
  if (!task || !before || !before.app || !isParent()) return;
  if (catalogRepeatSignature(before.repeating, before.days) === catalogRepeatSignature(repeating, days)) return;
  const now = new Date().toISOString();
  const title = task.seriesTitle || task.title;
  const category = task.seriesCategory || task.category || "Chores";
  const identities = [{ title: before.title, category: before.category }];
  if (catalogIdentity(title, category) !== catalogIdentity(before.title, before.category)) identities.push({ title, category });
  const addIdentity = (t, c) => {
    if (catalogNorm(t) !== catalogNorm(before.title)) return;
    c = c || "Chores";
    if (!identities.some(x => catalogNorm(x.title) === catalogNorm(t) && catalogNorm(x.category) === catalogNorm(c))) identities.push({ title: t, category: c });
  };
  tasks.forEach(t => { if (t && multiLive(t) && ovIsAppSeries(t)) addIdentity(t.seriesTitle || t.title, t.seriesCategory || t.category || "Chores"); });
  taskOverrides.overrides.forEach(r => { if (r && !r.deleted && !r.multiEdit && r.title) addIdentity(r.title, r.category || "Chores"); });
  let overridesChanged = false;
  tasks.forEach(t => {
    if (!t || t === task || !multiLive(t) || !ovIsAppSeries(t) || multiDone(t)) return;
    if (t.dueDate && String(t.dueDate).slice(0, 10) < todayStr()) return;
    if (!identities.some(x => catalogIdentity(t.seriesTitle || t.title, t.seriesCategory || t.category || "Chores") === catalogIdentity(x.title, x.category))) return;
    t.days = days.slice();
    t.repeating = repeating;
    t.updatedAt = now;
  });
  const hadRules = taskOverrides.overrides.some(r => r && !r.deleted && !r.multiEdit && r.title &&
    (r.days !== undefined || r.repeating !== undefined) &&
    identities.some(x => catalogNorm(r.title) === catalogNorm(x.title) && catalogNorm(r.category || "Chores") === catalogNorm(x.category)));
  identities.forEach(x => { if (catalogClearRecurrenceRules(x.title, x.category, now)) overridesChanged = true; });
  if (hadRules) {
    identities.forEach((x, index) => taskOverrides.overrides.push({
      id: "ov-" + Date.now() + "-modal-" + index + "-" + Math.random().toString(36).slice(2, 7),
      title: x.title, category: x.category, person: "*", weekday: null, updatedAt: now, createdBy: currentUser,
      catalogEditGroup: "modal-" + now + "-" + String(task.id),
      days: days.slice(), repeating
    }));
  }
  if (overridesChanged) publishTaskOverrides();
  lastLocalEditAt = Date.now();
  publishTasksToMqtt();
}
function catalogSaveEditorV70(e) {
  if (!canSeeCatalog() || !catalogEditor) return false;
  const selectedRound = document.getElementById("ovRound");
  if (selectedRound && e.catalogParts && e.catalogParts.some(p => catalogRound(p.origTitle) !== selectedRound.value)) e = catalogEditTarget(e, true);
  const orig = catalogSeriesOriginal(e);
  const generated = catalogSeriesGenerated(e);
  const mode = catalogEditor.mode;
  const due = (document.getElementById("ovDue") || {}).value || "";
  const person = (document.getElementById("ovPerson") || {}).value || "*";
  const wdRaw = (document.getElementById("ovWeekday") || {}).value;
  const weekday = wdRaw === "" || wdRaw == null ? null : Number(wdRaw);
  const now = new Date().toISOString();
  const rule = { id: "ov-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7), title: orig.title, category: orig.category,
    person, weekday, updatedAt: now, createdBy: currentUser };
  if (due) rule.dueTime = due;
  if (mode !== "time") {
    const title = ((document.getElementById("ovTitle") || {}).value || "").trim();
    const cat = (document.getElementById("ovCategory") || {}).value;
    if (!title) { alert("Please enter a task title"); return false; }
    if (catalogNorm(title) !== catalogNorm(orig.title)) rule.setTitle = title;
    if (cat && cat !== orig.category) rule.setCategory = cat;
    const fz = document.getElementById("ovFreeze");
    if (fz) rule.earnsFreeze = Boolean(fz.checked);
    if (!generated) {
      const asgEl = document.getElementById("ovAssignee");
      const asg = (asgEl || {}).value;
      if (asg && PEOPLE.includes(asg) && (!asgEl.dataset || asgEl.dataset.initial === undefined || asg !== asgEl.dataset.initial)) rule.setPerson = asg;
      const rep = (document.getElementById("ovRepeat") || {}).value;
      rule.repeating = rep !== "once";
      rule.days = Array.from(document.querySelectorAll("#ovDays input:checked")).map(cb => Number(cb.value));
    }
    // A series-wide due time set here replaces older scoped due-time rules only if scope is everyone/every day.
  }
  if (rule.dueTime === undefined && mode === "time") { alert("Please choose a due time"); return false; }
  let directAssignment = false;
  if (mode === "series") {
    if (!generated && rule.setPerson) {
      const targets = catalogAppTargets(e);
      // If the series only has past instances, reassign the latest known one so the edit still works.
      if (targets.length && !targets.some(t => !t.dueDate || String(t.dueDate).slice(0, 10) >= todayStr())) {
        const latest = targets.slice().sort((a, b) => String(b.dueDate || "").localeCompare(String(a.dueDate || "")))[0];
        const before = latest.person || latest.assignee;
        latest.person = latest.assignee = rule.setPerson;
        latest.updatedAt = now;
        recordManualAssignee(latest, before);
        directAssignment = true;
      }
      // Also mark current app tasks changed so devices receive the new assignee.
      targets.filter(t => !t.dueDate || String(t.dueDate).slice(0, 10) >= todayStr()).forEach(t => {
        t.person = t.assignee = rule.setPerson;
        t.updatedAt = now;
        directAssignment = true;
      });
    } else if (generated) {
      const ga = document.getElementById("ovGenAssignee"), gi = document.getElementById("ovGenInstance");
      if (ga && gi && ga.value && PEOPLE.includes(ga.value)) {
        const choice = catalogGeneratedChoices(e).find(i => String(i.task.id) === String(gi.value));
        if (choice) {
          const t = choice.task, before = t.person || t.assignee;
          delete taskFlags[taskKey(t)];
          t.person = t.assignee = ga.value;
          t.updatedAt = now;
          rememberFlags(t);
          recordManualAssignee(t, before);
          directAssignment = true;
        }
      }
    }
  }
  const parts = e.catalogParts && e.catalogParts.length ? e.catalogParts : [{ origTitle: orig.title, origCategory: orig.category }];
  let rulesToSave = [rule];
  if (mode !== "time" && !generated && document.getElementById("ovRepeat")) {
    const repEl = document.getElementById("ovRepeat");
    const chosenDays = (rule.days || []).slice().sort().join(",");
    const unchanged = repEl.dataset && repEl.dataset.initial !== undefined &&
      repEl.dataset.initial === repEl.value && repEl.dataset.days === chosenDays;
    const apps = catalogAppTargets(e);
    const currentApps = apps.filter(t => !t.dueDate || String(t.dueDate).slice(0, 10) >= todayStr());
    const patterns = new Set((currentApps.length ? currentApps : apps).map(t => catalogRepeatSignature(t.repeating !== false, t.days)));
    if (unchanged && patterns.size > 1) {
      // Saving another field must not overwrite different people's existing repeat patterns.
      delete rule.days;
      delete rule.repeating;
    } else {
      const recurrence = { repeating: rule.repeating, days: (rule.days || []).slice() };
      if ((person && person !== "*") || weekday !== null) {
        delete rule.days;
        delete rule.repeating;
        rulesToSave.push({ id: rule.id + "-repeat", title: rule.title, category: rule.category, person: "*", weekday: null,
          updatedAt: now, createdBy: currentUser, repeating: recurrence.repeating, days: recurrence.days });
      }
    }
  }
  const expanded = [];
  rulesToSave.forEach(r => {
    expanded.push(r);
    parts.forEach((part, index) => {
      if (catalogNorm(part.origTitle) === catalogNorm(r.title) && catalogNorm(part.origCategory || "Chores") === catalogNorm(r.category || "Chores")) return;
      const extra = JSON.parse(JSON.stringify(r));
      extra.id = r.id + "-" + index;
      extra.title = part.origTitle;
      extra.category = part.origCategory || "Chores";
      r.catalogEditGroup = r.id;
      extra.catalogEditGroup = r.id;
      if (mode !== "time" && r !== rulesToSave[1]) {
        delete extra.setTitle;
        delete extra.setCategory;
        const title = ((document.getElementById("ovTitle") || {}).value || "").trim();
        const cat = (document.getElementById("ovCategory") || {}).value;
        if (title && catalogNorm(title) !== catalogNorm(extra.title)) extra.setTitle = title;
        if (cat && cat !== extra.category) extra.setCategory = cat;
      }
      expanded.push(extra);
    });
  });
  expanded.forEach(r => {
    if (r.days !== undefined || r.repeating !== undefined) catalogClearRecurrenceRules(r.title, r.category, now);
    if (mode !== "time" && (r.person || "*") === "*" && (r.weekday === null || r.weekday === undefined)) {
      // Allow a series edit to restore its original title or category.
      if (r !== rulesToSave[1]) {
        const title = ((document.getElementById("ovTitle") || {}).value || "").trim();
        const cat = (document.getElementById("ovCategory") || {}).value;
        const clear = [];
        if (title && catalogNorm(title) === catalogNorm(r.title)) clear.push("setTitle");
        if (cat && cat === r.category) clear.push("setCategory");
        if (clear.length) catalogClearRuleFields(r.title, r.category, clear, now);
      }
    }
    taskOverrides.overrides.push(r);
  });
  catalogEditor = null;
  catalogSelectedKey = e.key;
  // Keep the detail open on the same series even if renamed: catalog groups by original title.
  applyTaskOverrides();
  save();
  publishTaskOverrides();
  if (directAssignment) { lastLocalEditAt = Date.now(); publishTasksToMqtt(); }
  renderCatalog();
  return true;
}
function catalogRemoveOverride(id) {
  if (!canSeeCatalog()) return false;
  const r = taskOverrides.overrides.find(x => String(x.id) === String(id));
  if (!r) return false;
  const undoAt = new Date().toISOString();
  taskOverrides.overrides.forEach(x => {
    if (x === r || (r.catalogEditGroup && x && x.catalogEditGroup === r.catalogEditGroup)) {
      x.deleted = true;
      x.updatedAt = undoAt;
    }
  });
  applyTaskOverrides();
  save();
  publishTaskOverrides();
  renderCatalog();
  return true;
}
function recordInstanceDueEdit(task, before) {
  if (!task || !isParent()) return;
  if ((task.dueTime || "") === (before || "")) return;
  const now = new Date().toISOString();
  const prev = taskOverrides.instanceEdits.find(e => String(e.id) === String(task.id));
  if (prev) { prev.dueTime = task.dueTime || ""; prev.updatedAt = now; delete prev.deleted; }
  else taskOverrides.instanceEdits.push({ id: task.id, dueTime: task.dueTime || "", updatedAt: now });
  if ("baseDueTime" in task) task.baseDueTime = task.dueTime || null;
  publishTaskOverrides();
}

// ===== v62: parents-only Task Snooze (a task doesn't apply on dates inside [startDate, endDate]) =====
// Rules: { id, person, title, category, startDate, endDate, updatedAt, createdBy, deleted? }.
// person is a name, or "*" = everyone with a task of this title. Synced retained on family/hub/snoozes;
// per-rule newest updatedAt wins, and deleted: true tombstones keep removals synced.
const SNOOZES_KEY = "family_hub_snoozes_v1";
const SNOOZES_TOPIC = "family/hub/snoozes";
let snoozesSynced = false;

function isDateStr(d) { return typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d); }
function normSnoozeTitle(t) { return String(t === null || t === undefined ? "" : t).trim().toLowerCase(); }

function normSnoozeRule(r) {
  if (!r || typeof r !== "object" || r.id == null || r.id === "") return null;
  const title = String(r.title === null || r.title === undefined ? "" : r.title).trim();
  const person = r.person === "*" ? "*" : String(r.person || "").trim();
  if (!title || !person || !isDateStr(r.startDate) || !isDateStr(r.endDate)) return null;
  const out = {
    id: String(r.id),
    person,
    title,
    category: r.category ? String(r.category) : "",
    startDate: r.startDate,
    endDate: r.endDate < r.startDate ? r.startDate : r.endDate,
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : (Number(r.updatedAt) > 0 ? new Date(Number(r.updatedAt)).toISOString() : ""),
    createdBy: r.createdBy ? String(r.createdBy) : ""
  };
  if (r.deleted === true) out.deleted = true;
  return out;
}

function normSnoozeList(raw) {
  const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.snoozes) ? raw.snoozes : []);
  const byId = {};
  list.forEach(r => {
    const n = normSnoozeRule(r);
    if (!n) return;
    const prev = byId[n.id];
    if (!prev || snoozeNewer(n, prev)) byId[n.id] = n;
  });
  return Object.keys(byId).sort().map(id => byId[id]);
}

// Newest updatedAt wins; on an exact tie a tombstone wins (a removal is never undone by an equal-time copy).
function snoozeNewer(a, b) {
  const x = a.updatedAt || "", y = b.updatedAt || "";
  if (x !== y) return x > y;
  return Boolean(a.deleted) && !b.deleted;
}

let snoozes = (() => { try { return normSnoozeList(JSON.parse(localStorage.getItem(SNOOZES_KEY))); } catch (e) { return []; } })();

function saveSnoozes() {
  try { localStorage.setItem(SNOOZES_KEY, JSON.stringify(snoozes)); } catch (e) {}
}

function activeSnoozes() { return snoozes.filter(r => !r.deleted); }

// True when a non-deleted rule covers this task (same title, same person or "*") on the given date (inclusive).
function isTaskSnoozed(task, date) {
  if (!task || !snoozes.length) return false;
  const d = date || getTaskDate(task);
  if (!d) return false;
  const title = normSnoozeTitle(task.title);
  if (!title) return false;
  const who = task.person || task.assignee;
  return snoozes.some(r => !r.deleted && normSnoozeTitle(r.title) === title
    && (r.person === "*" || r.person === who)
    && r.startDate <= d && d <= r.endDate);
}

// v62: a day whose tasks were all snoozed counts as a no-task day, so the v61 paused-streak logic pauses it
// (instead of "unknown" when the generated schedule still lists the snoozed task).
function snoozedAwayOn(person, category, date) {
  if (!snoozes.length) return false;
  return tasks.some(t => t.person === person && getTaskDate(t) === date && !t.earnsFreeze && (!category || t.category === category) && isTaskSnoozed(t, date));
}
function familySnoozedAwayOn(category, date) {
  if (!snoozes.length) return false;
  return tasks.some(t => getTaskDate(t) === date && !t.earnsFreeze && (!category || t.category === category) && isTaskSnoozed(t, date));
}

function publishSnoozes() {
  if (!(mqttClient && mqttClient.connected)) return false;
  try {
    mqttClient.publish(SNOOZES_TOPIC, JSON.stringify({ v: 1, updatedAt: new Date().toISOString(), snoozes: normSnoozeList(snoozes) }), { qos: 1, retain: true });
    return true;
  } catch (e) {
    console.log("MQTT publish snoozes failed", e);
    return false;
  }
}

// Merge another device's rules: per id, newest updatedAt wins. Returns { changed, outdated }.
function mergeSnoozes(incoming) {
  const res = { changed: false, outdated: false };
  const inc = normSnoozeList(incoming);
  const local = {};
  snoozes.forEach(r => { local[r.id] = r; });
  const seen = {};
  inc.forEach(r => {
    seen[r.id] = true;
    const mine = local[r.id];
    if (!mine) { local[r.id] = r; res.changed = true; }
    else if (snoozeNewer(r, mine)) { local[r.id] = r; res.changed = true; }
    else if (snoozeNewer(mine, r)) { res.outdated = true; }
  });
  snoozes.forEach(r => { if (!seen[r.id]) res.outdated = true; });
  if (res.changed) {
    snoozes = Object.keys(local).sort().map(id => local[id]);
    saveSnoozes();
  }
  return res;
}

function handleSnoozesPayload(text) {
  snoozesSynced = true;
  let data;
  try { data = JSON.parse(text); } catch (e) { return false; }
  const res = mergeSnoozes(data);
  if (res.changed) {
    updateStreaks();
    if (currentUser) render();
    renderSnoozeSettings();
  }
  if (res.outdated) publishSnoozes();
  return res.changed;
}

function snoozeStamp() {
  let newest = "";
  snoozes.forEach(r => { if ((r.updatedAt || "") > newest) newest = r.updatedAt; });
  const now = new Date().toISOString();
  if (newest && newest >= now) return new Date(new Date(newest).getTime() + 1).toISOString();
  return now;
}

// Parents only. Returns the saved rule, or null.
function addSnooze(person, title, category, startDate, endDate, everyone) {
  if (!isParent()) return null;
  title = String(title || "").trim();
  if (!title || !isDateStr(startDate) || !isDateStr(endDate) || endDate < startDate) return null;
  const who = everyone ? "*" : String(person || "").trim();
  if (!who) return null;
  const rule = {
    id: "snz-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8),
    person: who, title, category: category ? String(category) : "",
    startDate, endDate, updatedAt: snoozeStamp(), createdBy: currentUser
  };
  snoozes.push(rule);
  snoozes = normSnoozeList(snoozes);
  saveSnoozes();
  publishSnoozes();
  updateStreaks();
  return rule;
}

// Parents only. Marks the rule deleted (tombstone) and syncs. Returns true if removed.
function removeSnooze(id) {
  if (!isParent()) return false;
  const r = snoozes.find(x => x.id === String(id));
  if (!r || r.deleted) return false;
  r.deleted = true;
  r.updatedAt = snoozeStamp();
  saveSnoozes();
  publishSnoozes();
  updateStreaks();
  return true;
}

function snoozeRangeLabel(r) {
  const f = d => parseYmd(d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return r.startDate === r.endDate ? f(r.startDate) : f(r.startDate) + " → " + f(r.endDate);
}

// Edit Task modal: show the Snooze section only to parents editing an existing task.
function setupSnoozeSection(task) {
  const box = document.getElementById("snoozeSection");
  if (!box) return;
  const show = Boolean(task && isParent());
  box.style.display = show ? "block" : "none";
  if (!show) return;
  const start = getTaskDate(task) || todayStr();
  const sEl = document.getElementById("snoozeStart"), eEl = document.getElementById("snoozeEnd");
  if (sEl) sEl.value = start;
  if (eEl) eEl.value = addDaysStr(start, 7);
  const all = document.getElementById("snoozeEveryone");
  if (all) all.checked = false;
  const err = document.getElementById("snoozeError");
  if (err) { err.textContent = ""; err.style.display = "none"; }
  const who = document.getElementById("snoozeWho");
  if (who) who.textContent = task.person || task.assignee || "";
}

function snoozeEditingTask() {
  if (!isParent()) return false; // parents only
  if (editingTaskId == null) return false;
  const task = tasks.find(t => String(t.id) === String(editingTaskId));
  if (!task) return false;
  const sEl = document.getElementById("snoozeStart"), eEl = document.getElementById("snoozeEnd");
  const start = sEl ? String(sEl.value || "") : "", end = eEl ? String(eEl.value || "") : "";
  const err = document.getElementById("snoozeError");
  const fail = msg => { if (err) { err.textContent = msg; err.style.display = "block"; } return false; };
  if (!isDateStr(start) || !isDateStr(end)) return fail("Pick a start date and an end date.");
  if (end < start) return fail("The end date must be on or after the start date.");
  const allEl = document.getElementById("snoozeEveryone");
  const everyone = Boolean(allEl && allEl.checked);
  const rule = addSnooze(task.person || task.assignee, task.title, task.category, start, end, everyone);
  if (!rule) return false;
  closeAddModal();
  showToast("😴 Snoozed \"" + task.title + "\" for " + (everyone ? "everyone" : rule.person) + " (" + snoozeRangeLabel(rule) + ")", "info");
  render();
  renderSnoozeSettings();
  return true;
}

// Settings modal (parents only): list active snooze rules with Remove / Un-snooze.
function renderSnoozeSettings() {
  const box = document.getElementById("snoozedList");
  const sec = document.getElementById("snoozedSection");
  if (sec) sec.style.display = isParent() ? "block" : "none";
  if (!box) return;
  if (!isParent()) { box.innerHTML = ""; return; }
  const list = activeSnoozes().slice().sort((a, b) => (a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : String(a.title).localeCompare(String(b.title))));
  if (!list.length) { box.innerHTML = '<p class="modal-note small" style="margin:0;">No snoozed tasks.</p>'; return; }
  const today = todayStr();
  box.innerHTML = list.map(r =>
    '<div class="snooze-row" data-snooze-id="' + esc(r.id) + '">' +
      '<div class="snooze-info"><strong>' + esc(r.title) + '</strong> <small>· ' + esc(r.person === "*" ? "Everyone" : r.person) + '</small>' +
      '<div class="snooze-dates">' + esc(snoozeRangeLabel(r)) + (r.endDate < today ? ' <small class="dim">(ended)</small>' : (r.startDate > today ? ' <small class="dim">(upcoming)</small>' : "")) + '</div></div>' +
      '<button type="button" class="mini-btn snooze-remove" data-unsnooze="' + esc(r.id) + '">Remove / Un-snooze</button>' +
    '</div>').join("");
}

function unsnoozeFromSettings(id) {
  if (!isParent()) return false;
  const ok = removeSnooze(id);
  renderSnoozeSettings();
  if (ok) { showToast("Task un-snoozed", "info"); render(); }
  return ok;
}

// Extra chores (earnsFreeze) never block a streak - only regular tasks count. v62: snoozed tasks don't count either.
function getRequiredTasks(person, category, date) {
  return tasks.filter(t => t.person === person && getTaskDate(t) === date && !t.earnsFreeze && (!category || t.category === category) && !isTaskSnoozed(t, date));
}

function getFamilyStatus(today) {
  const res = { overall: { total: 0, done: 0, people: 0, donePeople: 0, sweep: false }, categories: {} };
  CATEGORY_NAMES.forEach(c => { res.categories[c] = { total: 0, done: 0, people: 0, sweep: false }; });
  PEOPLE.forEach(p => {
    const mine = getRequiredTasks(p, null, today);
    if (!mine.length) return;
    const doneCount = mine.filter(t => t.done).length;
    res.overall.people += 1;
    res.overall.total += mine.length;
    res.overall.done += doneCount;
    if (doneCount === mine.length) res.overall.donePeople += 1;
    CATEGORY_NAMES.forEach(c => {
      const ct = mine.filter(t => t.category === c);
      if (!ct.length) return;
      const cs = res.categories[c];
      cs.people += 1;
      cs.total += ct.length;
      cs.done += ct.filter(t => t.done).length;
    });
  });
  res.overall.sweep = res.overall.people >= 2 && res.overall.donePeople === res.overall.people;
  CATEGORY_NAMES.forEach(c => {
    const cs = res.categories[c];
    cs.sweep = cs.total > 0 && cs.done === cs.total;
  });
  return res;
}

// Streak length that still counts as alive (today/yesterday, or 2 days ago if a freeze can bridge it).
function liveStreak(s, category, person) {
  if (!s || !s.lastDate || s.current <= 0) return 0;
  if (s.lastDate === todayStr() || s.lastDate === yesterdayStr()) return s.current;
  if (category && FREEZE_CATEGORIES.includes(category) && s.lastDate === daysAgoStr(2) && (streakFreezes[person] || 0) >= 1) return s.current;
  return 0;
}

// ===== v43: days with no tasks don't break streaks =====
// A day "counts" for a person+category only if that person had at least one required (non-extra) task there.
// Days in between with no such tasks (weekends/holidays for School Prep, etc.) are skipped, not missed.
// Sources: tasks loaded on this device for that date (authoritative), else forecast.json "schedule"
// (built by gen_forecast.py, covers ~45 past days through the forecast end). Unknown days count as scheduled.
const SCHEDULE_KNOWN_FROM = "2026-12-14"; // hub routines start; before this the schedule lacks the old Alexa hygiene tasks

function dateHasTaskData(date) {
  return tasks.some(t => getTaskDate(t) === date);
}

// true = had tasks, false = none, null = unknown
function scheduledOn(person, category, date) {
  if (dateHasTaskData(date)) {
    return getRequiredTasks(person, category, date).length > 0;
  }
  const sched = forecast && forecast.schedule;
  if (sched && sched[date]) {
    const pairs = sched[date];
    const has = category ? pairs.includes(person + "|" + category) : pairs.some(p => p.indexOf(person + "|") === 0);
    if (has) return true;
    return date >= SCHEDULE_KNOWN_FROM ? false : null;
  }
  return null;
}

// Scheduled days strictly between two dates (unknown counts as scheduled). Capped for safety.
function scheduledBetween(person, category, fromDate, toDate) {
  let n = 0, d = addDaysStr(fromDate, 1), guard = 0;
  while (d < toDate && guard++ < 120) {
    if (scheduledOn(person, category, d) !== false) n++;
    d = addDaysStr(d, 1);
  }
  return n;
}

// The most recent scheduled day before today (null if none found in the window).
function prevScheduledDay(person, category) {
  let d = yesterdayStr();
  for (let i = 0; i < 120; i++) {
    if (scheduledOn(person, category, d) !== false) return d;
    d = addDaysStr(d, -1);
  }
  return null;
}

// Does this person ever have tasks in this category? (any loaded task, or any schedule entry from the hub start on)
function everHasCategory(person, category) {
  if (tasks.some(t => t.person === person && (!category || t.category === category) && !t.earnsFreeze)) return true;
  const sched = forecast && forecast.schedule;
  if (!sched) return true; // unknown: don't claim "never"
  return Object.keys(sched).some(d => d >= SCHEDULE_KNOWN_FROM && sched[d].some(p => p.indexOf(person + "|") === 0 && (!category || p === person + "|" + category)));
}

// v44: displayed streak = computed from task history (no-task days count) when available.
function displayStreak(s, category, person) {
  if (person && PEOPLE.includes(person) && !(category && !everHasCategory(person, category)) && !s.frozenDate) {
    const c = computeStreak(person, category);
    // v61: paused (no-task) days are not credited, so the newest credited day can be older than a stored lastDate
    // that an earlier version set on a no-task day. The history is authoritative when every day after c.end is
    // paused / frozen / pending, or when the stored value was itself built from no-task-day credit.
    if (c.end && c.n > 0 && s.lastDate && s.lastDate > c.end && s.lastDate <= todayStr() && pausedHistoryAuthoritative(person, category, c.end, s)) return c.n;
    if (c.end && (!s.lastDate || c.end >= s.lastDate) && c.n >= (s.lastDate && c.end === s.lastDate ? 0 : 0)) {
      if (!s.lastDate || c.end > s.lastDate || c.n >= s.current) return c.n;
    }
    if (!c.end && c.n === 0 && !s.lastDate) return 0;
  }
  const live = liveStreakFor(s, category, person);
  // v61: a stored value last credited on a no-task day was built with the old "no-task day = +1" rule.
  // Remove those credited no-task days (never below the days actually completed).
  if (live > 0 && person && PEOPLE.includes(person) && s.lastDate && !s.frozenDate && dayOutcome(person, category, s.lastDate) === "empty") {
    const c = computeStreak(person, category);
    return Math.max(c.n, live - emptyCreditsInRun(person, category, s.lastDate, live));
  }
  return live;
}

// v61: how many of the `n` credited days ending at lastDate were no-task days under the old rule.
function emptyCreditsInRun(person, category, lastDate, n) {
  let k = 0, credited = 0, d = lastDate, guard = 0;
  while (credited < n && guard++ < 120 && d >= STREAK_EPOCH) {
    const o = dayOutcome(person, category, d);
    if (o === "done") credited++;
    else if (o === "empty") { credited++; k++; }
    else if (o === "frozen" || o === "pending") { /* not credited */ }
    else break;
    d = addDaysStr(d, -1);
  }
  return k;
}

// v61: true when the computed (paused-aware) streak may replace a stored streak whose lastDate is newer than
// the newest completed day: either nothing after c.end was missed/unknown, or the stored lastDate itself was a
// no-task day (credited +1 by v44-v60).
function pausedHistoryAuthoritative(person, category, end, s) {
  if (dayOutcome(person, category, s.lastDate) === "empty") return true;
  let d = addDaysStr(end, 1), guard = 0;
  const today = todayStr();
  while (d <= today && guard++ < 120) {
    const o = dayOutcome(person, category, d);
    if (!(o === "empty" || o === "frozen" || o === "pending")) return false;
    d = addDaysStr(d, 1);
  }
  return true;
}

// ===== v61: family streaks and no-task days =====
// Family Overall keeps counting as long as everyone who had tasks that day finished them (days nobody had
// tasks pause it). A Family category streak pauses on days with no tasks in that category (cs.total === 0)
// and breaks only on a past day that had tasks in that category that were not all finished.
// Outcome of a family day: "done" | "empty" | "missed" | "pending" | "unknown" | "before". category null = overall.
function familyDayOutcome(category, date) {
  const today = todayStr();
  if (date > today) return "before";
  if (date < STREAK_EPOCH) return "before";
  const fam = getFamilyStatus(date);
  const total = category ? fam.categories[category].total : fam.overall.total;
  const ok = category ? fam.categories[category].sweep : fam.overall.sweep;
  if (total > 0) {
    if (ok) return "done";
    return date === today ? "pending" : "missed";
  }
  const sched = forecast && forecast.schedule;
  if (dateHasTaskData(date)) {
    // Loaded day without tasks here: only "no tasks" if the generated schedule agrees.
    if (sched && sched[date]) {
      const has = category ? sched[date].some(p => p.endsWith("|" + category)) : sched[date].length > 0;
      if (has) return familySnoozedAwayOn(category, date) ? "empty" : "unknown"; // v62
    }
    return "empty";
  }
  if (sched && sched[date]) {
    const has = category ? sched[date].some(p => p.endsWith("|" + category)) : sched[date].length > 0;
    return has ? "unknown" : "empty";
  }
  return "unknown";
}

// Family streak from shared task history. Returns { n, end, broken }.
function computeFamilyStreak(category) {
  const today = todayStr();
  let n = 0, end = null, broken = false;
  let d = today;
  for (let i = 0; i < 90; i++) {
    const o = familyDayOutcome(category, d);
    if (o === "done") { n++; if (!end) end = d; }
    else if (o === "empty" || o === "pending") { /* paused / still open */ }
    else if (o === "missed") { broken = n === 0; break; }
    else if (o === "unknown") { /* v61: unverifiable day (e.g. deleted tasks): neither +1 nor break */ }
    else break; // before start
    d = addDaysStr(d, -1);
  }
  return { n, end, broken };
}

// Days strictly between two dates on which the family missed (had tasks and did not finish).
function familyMissedBetween(category, fromDate, toDate) {
  let n = 0, d = addDaysStr(fromDate, 1), guard = 0;
  while (d < toDate && guard++ < 120) {
    if (familyDayOutcome(category, d) === "missed") n++;
    d = addDaysStr(d, 1);
  }
  return n;
}

// Family streak to display. category null = Family Overall.
// v61: the shared task history is authoritative (it pauses no-task days and stops at a real miss). The stored
// value is only a fallback when the history shows no completed family day at all.
function liveFamilyStreak(s, category) {
  category = category || null;
  const c = computeFamilyStreak(category);
  if (c.broken) return 0;
  if (c.n > 0) return c.n;
  if (!s || !s.lastDate || s.current <= 0) return 0;
  if (s.lastDate >= yesterdayStr()) return s.current;
  // Paused across no-task days: alive while no day after lastDate (before today) was missed.
  return familyMissedBetween(category, s.lastDate, todayStr()) === 0 ? s.current : 0;
}

// Streak value to display, skipping no-task days. Falls back to the original rules for family streaks (no person).
function liveStreakFor(s, category, person) {
  if (!person || !PEOPLE.includes(person)) return liveStreak(s, category, person);
  if (!s || !s.lastDate || s.current <= 0) return 0;
  const today = todayStr();
  if (s.lastDate >= today) return s.current;
  const missed = scheduledBetween(person, category, s.lastDate, today);
  if (missed === 0) return s.current;
  if (missed === 1 && category && FREEZE_CATEGORIES.includes(category) && (streakFreezes[person] || 0) >= 1) return s.current;
  return 0;
}

// ===== v43: tier progress =====
function tierProgress(days) {
  days = Math.max(0, Number(days) || 0);
  let cur = null, next = null;
  TIERS.forEach(t => { if (days >= t.days) cur = t; else if (!next) next = t; });
  if (!next) return { days, tier: cur, next: null, pct: 100, left: 0, text: "Max level " + cur.emoji + " " + cur.tier.charAt(0).toUpperCase() + cur.tier.slice(1) };
  const base = cur ? cur.days : 0;
  const pct = Math.max(0, Math.min(100, Math.round(((days - base) / (next.days - base)) * 100)));
  const left = next.days - days;
  const name = next.tier.charAt(0).toUpperCase() + next.tier.slice(1);
  return { days, tier: cur, next, pct, left, text: left + " more day" + (left === 1 ? "" : "s") + " to " + next.emoji + " " + name };
}

// Moves a streak forward for today. opts: { freezable, person, category }. Returns true if it changed.
function advanceStreak(s, today, opts) {
  if (s.lastDate === today) {
    if (s.frozenDate === today) {
      // Freeze protected the streak earlier today; now the category is actually done, so count the day.
      s.current += 1;
      s.best = Math.max(s.best, s.current);
      s.frozenDate = null;
      return true;
    }
    return false;
  }
  const personAware = Boolean(opts.person && PEOPLE.includes(opts.person));
  // v61: family streaks continue across days that had no tasks (paused), and restart only after a missed day.
  const familyAware = !personAware && Boolean(opts.family);
  const familyPausedOnly = familyAware && s.lastDate && s.current > 0 && s.lastDate < today && familyMissedBetween(opts.category || null, s.lastDate, today) === 0;
  const skippedOnly = personAware && s.lastDate && s.current > 0 && s.lastDate < today && scheduledBetween(opts.person, opts.category || null, s.lastDate, today) === 0;
  const missedOne = personAware && s.lastDate && s.lastDate < today && scheduledBetween(opts.person, opts.category || null, s.lastDate, today) === 1;
  const bridgeOk = personAware ? missedOne : s.lastDate === addDaysStr(today, -2);
  if (!s.lastDate) {
    s.current = 1;
  } else if (s.lastDate === addDaysStr(today, -1) || skippedOnly || familyPausedOnly) {
    s.current += 1;
  } else if (opts.freezable && FREEZE_CATEGORIES.includes(opts.category) && bridgeOk && s.current > 0 && (streakFreezes[opts.person] || 0) >= 1) {
    // Auto-bridge one missed day (never Hygiene).
    streakFreezes[opts.person] -= 1;
    addFreezeUse(opts.person, "bridge|" + opts.person + "|" + opts.category + "|" + (s.lastDate || ""));
    s.current += 1;
    s.frozenDate = (personAware && prevScheduledDay(opts.person, opts.category)) || addDaysStr(today, -1);
    showToast("❄️ Streak Freeze saved " + opts.person + "'s " + opts.category + " streak!", "freeze");
  } else {
    s.current = 1;
  }
  s.best = Math.max(s.best, s.current);
  s.lastDate = today;
  return true;
}

// Awards every tier reached (catch-up) and toasts the highest new one. Returns how many were new.
function awardTiers(scope, parts, current) {
  const fresh = [];
  TIERS.forEach(t => {
    if (t.days > current) return;
    const a = makeAchievement(scope, Object.assign({}, parts, { days: t.days }));
    if (achievements.some(x => x.id === a.id)) return;
    achievements.push(a);
    fresh.push(t);
  });
  if (fresh.length) {
    const t = fresh[fresh.length - 1];
    let msg;
    if (scope === "person-category") msg = t.emoji + " " + parts.person + " earned " + t.label + " in " + getIcon(parts.category) + " " + parts.category + "!";
    else if (scope === "person-overall") msg = t.emoji + " " + parts.person + " earned " + t.label + " for all tasks!";
    else if (scope === "family-category") msg = "🌟 Family Clean Sweep: " + getIcon(parts.category) + " " + parts.category + " - " + t.emoji + " " + t.label + "!";
    else msg = "🏆 Whole Family Bonus! Family Clean Sweep " + t.emoji + " " + t.label + "!";
    showToast(msg, scope.indexOf("family") === 0 ? "family" : "badge");
  }
  return fresh.length;
}

// ===== v44: a day with NO tasks in a category counts as a streak day (+1) =====
// Per person, per category and overall. A category a person never has stays "—" and never grows.
// Walk back from the newest day: completed day = +1, day with no tasks = +1, missed past day = stop,
// today with open tasks = pending (not counted, doesn't break). Days before STREAK_EPOCH or without data stop the walk.
const STREAK_EPOCH = "2026-12-12"; // first day Family Hub tracked these tasks

function categoryStart(person, category) {
  let first = null;
  const consider = d => { if (d >= STREAK_EPOCH && (first === null || d < first)) first = d; };
  tasks.forEach(t => { if (t.person === person && !t.earnsFreeze && (!category || t.category === category)) consider(getTaskDate(t)); });
  const sched = forecast && forecast.schedule;
  if (sched) Object.keys(sched).forEach(d => { if (sched[d].some(p => p.indexOf(person + "|") === 0 && (!category || p === person + "|" + category))) consider(d); });
  return first;
}

// "done" | "empty" | "missed" | "pending" | "unknown" | "before"
function dayOutcome(person, category, date) {
  const today = todayStr();
  if (date > today) return "before";
  // v46: a category that starts later (e.g. School Prep from Dec 14) still counts its earlier no-task days,
  // back to STREAK_EPOCH, as long as the person ever has that category.
  const start = categoryStart(person, category);
  if (!start && date >= STREAK_EPOCH) return "before"; // never has this category
  if (!start || date < start) {
    if (date < STREAK_EPOCH) return "before";
    if (dateHasTaskData(date) && getRequiredTasks(person, category, date).length > 0) return "before";
    const sched0 = forecast && forecast.schedule;
    if (sched0 && sched0[date]) {
      const has0 = category ? sched0[date].includes(person + "|" + category) : sched0[date].some(p => p.indexOf(person + "|") === 0);
      if (has0) return snoozedAwayOn(person, category, date) ? "empty" : "unknown"; // v62
    }
    if (!dateHasTaskData(date) && !(sched0 && sched0[date])) return "unknown";
    return "empty";
  }
  if (dateHasTaskData(date)) {
    const list = getRequiredTasks(person, category, date);
    if (list.length === 0) {
      // Loaded data may simply not include this person's tasks (e.g. parents' Alexa chores aren't synced).
      // Only call it a no-task day if the generated schedule agrees there were none.
      const sched = forecast && forecast.schedule;
      if (sched && sched[date]) {
        const has = category ? sched[date].includes(person + "|" + category) : sched[date].some(p => p.indexOf(person + "|") === 0);
        if (has) return snoozedAwayOn(person, category, date) ? "empty" : "unknown"; // v62
      }
      return "empty";
    }
    if (list.every(t => t.done)) return "done";
    if (date !== today && category && isPastFrozen(person, category, date)) return "frozen";
    // overall: a missed past day is kept if every unfinished task that day is in a category frozen for that day
    if (date !== today && !category) {
      const open = list.filter(t => !t.done);
      if (open.length && open.every(t => isPastFrozen(person, t.category, date))) return "frozen";
    }
    return date === today ? "pending" : "missed";
  }
  if (scheduledOn(person, category, date) === false) return "empty";
  return "unknown";
}

// Returns { n, end, broken } ; end = newest credited date
// v61: a day with no tasks ("empty") PAUSES the streak: no +1 and no break (like "frozen"). A streak only grows
// on days with assigned tasks that were all completed, and only breaks on a missed assigned task.
function computeStreak(person, category) {
  const today = todayStr();
  let n = 0, end = null, broken = false;
  let d = today;
  for (let i = 0; i < 90; i++) {
    const o = dayOutcome(person, category, d);
    if (o === "done") { n++; if (!end) end = d; }
    else if (o === "empty") { /* v61: no tasks that day: paused (no +1, no break) */ }
    else if (o === "frozen") { /* kept by a past-day freeze: no break, no +1 */ }
    else if (o === "pending") { /* today still open */ }
    else if (o === "missed") { broken = n === 0; break; }
    else if (o === "unknown" && d >= STREAK_EPOCH) { /* v61: can't verify this day (e.g. its tasks were deleted): neither +1 nor break */ }
    else break; // before start
    d = addDaysStr(d, -1);
  }
  return { n, end, broken };
}

// ===== v44: credit PAST days that were completed (e.g. yesterday's homework checked off late, or seen by a
// device that wasn't open that day). updateStreaks only ever looked at today's tasks, so a day finished after
// midnight, or finished while this device was closed, was never counted.
function dayComplete(person, category, date) {
  const list = getRequiredTasks(person, category, date);
  return list.length > 0 && list.every(t => t.done);
}

function creditPastDay(s, date, opts) {
  if (s.lastDate && s.lastDate >= date) return false; // already counted (or counted later)
  return advanceStreak(s, date, opts);
}

// A streak that already counted its last day (e.g. today) before this fix may be missing earlier completed
// days. Recount the run of consecutive completed days ending at lastDate from the task data still loaded,
// and raise the streak if that run is longer. Never lowers a streak; stops at days with no loaded data.
function completedRunEndingAt(person, category, endDate) {
  let n = 0, d = endDate;
  for (let i = 0; i < 60; i++) {
    if (!dateHasTaskData(d)) break;
    const list = getRequiredTasks(person, category, d);
    if (list.length === 0) {
      if (scheduledOn(person, category, d) === false) { d = addDaysStr(d, -1); continue; } // no tasks that day: skip
      break;
    }
    if (!list.every(t => t.done)) break;
    n++;
    d = addDaysStr(d, -1);
  }
  return n;
}

function raiseStreakFromHistory(s, person, category) {
  if (!s.lastDate || s.current <= 0 || s.frozenDate) return;
  const run = completedRunEndingAt(person, category, s.lastDate);
  if (run > s.current) {
    s.current = run;
    s.best = Math.max(s.best, s.current);
  }
}

function applyComputedStreaks() {
  PEOPLE.forEach(person => {
    const targets = [[streaks[person], null]].concat(CATEGORY_NAMES.map(c => [categoryStreaks[person][c], c]));
    targets.forEach(([s, cat]) => {
      if (cat && !everHasCategory(person, cat)) return;
      if (s.frozenDate) return; // frozen streaks keep their stored state
      const c = computeStreak(person, cat);
      if (c.n > 0 && c.end && (!s.lastDate || c.end >= s.lastDate) && (c.n > s.current || !s.lastDate || c.end > s.lastDate)) {
        s.current = c.n;
        s.lastDate = c.end;
        s.best = Math.max(s.best || 0, s.current);
        awardTiers(cat ? "person-category" : "person-overall", cat ? { person, category: cat } : { person }, s.current);
      }
    });
  });
}

function reconcilePastStreaks() {
  const today = todayStr();
  const past = Array.from(new Set(tasks.map(t => getTaskDate(t)).filter(d => d && d < today))).sort();
  if (!past.length) return;
  PEOPLE.forEach(person => {
    past.forEach(date => {
      if (dayComplete(person, null, date)) {
        if (creditPastDay(streaks[person], date, { freezable: false, person })) awardTiers("person-overall", { person }, streaks[person].current);
      }
      CATEGORY_NAMES.forEach(cat => {
        if (dayComplete(person, cat, date)) {
          const s = categoryStreaks[person][cat];
          if (creditPastDay(s, date, { freezable: true, person, category: cat })) awardTiers("person-category", { person, category: cat }, s.current);
        }
      });
    });
  });
  applyComputedStreaks();
  PEOPLE.forEach(person => {
    raiseStreakFromHistory(streaks[person], person, null);
    CATEGORY_NAMES.forEach(cat => raiseStreakFromHistory(categoryStreaks[person][cat], person, cat));
  });
  // Whole Family Bonus streaks (the reward counter is left alone: it only counts days seen live).
  past.forEach(date => {
    const fam = getFamilyStatus(date);
    CATEGORY_NAMES.forEach(cat => {
      if (fam.categories[cat].sweep) {
        const s = familyStreaks.categories[cat];
        if (creditPastDay(s, date, { freezable: false, family: true, category: cat })) awardTiers("family-category", { category: cat }, s.current);
      }
    });
    if (fam.overall.sweep) {
      const s = familyStreaks.overall;
      if (creditPastDay(s, date, { freezable: false, family: true })) awardTiers("family-overall", {}, s.current);
    }
  });
}

function updateStreaks() {
  const today = todayStr();
  reconcilePastStreaks();

  // Bank a Streak Freeze for each newly completed extra chore.
  stripKidTaskFreezes();
  tasks.forEach(t => {
    if (isKidCreatedTask(t)) return;
    if (t.done && t.earnsFreeze && !t.freezeAwarded && PEOPLE.includes(t.person)) {
      t.freezeAwarded = true;
      streakFreezes[t.person] = (streakFreezes[t.person] || 0) + 1;
      addFreezeGrant(t.person, "task|" + taskKey(t));
      rememberFlags(t);
      showToast("❄️ " + t.person + " earned a Streak Freeze for \"" + t.title + "\"!", "freeze");
    }
  });

  PEOPLE.forEach(person => {
    const mine = getRequiredTasks(person, null, today);
    if (mine.length > 0 && mine.every(t => t.done)) {
      if (advanceStreak(streaks[person], today, { freezable: false, person })) {
        awardTiers("person-overall", { person }, streaks[person].current);
      }
    }
    CATEGORY_NAMES.forEach(cat => {
      const ct = mine.filter(t => t.category === cat);
      if (ct.length > 0 && ct.every(t => t.done)) {
        const s = categoryStreaks[person][cat];
        if (advanceStreak(s, today, { freezable: true, person, category: cat })) {
          awardTiers("person-category", { person, category: cat }, s.current);
        }
      }
    });
  });

  // Whole Family Bonus
  const fam = getFamilyStatus(today);
  const newSweeps = [];
  CATEGORY_NAMES.forEach(cat => {
    if (fam.categories[cat].sweep) {
      const s = familyStreaks.categories[cat];
      if (advanceStreak(s, today, { freezable: false, family: true, category: cat })) {
        awardTiers("family-category", { category: cat }, s.current);
        newSweeps.push(makeSweep("category", cat, today));
      }
    }
  });
  if (fam.overall.sweep) {
    const s = familyStreaks.overall;
    const bonus = recordFamilyBonusSweep(today); // counts this date once (set), syncs to all devices
    const unlocked = bonus.added && bonus.stats.unlocked;
    const reward = unlocked ? bonus.stats.totalSweeps : 0;
    if (advanceStreak(s, today, { freezable: false, family: true })) {
      if (!awardTiers("family-overall", {}, s.current)) {
        showToast("🏆 Whole Family Clean Sweep! " + s.current + "-day family streak 🔥", "family");
      }
      newSweeps.push(makeSweep("overall", null, today, reward));
    } else if (unlocked) {
      newSweeps.push(makeSweep("overall", null, today, reward));
    }
    if (unlocked) showToast("🎉 10 / 10 — Family Reward Unlocked! " + FAMILY_REWARD_IDEAS.charAt(0).toUpperCase() + FAMILY_REWARD_IDEAS.slice(1) + "!", "family");
  }
  markBreaks(); // v45: remember real missed days so a stale device can't revive a broken streak
  save();
  if (newSweeps.length) handleNewSweeps(newSweeps); // record + share + celebrate (one overlay for all)
}

function canUseFreeze(person, category) {
  if (!FREEZE_CATEGORIES.includes(category)) return false; // Hygiene can never be frozen
  if (!PEOPLE.includes(person) || (streakFreezes[person] || 0) < 1) return false;
  const s = categoryStreaks[person][category];
  if (!(s.current > 0 && s.lastDate)) return false;
  if (s.lastDate === yesterdayStr()) return true;
  // v43: also when exactly one scheduled day was missed and the days in between had no tasks
  return s.lastDate < todayStr() && scheduledBetween(person, category, s.lastDate, todayStr()) === 1;
}

function applyFreeze(person, category) {
  if (!currentUser || !(isParent() || currentUser === person)) return;
  if (!canUseFreeze(person, category)) return;
  const s = categoryStreaks[person][category];
  streakFreezes[person] -= 1;
  addFreezeUse(person, "bridge|" + person + "|" + category + "|" + (s.lastDate || ""));
  s.lastDate = todayStr();
  s.frozenDate = todayStr();
  save();
  showToast("❄️ Streak Freeze used on " + person + "'s " + getIcon(category) + " " + category + " streak!", "freeze");
  render();
}

function bankFreeze(person) {
  if (!isParent() || !PEOPLE.includes(person)) return;
  streakFreezes[person] = (streakFreezes[person] || 0) + 1;
  addFreezeGrant(person, "manual|" + streakDeviceId + "|" + Date.now() + "|" + Math.random().toString(36).slice(2, 7));
  save();
  showToast("❄️ Banked a Streak Freeze for " + person + "!", "freeze");
  render();
}

function getFilteredTasks() {
  // v62: snoozed tasks are hidden on the dates inside their snooze range.
  const visible = snoozes.length ? tasks.filter(t => !isTaskSnoozed(t, getTaskDate(t))) : tasks;
  if (viewFilter === "all") return visible;
  return visible.filter(t => t.person === viewFilter);
}

function getIcon(cat) {
  const found = categories.find(c => c.name === cat);
  return found ? found.icon : "✨";
}

function personClass(name) {
  return `person-${name}`;
}

function formatDue(dueTime) {
  if (!dueTime) return "";
  const [h, m] = dueTime.split(":");
  const hour = +h % 12 || 12;
  const ampm = +h >= 12 ? "PM" : "AM";
  return `${hour}:${m} ${ampm}`;
}

function formatDays(days) {
  if (!days || days.length === 7) return "Daily";
  if (days.length === 0) return "";
  if (days.length === 5 && [1, 2, 3, 4, 5].every(d => days.includes(d))) return "Weekdays";
  return days.map(d => dayNames[d]).join(" ");
}

function switchToTab(tab) {
  if (tab === "catalog" && !canSeeCatalog()) tab = "overview"; // v68: parents only
  if (tab !== "catalog") catalogSelectedKey = null;
  document.querySelector(".tabs button.active")?.classList.remove("active");
  document.querySelector(`.tabs button[data-tab="${tab}"]`)?.classList.add("active");
  currentTab = tab;
  render();
}

function showLogin() {
  app.style.display = "none";
  loginScreen.style.display = "flex";
  applyActiveTheme();
  refreshAvatarLabels();
  if (floatingAdd) floatingAdd.style.display = "none";
  const sb0 = document.getElementById("settingsBtn");
  if (sb0) sb0.style.display = "none";
  syncCatalogTab(); // v68
}

function showApp() {
  loginScreen.style.display = "none";
  app.style.display = "block";
  applyActiveTheme();
  refreshAvatarLabels();
  userSelect.value = viewFilter;
  if (floatingAdd) {
    floatingAdd.style.display = canOpenAddTask() ? "block" : "none"; // v59: kids can add their own tasks
  }
  const sb = document.getElementById("settingsBtn");
  if (sb) sb.style.display = isParent() ? "" : "none";
  syncCatalogTab(); // v68: Catalog tab is parents-only
  syncTaskFreezeVisibility(editingTaskId ? tasks.find(t => String(t.id) === String(editingTaskId)) : null);
}

function openAddModal(task = null) {
  if (task) {
    if (!canModifyTask(task)) return; // v59: kids can edit only tasks they created themselves
  } else if (!canOpenAddTask()) return;
  editingTaskId = task ? task.id : null;
  document.getElementById("taskTitle").value = task ? task.title : "";
  document.getElementById("taskCategory").value = task ? task.category : "Hygiene";
  document.getElementById("taskPerson").value = isKid() ? currentUser : (task ? task.person : (viewFilter !== "all" ? viewFilter : (currentUser || "Ben")));
  lockAssigneeForKid(); // v59
  syncTaskAssigneeDropdown(); // v70
  document.getElementById("taskDue").value = task && task.dueTime ? task.dueTime : "15:30";
  document.getElementById("taskEarnsFreeze").checked = Boolean(isParent() && task && !isKidCreatedTask(task) && task.earnsFreeze);
  syncTaskFreezeVisibility(task);
  document.querySelectorAll("#dayCheckboxes input").forEach(cb => {
    cb.checked = task && task.days ? task.days.includes(+cb.value) : true;
  });
  const repeatVal = task && task.repeating === false ? "once" : "repeating";
  document.querySelector(`input[name="repeat"][value="${repeatVal}"]`).checked = true;
  document.querySelector("#addModal h3").textContent = task ? "Edit Task" : "Add Task";
  document.getElementById("saveAdd").textContent = task ? "Save" : "Add";
  const delBtn = document.getElementById("deleteTaskBtn"); // v56: edit mode only; v59: parents, or a kid's own self-created task
  if (delBtn) delBtn.style.display = (task && canModifyTask(task)) ? "block" : "none";
  setupSnoozeSection(task); // v62: parents-only Snooze section (edit mode only)
  addModal.style.display = "flex";
}

function closeAddModal() {
  addModal.style.display = "none";
  if (typeof document.querySelectorAll === "function") closeAssigneeDropdowns(null);
  editingTaskId = null;
  const delBtn = document.getElementById("deleteTaskBtn");
  if (delBtn) delBtn.style.display = "none";
  const snz = document.getElementById("snoozeSection"); // v62
  if (snz) snz.style.display = "none";
}

// ===== v56: parents-only task deletion, synced with tombstones =====
function deleteTask(taskId) {
  if (taskId == null || taskId === "") return false;
  const idx = tasks.findIndex(t => String(t.id) === String(taskId));
  if (idx < 0) return false;
  const task = tasks[idx];
  if (!canModifyTask(task)) return false; // v59: kids can delete only tasks they created themselves
  if (typeof confirm === "function" && !confirm('Delete "' + task.title + '"?')) return false;
  const wasAlexa = task.source === "alexa" && !isHubTask(task);
  const src = isHubTask(task) ? "hub" : (wasAlexa ? "alexa" : "app");
  deletedTasks[String(task.id)] = { id: task.id, deleted: true, updatedAt: new Date().toISOString(), source: src, title: task.title, person: task.person || task.assignee || "", dueDate: getTaskDate(task) };
  tasks.splice(idx, 1);
  try { delete taskFlags[taskKey(task)]; } catch (e) {}
  lastLocalEditAt = Date.now();
  updateStreaks();
  save();
  publishTasksToMqtt();
  if (wasAlexa) syncChoreToAlexa("deleted", task.title, task.person || ""); // v49 webhook; never for manual "app" or hub-only tasks
  return true;
}

function deleteEditingTask() {
  if (editingTaskId == null) return false; // deleteTask() enforces canModifyTask
  const ok = deleteTask(editingTaskId);
  if (ok) { closeAddModal(); render(); }
  return ok;
}

function saveNewTaskV70() {
  if (!canOpenAddTask()) return;
  const title = document.getElementById("taskTitle").value.trim();
  const category = document.getElementById("taskCategory").value;
  let person = document.getElementById("taskPerson").value;
  if (isKid()) person = currentUser; // v59: kids can only assign tasks to themselves
  const dueTime = document.getElementById("taskDue").value;
  const days = Array.from(document.querySelectorAll("#dayCheckboxes input:checked")).map(cb => +cb.value);
  const repeating = document.querySelector('input[name="repeat"]:checked').value === "repeating";
  const earnsFreeze = Boolean(isParent() && document.getElementById("taskEarnsFreeze") && document.getElementById("taskEarnsFreeze").checked);
  if (!title) {
    alert("Please enter a task title");
    return;
  }

  if (editingTaskId) {
    const task = tasks.find(t => String(t.id) === String(editingTaskId));
    if (task && !canModifyTask(task)) return; // v59: kids can edit only tasks they created themselves
    const dueBeforeEdit = task ? (task.dueTime || "") : "";
    if (task) {
      if (isKid()) { task.assignee = currentUser; person = currentUser; }
      const repeatBeforeEdit = {
        app: ovIsAppSeries(task), title: task.seriesTitle || task.title, category: task.seriesCategory || task.category || "Chores",
        days: Array.isArray(task.days) ? task.days.map(Number) : [0, 1, 2, 3, 4, 5, 6], repeating: task.repeating !== false
      };
      const personBeforeEdit = task.person || task.assignee || "";
      if (isParent() && !PEOPLE.includes(person)) {
        if (personBeforeEdit && !PEOPLE.includes(personBeforeEdit)) person = personBeforeEdit;
        else { alert("Please choose who this task is assigned to"); return; }
      }
      delete taskFlags[taskKey(task)];
      task.earnsFreeze = Boolean(isParent() && !isKidCreatedTask(task) && earnsFreeze);
      task.title = title;
      task.category = category;
      task.person = person;
      if (isParent()) {
        if (person !== personBeforeEdit) {
          task.assignee = person;
          recordManualAssignee(task, personBeforeEdit);
        }
      }
      task.dueTime = dueTime;
      task.days = days;
      task.repeating = repeating;
      rememberFlags(task);
      task.updatedAt = new Date().toISOString(); // v55: edits sync to the other devices (newest updatedAt wins)
      recordInstanceDueEdit(task, dueBeforeEdit); // v69: a one-instance due-time edit stays ahead of older series overrides
      replaceModalRecurrence(task, repeatBeforeEdit, days, repeating);
      lastLocalEditAt = Date.now();
      publishTasksToMqtt();
    }
  } else {
    const viaAlexa = Boolean(!isKid() && KID_NAMES.includes(person) && (mqttIsLive() || flespiToken || (gasWebhookUrl && gasWebhookSecret))); // v49: Apps Script webhook also counts // was: mqttIsLive() || (webhookUrl && webhookKey). DEPRECATED: browser→api2.cursor.sh webhook, main check-off path through v36; kept from v37 to v44 only as a silent fallback when MQTT was offline; replaced by Flespi MQTT sync (v37). Commented out in v45 for reference.
    const newTask = {
      id: Date.now(),
      title,
      category,
      person,
      done: false,
      source: viaAlexa ? "alexa" : "app",
      dueTime,
      days,
      repeating,
      dueDate: todayStr(),
      earnsFreeze,
      freezeAwarded: false
    };
    if (!isParent()) { newTask.earnsFreeze = false; newTask.freezeAwarded = false; }
    if (isKid()) { newTask.source = "app"; newTask.assignee = currentUser; } // v59: kid-added tasks stay manual (never Alexa)
    if (newTask.source === "app") newTask.createdBy = currentUser; // v59: who created it
    rememberFlags(newTask);
    tasks.push(newTask);
    lastLocalEditAt = Date.now();
    if (viaAlexa) {
      publishTasksToMqtt();
      publishPendingAlexaAction("add", newTask, false);
    } else {
      // v55: manual task -> share over family/hub/tasks only; never pending_alexa or the Apps Script webhook.
      newTask.updatedAt = new Date().toISOString();
      publishTasksToMqtt();
    }
    if (viaAlexa && KID_NAMES.includes(person)) syncChoreToAlexa("added", newTask.title, newTask.person || ""); // v49: fire-and-forget Apps Script webhook; v55: never for manual source "app" tasks
    // notifyAlexaNewTask(newTask); // DEPRECATED: browser→api2.cursor.sh webhook, main check-off path through v36; kept from v37 to v44 only as a silent fallback when MQTT was offline; replaced by Flespi MQTT sync (v37). Commented out in v45 for reference.
  }
  save();
  closeAddModal();
  const tabMap = { "Hygiene": "hygiene", "School Prep": "school", "Homework": "homework", "Chores": "chores" };
  if (tabMap[category]) {
    switchToTab(tabMap[category]);
  } else {
    render();
  }
}

function openSettings() {
  if (!isParent()) return; // Alexa Sync Settings are parents-only
  // DEPRECATED: browser→api2.cursor.sh webhook, main check-off path through v36; kept from v37 to v44 only as a silent fallback when MQTT was offline; replaced by Flespi MQTT sync (v37). Commented out in v45 for reference.
  // document.getElementById("webhookUrl").value = webhookUrl;
  // document.getElementById("webhookKey").value = webhookKey;
  document.getElementById("flespiToken").value = flespiToken;
  document.getElementById("gasWebhookUrl").value = gasWebhookUrl; // v49
  document.getElementById("gasWebhookSecret").value = gasWebhookSecret; // v49
  renderSnoozeSettings(); // v62
  tvEditingDefId = null; tvDeletePending = null; renderTvRewardsSettings(); // v63
  settingsModal.style.display = "flex";
  settingsModal.scrollTop = 0;
  const settingsCard = settingsModal.querySelector(".modal-card");
  if (settingsCard) settingsCard.scrollTop = 0;
  updateSettingsScrollbar();
}
// Mobile browsers often hide native scrollbars; keep this indicator visible while Settings is open.
function updateSettingsScrollbar() {
  if (!settingsModal || settingsModal.style.display === "none") return;
  const card = settingsModal.querySelector(".modal-card");
  const bar = document.getElementById("settingsScrollbar");
  const thumb = document.getElementById("settingsScrollbarThumb");
  if (!card || !bar || !thumb) return;
  const range = card.scrollHeight - card.clientHeight;
  if (range <= 1) { bar.style.display = "none"; return; }
  const c = card.getBoundingClientRect(), m = settingsModal.getBoundingClientRect();
  const height = Math.max(0, c.height - 24);
  const thumbHeight = Math.min(height, Math.max(36, height * card.clientHeight / card.scrollHeight));
  bar.style.display = "block";
  bar.style.top = (c.top - m.top + settingsModal.scrollTop + 12) + "px";
  bar.style.left = (c.right - m.left + settingsModal.scrollLeft - 12) + "px";
  bar.style.height = height + "px";
  thumb.style.height = thumbHeight + "px";
  thumb.style.transform = "translateY(" + ((height - thumbHeight) * card.scrollTop / range) + "px)";
}
(() => {
  if (!settingsModal) return;
  const card = settingsModal.querySelector(".modal-card");
  const bar = document.getElementById("settingsScrollbar");
  const thumb = document.getElementById("settingsScrollbarThumb");
  if (!card || !bar || !thumb) return;
  card.addEventListener("scroll", updateSettingsScrollbar, { passive: true });
  settingsModal.addEventListener("scroll", updateSettingsScrollbar, { passive: true });
  window.addEventListener("resize", updateSettingsScrollbar);
  if (typeof ResizeObserver !== "undefined") {
    const observer = new ResizeObserver(updateSettingsScrollbar);
    observer.observe(card);
    Array.from(card.children).forEach(child => observer.observe(child));
  }
  let dragging = false, grab = 0;
  const move = e => {
    if (!dragging) return;
    const b = bar.getBoundingClientRect();
    const travel = b.height - thumb.getBoundingClientRect().height;
    if (travel > 0) card.scrollTop = Math.max(0, Math.min(1, (e.clientY - b.top - grab) / travel)) * (card.scrollHeight - card.clientHeight);
    updateSettingsScrollbar();
  };
  bar.addEventListener("pointerdown", e => {
    dragging = true;
    grab = e.target === thumb ? e.clientY - thumb.getBoundingClientRect().top : thumb.getBoundingClientRect().height / 2;
    if (bar.setPointerCapture) bar.setPointerCapture(e.pointerId);
    e.preventDefault();
    e.stopPropagation();
    move(e);
  });
  bar.addEventListener("pointermove", move);
  ["pointerup", "pointercancel", "lostpointercapture"].forEach(type => bar.addEventListener(type, () => { dragging = false; }));
  bar.addEventListener("click", e => e.stopPropagation());
})();

function closeSettings() {
  settingsModal.style.display = "none";
}

function saveSettings() {
  if (!isParent()) return;
  // DEPRECATED: browser→api2.cursor.sh webhook, main check-off path through v36; kept from v37 to v44 only as a silent fallback when MQTT was offline; replaced by Flespi MQTT sync (v37). Commented out in v45 for reference.
  // webhookUrl = document.getElementById("webhookUrl").value.trim();
  // webhookKey = document.getElementById("webhookKey").value.trim();
  flespiToken = document.getElementById("flespiToken").value.trim();
  gasWebhookUrl = document.getElementById("gasWebhookUrl").value.trim(); // v49: blank stays blank (disables the webhook)
  gasWebhookSecret = document.getElementById("gasWebhookSecret").value.trim(); // v49
  save();
  closeSettings();
  connectMqtt();
  alert("Settings saved on this device");
}

// Kids may only check/uncheck their OWN tasks; parents can do anyone's.
async function toggleTaskDone(taskId) {
  const task = tasks.find(t => String(t.id) === String(taskId));
  if (!task) return false;
  if (!canEditTask(task)) return false;
  if (isFutureTask(task)) return false; // locked until its due day (parents too)
  task.done = !task.done;
  lastLocalEditAt = Date.now();
  if (isHubTask(task)) { task.updatedAt = new Date().toISOString(); task.completed = task.done; }
  updateStreaks();
  render();
  const action = task.done ? "complete" : "uncomplete";
  if (isHubTask(task)) {
    // Hub-only: tell the other devices via family/hub/tasks, but NEVER queue a pending_alexa action.
    publishTasksToMqtt();
    return true;
  }
  if (isAppTask(task)) {
    // v55: manual task: sync the check-off/uncheck to the other devices, but NEVER queue pending_alexa or call syncChoreToAlexa.
    task.updatedAt = new Date().toISOString();
    task.completed = task.done;
    publishTasksToMqtt();
    save();
    return true;
  }
  if (task.source === "alexa") {
    publishTasksToMqtt();
    publishPendingAlexaAction(action, task, task.done);
    if (task.done === true) syncChoreToAlexa("completed", task.title, task.person || ""); // v49: fire-and-forget; not on uncheck, never for hub-only (returned above)
  }
  // await notifyAlexa(task, task.done); // DEPRECATED: browser→api2.cursor.sh webhook, main check-off path through v36; kept from v37 to v44 only as a silent fallback when MQTT was offline; replaced by Flespi MQTT sync (v37). Commented out in v45 for reference.
  return true;
}

function renderTask(t) {
  const dayLabel = t.repeating ? formatDays(t.days) : "One-time";
  const editable = canModifyTask(t) ? `style="cursor:pointer" data-edit-id="${t.id}"` : ""; // v59: parents, or a kid on a task they created themselves
  const future = isFutureTask(t);
  const mine = canEditTask(t) && !future;
  const lockAttrs = future
    ? 'aria-disabled="true" title="' + esc(opensLabel(t)) + '" style="opacity:0.45; pointer-events:none"'
    : (mine ? 'aria-disabled="false"' : 'aria-disabled="true" title="Only ' + esc(t.person) + ' or a parent can check this off" style="opacity:0.45; pointer-events:none"');
  return `
    <div class="task">
      <div class="check ${t.done && !future ? "done" : ""}${mine ? "" : " locked"}${future ? " future-lock" : ""}" data-id="${t.id}" ${lockAttrs}>${future ? "🔒" : (t.done ? "✓" : "")}</div>
      <div class="title ${t.done ? "done" : ""}" ${editable}>${t.title}${t.earnsFreeze ? ' <small class="freeze-tag">❄️ Extra</small>' : ""} <small class="${personClass(t.person)}">· ${t.person}</small>${t.dueTime ? ` <small class="t-meta">· ${formatDue(t.dueTime)}</small>` : ""}${dayLabel ? ` <small class="t-meta dim">· ${dayLabel}</small>` : ""}${future ? ` <small class="opens-hint">🔒 ${esc(opensLabel(t))}</small>` : ""}</div>
      ${t.source === "alexa" ? '<div class="alexa">Alexa</div>' : ""}
    </div>
  `;
}

function render() {
  applyTaskOverrides(); // v69: series overrides from the Catalog
  syncCatalogTab(); // v68: hides the Catalog tab and leaves it if a kid is logged in
  if (currentUser) scheduleTvAutoTasks();
  if (!currentUser) {
    showLogin();
    return;
  }
  showApp();

  const filtered = getFilteredTasks();
  renderDateBar();
  if (currentTab === "catalog") {
    if (!canSeeCatalog()) { currentTab = "overview"; }
    else { renderCatalog(); return; }
  }
  if (viewingDate() !== todayStr() && currentTab !== "achievements" && currentTab !== "streaks") { renderDayView(viewingDate()); return; }

  if (currentTab === "overview") {
    content.innerHTML = categories.map(cat => {
      const catTasks = filtered.filter(t => t.category === cat.name && getTaskDate(t) === todayStr());
      const done = catTasks.filter(t => t.done).length;
      const pct = catTasks.length ? Math.round((done / catTasks.length) * 100) : 0;
      return `
        <div class="card overview-card jump-area" data-tab="${cat.tab}"${jumpAttrs(viewFilter === "all" ? "Family" : viewFilter, cat.name)}>
          <div class="section-title"><span class="icon">${cat.icon}</span> ${cat.name}</div>
          <div>${done} / ${catTasks.length} done today</div>
          <div class="progress"><div class="progress-bar" style="width:${pct}%"></div></div>
        </div>
      `;
    }).join("") + renderStreakSummary();

    document.querySelectorAll(".overview-card").forEach(card => {
      card.style.cursor = "pointer";
      card.onclick = () => switchToTab(card.dataset.tab);
    });
  } else if (currentTab === "achievements") {
    content.innerHTML = renderAchievements();
  } else if (currentTab === "streaks") {
    content.innerHTML = renderStreakTracker(PEOPLE, true);
  } else {
    const cat = currentTab === "school" ? "School Prep" : currentTab.charAt(0).toUpperCase() + currentTab.slice(1);
    const catTasks = filtered.filter(t => t.category === cat);
    const icon = getIcon(cat);
    // v61: the default (Today) view lists only Yesterday and Today. Older days (and any other day) are opened
    // with the date picker / day arrows, where that day's tasks still render and can be checked off.
    const yStr = yesterdayStr(), tStr = todayStr();
    const groups = groupByDay(catTasks).filter(g => g.date === tStr || g.date === yStr);
    const freezeTarget = viewFilter !== "all" ? viewFilter : currentUser;
    const freezeBtn = (freezeTarget && canUseFreeze(freezeTarget, cat) && (isParent() || currentUser === freezeTarget))
      ? '<button class="mini-btn freeze-btn" data-use-freeze="' + freezeTarget + '|' + cat + '">❄️ Use Freeze</button>' : "";

    content.innerHTML = `
      <div class="section-title" style="display:flex; justify-content:space-between; align-items:center;">
        <span><span class="icon">${icon}</span> ${cat}</span>
        <span style="display:flex; gap:0.4rem; align-items:center;">${freezeBtn}<button id="syncNow" class="sync-btn">Sync</button></span>
      </div>
      ${groups.length ? groups.map(g => {
        g.tasks = sortByDueTime(g.tasks);
        const isToday = g.date === todayStr();
        const collapsed = !isToday ? "collapsed" : "";
        return `
          <div class="day-group ${collapsed}" data-date="${g.date}">
            <div class="day-header">
              <span>${formatDayLabel(g.date)}</span>
              <span class="day-count">${g.tasks.filter(t => t.done).length} / ${g.tasks.length}</span>
            </div>
            <div class="day-body card" style="margin-top:0;">
              ${g.tasks.map(renderTask).join("")}
            </div>
          </div>
        `;
      }).join("") : "<div class='card'><p class='muted-p'>No tasks yet</p></div>"}
    `;

    document.getElementById("syncNow")?.addEventListener("click", async () => {
      const btn = document.getElementById("syncNow");
      btn.textContent = "Syncing...";
      await loadFromChoresJson(true);
      render();
    });

    document.querySelectorAll(".day-header").forEach(header => {
      header.onclick = () => {
        header.parentElement.classList.toggle("collapsed");
      };
    });

    document.querySelectorAll(".check").forEach(el => {
      if (el.style.pointerEvents === "none" || el.getAttribute("aria-disabled") === "true") return;
      el.onclick = (e) => {
        e.stopPropagation();
        return toggleTaskDone(el.dataset.id);
      };
    });

    document.querySelectorAll("[data-edit-id]").forEach(el => {
        el.onclick = () => {
          const task = tasks.find(t => String(t.id) === String(el.dataset.editId));
        if (task && canModifyTask(task)) openAddModal(task);
        };
      });
  }
  { const tvHtml = renderTvPanel(); if (tvHtml) { content.insertAdjacentHTML("afterbegin", tvHtml); bindTvPanel(); } } // v67: keep existing task and navigation event handlers
  applyJumpHighlight(); // v50
}

function renderFamilyBonusCard() {
  const today = todayStr();
  const st = getFamilyStatus(today);
  const o = st.overall;
  const pct = o.total ? Math.round((o.done / o.total) * 100) : 0;
  const fs = familyStreaks.overall;
  const liveFam = liveFamilyStreak(fs, null); // v61
  const chips = CATEGORY_NAMES.map(c => {
    const cs = st.categories[c];
    const cls = cs.total === 0 ? "idle" : cs.sweep ? "sweep" : "pending";
    const fc = liveFamilyStreak(familyStreaks.categories[c], c); // v61: pauses on days with no tasks in the category
    return '<span class="sweep-chip jump-area ' + cls + '"' + jumpAttrs("Family", c) + '>' + getIcon(c) + " " + (cs.total ? cs.done + "/" + cs.total : "–") + (cs.sweep ? " ✅" : "") + (fc > 0 ? " 🔥" + fc : "") + "</span>";
  }).join("");
  let msg;
  if (o.sweep) msg = "🏆 Family Clean Sweep! Everyone finished everything today!";
  else if (o.people < 2) msg = "A sweep needs at least 2 people with tasks today.";
  else msg = (o.people - o.donePeople) + " of " + o.people + " people still have tasks to finish.";
  return '<div class="card family-bonus jump-area' + (o.sweep ? " sweep" : "") + '"' + jumpAttrs("Family", "") + '>' +
    '<div class="fb-title"><span class="icon">🌟</span> Whole Family Bonus</div>' +
    '<div class="fb-count"><b>' + o.done + " / " + o.total + "</b> family tasks done today</div>" +
    '<div class="progress"><div class="progress-bar fb-bar" style="width:' + pct + '%"></div></div>' +
     '<div class="fb-pills"><span class="flame-pill jump-area"' + jumpAttrs("Family", "") + '>🔥 Family Streak ' + liveFam + "<small> best " + fs.best + "</small></span></div>" + familyRewardHtml() +
    '<div class="fb-msg">' + msg + "</div>" +
    '<div class="sweep-chips">' + chips + "</div>" +
    "</div>";
}

function renderCatPill(person, cat) {
  const s = categoryStreaks[person][cat];
  const today = todayStr();
  const n = displayStreak(s, cat, person);
  const frozen = s.frozenDate === today;
  const doneToday = s.lastDate === today && !frozen;
  const cls = frozen ? "frozen" : doneToday ? "done" : n > 0 ? "active" : "idle";
  let extra = "";
  if (cat === "Hygiene") extra = '<span class="nofreeze" title="Hygiene is non-negotiable - no Streak Freeze">🔒 No freeze</span>';
  if (frozen) extra = '<span class="frozen-tag">❄️ Frozen today</span>';
  else if (doneToday) extra += ' <span class="done-tag">✅ Done</span>';
  if (canUseFreeze(person, cat) && (isParent() || currentUser === person)) {
    extra += '<button class="mini-btn freeze-btn" data-use-freeze="' + person + "|" + cat + '">❄️ Use Freeze</button>';
  }
  return '<div class="cat-pill jump-area ' + cls + '"' + jumpAttrs(person, cat) + '><div class="cp-top"><span class="cp-icon">' + getIcon(cat) + '</span><span class="cp-name">' + cat + "</span></div>" +
    '<div class="cp-n">🔥 ' + n + "<small> best " + s.best + '</small></div><div class="cp-extra">' + extra + "</div></div>";
}

// ===== v43: streak tracker =====
const TRACK_COLS = [{ key: null, name: "Overall", icon: "🔥" }].concat(categories.map(c => ({ key: c.name, name: c.name, icon: c.icon })));

function streakObjFor(person, category) {
  return category ? categoryStreaks[person][category] : streaks[person];
}

function trackerInfo(person, category) {
  const s = streakObjFor(person, category);
  const today = todayStr();
  const live = displayStreak(s, category, person);
  const todays = getRequiredTasks(person, category, today);
  const left = todays.filter(t => !t.done).length;
  const frozen = Boolean(category && s.frozenDate === today);
  const doneToday = s.lastDate === today && !frozen;
  const never = category ? !everHasCategory(person, category) : !everHasCategory(person, null);
  let todayText, todayKind;
  if (frozen) { todayText = "❄️ Frozen today"; todayKind = "frozen"; }
  else if (todays.length > 0 ? left === 0 : doneToday) { todayText = "✅ Done today"; todayKind = "done"; }
  else if (todays.length > 0) { todayText = "Today: " + left + " left"; todayKind = "left"; }
  else if (dayOutcome(person, category, today) === "empty") { todayText = "No tasks today · streak paused ⏸️"; todayKind = "paused"; }
  else { todayText = "No tasks today"; todayKind = "idle"; } // can't confirm this was a no-task day (tasks not synced)
  const broken = s.current > 0 && live === 0;
  return { s, live, best: s.best || 0, left, total: todays.length, frozen, doneToday, never, todayText, todayKind, broken, prog: tierProgress(live) };
}

function tierName(t) { return t ? t.tier.charAt(0).toUpperCase() + t.tier.slice(1) : "No tier yet"; }

function renderTrackerCell(person, col, compact) {
  const info = trackerInfo(person, col.key);
  if (info.never) {
    return '<div class="trk-cell trk-never jump-area"' + jumpAttrs(person, col.key || "") + '><div class="trk-dash">—</div><div class="trk-sub">No ' + esc(col.name) + ' tasks</div></div>';
  }
  const p = info.prog;
  const tierBadge = p.tier ? '<span class="trk-tier tier-' + p.tier.tier + '">' + p.tier.emoji + " " + tierName(p.tier) + "</span>" : '<span class="trk-tier trk-notier">No tier yet</span>';
  const cls = "trk-cell jump-area" + (info.todayKind === "done" ? " is-done" : info.frozen ? " is-frozen" : info.live > 0 ? " is-active" : "");
  return '<div class="' + cls + '"' + jumpAttrs(person, col.key || "") + '>' +
    '<div class="trk-top"><span class="trk-days">🔥 ' + info.live + '<small> day' + (info.live === 1 ? "" : "s") + '</small></span>' + tierBadge + "</div>" +
    '<div class="trk-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + p.pct + '"><div class="trk-fill" style="width:' + p.pct + '%"></div></div>' +
    '<div class="trk-next">' + esc(p.text) + "</div>" +
    '<div class="trk-today trk-' + info.todayKind + '">' + esc(info.todayText) + (info.broken ? ' <span class="trk-broken">· streak reset</span>' : "") + "</div>" +
    (info.best > 0 ? '<div class="trk-sub">Best: ' + info.best + " day" + (info.best === 1 ? "" : "s") + "</div>" : "") +
    "</div>";
}

function renderTrackerPerson(person) {
  return '<div class="card trk-person"><div class="streak-head jump-area"' + jumpAttrs(person, "") + '><span class="avatar-chip" aria-hidden="true">' + avatarHtml(person) + '</span><strong class="' + personClass(person) + '">' + esc(person) + "</strong>" +
    '<span class="freeze-pill' + (streakFreezes[person] > 0 ? " has" : "") + '" title="Banked Streak Freezes">❄️ ' + (streakFreezes[person] || 0) + "</span></div>" +
    '<div class="trk-grid">' + TRACK_COLS.map(col => '<div class="trk-item jump-area"' + jumpAttrs(person, col.key || "") + '><div class="trk-cat">' + col.icon + " " + esc(col.name) + "</div>" + renderTrackerCell(person, col) + "</div>").join("") + "</div></div>";
}

function renderTrackerMatrix() {
  const head = '<div class="trk-mrow trk-mhead"><div class="trk-mname"></div>' + TRACK_COLS.map(c => '<div class="trk-mcell-h">' + c.icon + "<span>" + esc(c.name) + "</span></div>").join("") + "</div>";
  const rows = PEOPLE.map(p => '<div class="trk-mrow"><div class="trk-mname jump-area"' + jumpAttrs(p, "") + '><span class="avatar-chip" aria-hidden="true">' + avatarHtml(p) + '</span><strong class="' + personClass(p) + '">' + esc(p) + "</strong></div>" +
    TRACK_COLS.map(col => '<div class="trk-mcell jump-area"' + jumpAttrs(p, col.key || "") + '>' + renderTrackerCell(p, col, true) + "</div>").join("") + "</div>").join("");
  return '<div class="card trk-matrix-wrap"><div class="trk-matrix">' + head + rows + "</div></div>";
}

// v44: order = selected person (person filter, else logged-in user), then Family, then the other individuals.
function trackerFocusPerson() {
  if (viewFilter && viewFilter !== "all" && PEOPLE.includes(viewFilter)) return viewFilter;
  if (currentUser && PEOPLE.includes(currentUser)) return currentUser;
  return null;
}

function renderFamilyStreakSection() {
  return '<div class="section-title jump-area"' + jumpAttrs("Family", "") + '><span class="icon">🌟</span> Family</div>' + renderFamilyBonusCard();
}

function renderStreakTracker(people, withMatrix) {
  let html = '<div class="section-title"><span class="icon">📈</span> Streak Tracker</div>';
  if (withMatrix) {
    const focus = trackerFocusPerson();
    if (focus) html += renderTrackerPerson(focus);
    html += renderFamilyStreakSection();
    html += PEOPLE.filter(p => p !== focus).map(renderTrackerPerson).join("");
    html += '<details class="trk-all"><summary>Show everyone side by side</summary>' + renderTrackerMatrix() + '</details>';
  } else {
    html += people.filter(p => PEOPLE.includes(p)).map(renderTrackerPerson).join("");
  }
  return html +
    '<p class="trk-legend muted-p">Tiers: ' + TIERS.map(t => t.emoji + " " + tierName(t) + " " + t.days + "d").join(" · ") + '. A day with no tasks in a category (weekends, school holidays) pauses that streak: the count stays the same until the next day with tasks. "—" = never has tasks in that category.</p>';
}

function renderStreakSummary() {
  const people = viewFilter === "all" ? PEOPLE : [viewFilter];
  return '<div class="section-title"><span class="icon">🔥</span> Streaks</div>' + renderFamilyBonusCard() + people.map(p => {
    if (!PEOPLE.includes(p)) return "";
    const live = displayStreak(streaks[p], null, p);
    const bank = isParent() ? '<button class="mini-btn freeze-btn" data-bank-freeze="' + p + '">+❄️ Bank Freeze</button>' : "";
    return '<div class="card streak-card">' +
      '<div class="streak-head jump-area"' + jumpAttrs(p, "") + '><span class="avatar-chip" aria-hidden="true">' + avatarHtml(p) + '</span><strong class="' + personClass(p) + '">' + p + "</strong>" +
      '<span class="flame-pill jump-area"' + jumpAttrs(p, "") + '>🔥 ' + live + "<small> best " + streaks[p].best + "</small></span>" +
      '<span class="freeze-pill' + (streakFreezes[p] > 0 ? " has" : "") + '" title="Banked Streak Freezes">❄️ ' + streakFreezes[p] + "</span>" + bank + "</div>" +
      '<div class="cat-pills">' + CATEGORY_NAMES.map(c => renderCatPill(p, c)).join("") + "</div></div>";
  }).join("") + renderStreakTracker(people, false);
}

function tierBadgeHtml(a) {
  const t = tierForDays(a.days);
  const fam = a.scope.indexOf("family") === 0;
  // v51: a badge opens the section it was earned in (today)
  const badgeJump = jumpAttrs(fam ? "Family" : (PEOPLE.includes(a.person) ? a.person : "Family"), a.scope.indexOf("category") >= 0 ? (a.category || "") : "");
  let sub;
  if (a.scope === "person-category") sub = getIcon(a.category) + " " + a.category;
  else if (a.scope === "person-overall") sub = "🔥 All tasks";
  else if (a.scope === "family-category") sub = "🌟 " + getIcon(a.category) + " " + a.category + " sweep";
  else sub = "🏆 Whole family sweep";
  return '<div class="tier-badge jump-area tier-' + t.tier + (fam ? " family-badge" : "") + '"' + badgeJump + '><span class="tb-emoji">' + t.emoji + '</span><span class="tb-text"><b>' + t.label + "</b><small>" + sub + "</small></span></div>";
}

function byDaysDesc(a, b) {
  return b.days - a.days || String(a.category || "").localeCompare(String(b.category || ""));
}

function renderAchievements() {
  const today = todayStr();
  const st = getFamilyStatus(today);
  const o = st.overall;
  const famAch = achievements.filter(a => a.scope.indexOf("family") === 0);
  const famOverall = famAch.filter(a => a.scope === "family-overall").sort(byDaysDesc);
  const famCats = famAch.filter(a => a.scope === "family-category").sort(byDaysDesc);
  const famHtml = famAch.length ? famOverall.concat(famCats).map(tierBadgeHtml).join("") : "<p class='muted-p'>No family sweeps yet. When everyone finishes every task in a day, you all earn a Family Clean Sweep!</p>";
  const pct = o.total ? Math.round((o.done / o.total) * 100) : 0;
  const famCard = '<div class="card family-bonus jump-area' + (o.sweep ? " sweep" : "") + '"' + jumpAttrs("Family", "") + '>' +
    '<div class="fb-count"><b>' + o.done + " / " + o.total + "</b> family tasks done today" + (o.sweep ? " 🏆" : "") + "</div>" +
    '<div class="progress"><div class="progress-bar fb-bar" style="width:' + pct + '%"></div></div>' + familyRewardHtml() +
    '<div class="fb-msg">' + (o.sweep ? "Clean Sweep unlocked today!" : o.people < 2 ? "Needs at least 2 people with tasks today." : (o.people - o.donePeople) + " more to finish for today's sweep.") + "</div>" +
    '<div class="badge-grid">' + famHtml + "</div></div>";

  const people = viewFilter === "all" ? PEOPLE : [viewFilter];
  const personHtml = people.map(p => {
    if (!PEOPLE.includes(p)) return "";
    const mine = achievements.filter(a => a.person === p);
    const overall = mine.filter(a => a.scope === "person-overall").sort(byDaysDesc);
    const cats = mine.filter(a => a.scope === "person-category").sort(byDaysDesc);
    const body = mine.length ? '<div class="badge-grid">' + overall.concat(cats).map(tierBadgeHtml).join("") + "</div>" : "<p class='muted-p'>No badges yet - finish a category today for a 🥉 Bronze!</p>";
    return '<div class="card"><div class="streak-head jump-area"' + jumpAttrs(p, "") + '><span class="avatar-chip" aria-hidden="true">' + avatarHtml(p) + '</span><strong class="' + personClass(p) + '">' + p + '</strong><span class="freeze-pill' + (streakFreezes[p] > 0 ? " has" : "") + '">❄️ ' + streakFreezes[p] + "</span></div>" + body + "</div>";
  }).join("");

  return '<div class="section-title"><span class="icon">🏆</span> Achievements</div>' +
    '<div class="section-title"><span class="icon">🌟</span> Whole Family Bonus</div>' + famCard +
    '<div class="section-title"><span class="icon">🏅</span> Badges</div>' + personHtml +
    '<div class="section-title">How streaks &amp; achievements work</div>' +
    '<div class="card how-card">' +
    "<p><strong>🔥 Streaks:</strong> Finish <strong>all</strong> of a person's tasks in a category (🪥 Hygiene, 🎒 School Prep, 📝 Homework, 🧹 Chores) to grow that category's streak. Finishing everything across all categories grows the overall streak. Missing a day resets it. A day with <strong>no tasks</strong> in a category <strong>pauses</strong> that streak (it holds its count, with no +1 and no reset), including today; it only ends when an assigned task goes unfinished. A category a person never has shows —.</p>" +
    "<p><strong>Metal tiers</strong> (for each category and overall): 🥉 Bronze 1 day · 🥈 Silver 3 days · 🥇 Gold 7 days · 💎 Platinum 14 days · 💠 Diamond 30 days · 👑 Legend 60 days.</p>" +
    "<p><strong>🌟 Whole Family Bonus:</strong> When <em>everyone</em> who has tasks finishes all of them (at least 2 people), the family earns a 🏆 Clean Sweep and grows the Family Streak. Each category can be swept too, and the same 🥉🥈🥇💎 tiers apply.</p>" +
    "<p><strong>🎁 Family Reward:</strong> Every Whole Family Clean Sweep day counts toward the Total Sweeps counter. Every 10 sweeps (10 / 10) unlocks a Family Reward - movie night, dinner out, or ice cream!</p>" +
    "<p><strong>❄️ Streak Freeze:</strong> Complete an <em>Extra chore</em> (marked when adding a task) to bank a freeze. Use it on 🎒 School Prep, 📝 Homework, or 🧹 Chores to protect a streak, or it auto-saves a streak after one missed day. Extra chores never count against a streak.</p>" +
    "<p><strong>🪥 Hygiene is non-negotiable and cannot use a Streak Freeze.</strong> 🔒</p>" +
    "</div>";
}

// Event listeners
content.addEventListener("click", e => {
  const useBtn = e.target.closest("[data-use-freeze]");
  if (useBtn) {
    e.stopPropagation();
    const parts = useBtn.dataset.useFreeze.split("|");
    applyFreeze(parts[0], parts[1]);
    return;
  }
  const bankBtn = e.target.closest("[data-bank-freeze]");
  if (bankBtn) {
    e.stopPropagation();
    bankFreeze(bankBtn.dataset.bankFreeze);
  }
});
// v50: tap a person's category sub-area to open that section (freeze buttons inside keep their own action)
function handleJumpEvent(e) {
  const t = e.target;
  if (!t || !t.closest) return false;
  if (t.closest("button, a, input, select, summary, .check, [data-edit-id]")) return false;
  const j = t.closest("[data-jump-person]");
  if (!j) return false;
  if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return false;
  if (e.preventDefault) e.preventDefault();
  e.stopPropagation();
  jumpToPersonCategory(j.dataset.jumpPerson, j.dataset.jumpCat || "", j.dataset.jumpTab || "");
  return true;
}
content.addEventListener("click", handleJumpEvent);
content.addEventListener("keydown", handleJumpEvent);
if (floatingAdd) floatingAdd.onclick = () => openAddModal();
document.getElementById("cancelAdd").onclick = closeAddModal;
document.getElementById("saveAdd").onclick = saveNewTask;
{ const delBtn = document.getElementById("deleteTaskBtn"); if (delBtn) delBtn.onclick = deleteEditingTask; } // v56
// v63: parents-only TV Rewards manager
{ const b = document.getElementById("tvSaveReward"); if (b) b.onclick = submitTvRewardForm; }
{ const b = document.getElementById("tvCancelEdit"); if (b) b.onclick = () => { tvEditingDefId = null; renderTvRewardsSettings(); }; }
{ const l = document.getElementById("tvRewardsList"); if (l) l.addEventListener("click", handleTvSettingsClick); }
{ const f = document.getElementById("tvRewardForm"); if (f) {
    f.addEventListener("click", handleTvScheduleClick);
    f.addEventListener("keydown", e => { if (e.target && e.target.id === "tvCustomTitle" && e.key === "Enter") { e.preventDefault(); tvAddCustomTitle(); } });
  } }
["tvWhen_saturday", "tvWhen_weekly", "tvWhen_date"].forEach(id => { const el = document.getElementById(id); if (el) el.addEventListener("change", tvUpdateWhenVisibility); });
["tvKidBen", "tvKidSarah", "tvKidEmma"].forEach(id => { const el = document.getElementById(id); if (el) el.addEventListener("change", () => renderTvTitleChoices()); });
{ const snzBtn = document.getElementById("snoozeBtn"); if (snzBtn) snzBtn.onclick = snoozeEditingTask; } // v62
{ const snzList = document.getElementById("snoozedList"); if (snzList) snzList.addEventListener("click", e => { const b = e.target && e.target.closest && e.target.closest("[data-unsnooze]"); if (b) unsnoozeFromSettings(b.dataset.unsnooze); }); } // v62
document.getElementById("settingsBtn").onclick = openSettings;
document.getElementById("cancelSettings").onclick = closeSettings;
document.getElementById("saveSettings").onclick = saveSettings;
document.getElementById("profileBtn").onclick = openProfile;
document.getElementById("cancelProfile").onclick = closeProfile;
document.getElementById("saveProfile").onclick = saveProfile;
document.getElementById("profileModal").addEventListener("click", e => {
  if (e.target === e.currentTarget) { closeProfile(); return; }
  const av = e.target.closest && e.target.closest(".avatar-opt");
  if (av) {
    chooseAvatar(av.dataset.avatar);
    const custom = document.getElementById("avatarCustom");
    if (custom) custom.value = "";
    return;
  }
  const th = e.target.closest && e.target.closest(".theme-card");
  if (th) { chooseTheme(th.dataset.theme); return; }
  // v52: DiceBear controls
  const t = e.target.closest && e.target.closest("button");
  if (!t || t.disabled) return;
  const d = t.dataset;
  if (d.avatarMode) setAvatarMode(d.avatarMode);
  else if (d.dbStyle) chooseDicebear("style", d.dbStyle);
  else if (d.dbSeed) chooseDicebear("seed", d.dbSeed);
  else if (d.dbRandom) chooseDicebear("random");
  else if (d.dbBg) chooseDicebear("bg", d.dbBg);
  else if (d.dbHair) chooseDicebear("hair", d.dbHair);
  else if (d.dbFrame) chooseDicebear("frame", d.dbFrame);
  else if (d.dbExtra !== undefined) chooseDicebear("extra", d.dbExtra);
});
const dbSeedCustomEl = document.getElementById("dbSeedCustom");
if (dbSeedCustomEl) dbSeedCustomEl.addEventListener("input", e => {
  if (profileDraft && cleanSeed(e.target.value)) {
    chooseDicebear("seed", e.target.value);
    const box = document.getElementById("dicebearControls");
    if (box && box.querySelectorAll) box.querySelectorAll("[data-db-seed]").forEach(b => b.classList.toggle("selected", b.dataset.dbSeed === profileDraft.dicebear.seed));
  }
});
document.getElementById("avatarCustom").addEventListener("input", e => {
  if (cleanAvatar(e.target.value)) chooseAvatar(e.target.value);
});
document.getElementById("loginName").addEventListener("change", () => {
  applyActiveTheme();
  refreshAvatarLabels();
});
// Coming back to the app later the same day: replay any Clean Sweep this person missed.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) checkSweepReplay();
});
window.addEventListener("pageshow", () => checkSweepReplay());

document.getElementById("loginBtn").onclick = () => {
  const name = document.getElementById("loginName").value;
  const pin = document.getElementById("loginPin").value;
  if (users[name] && users[name].pin === pin) {
    currentUser = name;
    viewFilter = name;
    save();
    showApp();
    render();
    checkSweepReplay();
  } else {
    alert("Wrong PIN");
  }
};

document.getElementById("logoutBtn").onclick = () => {
  viewDate = null;
  currentUser = null;
  localStorage.removeItem("familyHubCurrentUser");
  if (document.getElementById("celebrationOverlay")) dismissCelebration();
  showLogin();
};

document.querySelectorAll(".tabs button").forEach(btn => {
  btn.onclick = () => {
    if (btn.dataset.tab === "catalog" && !canSeeCatalog()) { syncCatalogTab(); return; } // v68
    document.querySelector(".tabs button.active")?.classList.remove("active");
    btn.classList.add("active");
    currentTab = btn.dataset.tab;
    if (currentTab !== "catalog") catalogSelectedKey = null;
    render();
  };
});

userSelect.onchange = () => {
  viewFilter = userSelect.value;
  refreshAvatarLabels(); // v54: update the DiceBear picture beside the picker
  save();
  render();
};

document.getElementById("content")?.addEventListener("click", e => {
  const b = e.target && e.target.closest ? e.target.closest("[data-past-freeze],[data-undo-past-freeze]") : null;
  if (!b || b.disabled) return;
  const undo = Boolean(b.dataset.undoPastFreeze);
  const parts = (undo ? b.dataset.undoPastFreeze : b.dataset.pastFreeze).split("|");
  if (undo) undoPastFreeze(parts[0], parts[1], parts[2]);
  else usePastFreeze(parts[0], parts[1], parts[2]);
});

// v42: date bar + date picker wiring (event delegation; touch friendly)
document.getElementById("dateBar").onclick = e => {
  const b = e.target && e.target.closest ? e.target.closest("[data-act]") : null;
  if (!b) return;
  if (b.dataset.act === "pick") openDateModal();
  else if (b.dataset.act === "today") setViewDate(null);
  else if (b.dataset.act === "prev-day") { const d = addDaysStr(viewingDate(), -1); if (d >= earliestPastDate()) setViewDate(d); }
  else if (b.dataset.act === "next-day") { const d = addDaysStr(viewingDate(), 1); if (d <= forecastEnd()) setViewDate(d); }
};
document.getElementById("dateModal").onclick = e => {
  if (e.target === document.getElementById("dateModal")) { closeDateModal(); return; }
  const b = e.target && e.target.closest ? e.target.closest("[data-date],[data-act]") : null;
  if (!b || b.disabled) return;
  if (b.dataset.date) { setViewDate(b.dataset.date); return; }
  if (b.dataset.act === "prev-month") shiftCalMonth(-1);
  else if (b.dataset.act === "next-month") shiftCalMonth(1);
  else if (b.dataset.act === "close-date") closeDateModal();
};

// Initial load
(async () => {
  connectMqtt();
  loadForecast().then(ok => { if (ok && currentUser && isFutureView()) render(); });
  await loadFromChoresJson(true);
  if (currentUser && users[currentUser]) {
    showApp();
    render();
    checkSweepReplay();
  } else {
    showLogin();
  }
})();

// Midnight (HST) rollover: unlock tasks that become due today without a reload.
let lastSeenToday = todayStr();
function checkDayRollover() {
  const now = todayStr();
  if (now === lastSeenToday) return false;
  lastSeenToday = now;
  clearEarlyCheckOffs();
  if (currentUser) { updateStreaks(); render(); }
  return true;
}
setInterval(checkDayRollover, 30000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkDayRollover(); });

// Poll for updates every 2 minutes while the app is open
setInterval(async () => {
  if (currentUser) {
    const changed = await loadFromChoresJson();
    if (Date.now() - forecastLoadedAt > 1800000) await loadForecast();
    if (changed) render();
    checkSweepReplay();
  }
}, 120000);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js?v=' + APP_VERSION.replace('v', ''))
      .then(reg => console.log('Service Worker registered'))
      .catch(err => console.log('SW registration failed', err));
  });
}

// v60: wire up the custom person pickers (login + header).
initPersonDropdowns();
