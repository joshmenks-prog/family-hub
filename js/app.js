const categories = [
  { name: "Hygiene", icon: "🪥", tab: "hygiene" },
  { name: "School Prep", icon: "🎒", tab: "school" },
  { name: "Homework", icon: "📝", tab: "homework" },
  { name: "Chores", icon: "🧹", tab: "chores" }
];

const users = {
  Josh: { role: "parent", pin: "2345" },
  Anne: { role: "parent", pin: "2345" },
  Ben: { role: "kid", pin: "1111" },
  Sarah: { role: "kid", pin: "2222" },
  Emma: { role: "kid", pin: "3333" }
};

const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

let tasks = JSON.parse(localStorage.getItem("familyHubTasks")) || [];
const PEOPLE = ["Ben", "Sarah", "Emma", "Josh", "Anne"];
const CATEGORY_NAMES = categories.map(c => c.name);
// Hygiene is non-negotiable: it can NEVER use or be bridged by a Streak Freeze.
const FREEZE_CATEGORIES = ["School Prep", "Homework", "Chores"];
const APP_VERSION = "v37";
const TIERS = [
  { days: 1, tier: "bronze", emoji: "🥉", label: "1-Day Bronze" },
  { days: 3, tier: "silver", emoji: "🥈", label: "3-Day Silver" },
  { days: 7, tier: "gold", emoji: "🥇", label: "7-Day Gold" },
  { days: 14, tier: "platinum", emoji: "💎", label: "14-Day Platinum" }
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

let currentUser = localStorage.getItem("familyHubCurrentUser") || null;
let viewFilter = localStorage.getItem("familyHubViewFilter") || "all";
let currentTab = "overview";
let webhookUrl = localStorage.getItem("familyHubWebhookUrl") || "";
let webhookKey = localStorage.getItem("familyHubWebhookKey") || "";
let flespiToken = localStorage.getItem("familyHubFlespiToken") || "";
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

function save() {
  localStorage.setItem("familyHubTasks", JSON.stringify(tasks));
  localStorage.setItem("familyHubStreaks", JSON.stringify(streaks));
  localStorage.setItem("familyHubAchievements", JSON.stringify(achievements));
  localStorage.setItem("familyHubCategoryStreaks", JSON.stringify(categoryStreaks));
  localStorage.setItem("familyHubFamilyStreaks", JSON.stringify(familyStreaks));
  localStorage.setItem("familyHubStreakFreezes", JSON.stringify(streakFreezes));
  localStorage.setItem("familyHubTaskFlags", JSON.stringify(taskFlags));
  if (currentUser) localStorage.setItem("familyHubCurrentUser", currentUser);
  localStorage.setItem("familyHubViewFilter", viewFilter);
  localStorage.setItem("familyHubWebhookUrl", webhookUrl);
  localStorage.setItem("familyHubWebhookKey", webhookKey);
  localStorage.setItem("familyHubFlespiToken", flespiToken);
}

function isParent() {
  return currentUser === "Josh" || currentUser === "Anne";
}

function canEditTask(task) {
  if (isParent()) return true;
  return currentUser && task.person === currentUser;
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

// Keep local (non-Alexa) tasks, replace all Alexa tasks with the fresh list.
function mergeAlexaTasks(list) {
  if (!Array.isArray(list) || !list.length) return false;
  const localApp = tasks.filter(t => t.source !== "alexa");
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
  tasks = [...localApp, ...alexa];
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
  const colors = { live: "#00ff9d", connecting: "#ffc400", off: "#666", error: "#ff5c5c" };
  el.textContent = "● " + text;
  el.style.color = colors[state] || "#666";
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
  });
  client.on("message", (topic, payload) => {
    if (topic !== MQTT_TOPIC) return;
    lastMqttMessageAt = Date.now();
    try {
      const data = JSON.parse(payload.toString());
      const list = Array.isArray(data) ? data : (data && data.tasks) || [];
      if (mergeAlexaTasks(list)) render();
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

// Publish the current Alexa-synced task list (retained) so every device and the Alexa sync see it instantly.
function publishTasksToMqtt() {
  if (!mqttIsLive()) return false;
  try {
    mqttClient.publish(MQTT_TOPIC, JSON.stringify(tasks.filter(t => t.source === "alexa")), { qos: 1, retain: true });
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

async function notifyAlexa(task, completed) {
  if (mqttIsLive()) return; // MQTT handles it; webhook is only a silent fallback
  if (!webhookUrl || !webhookKey || task.source !== "alexa") return;
  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${webhookKey}`
      },
      body: JSON.stringify({
        action: completed ? "complete" : "uncomplete",
        assignee: task.person,
        title: task.title,
        dueDate: getTaskDate(task),
        completed: completed
      })
    });
  } catch (e) {
    console.log("Webhook failed", e);
  }
}

async function notifyAlexaNewTask(task) {
  if (mqttIsLive()) return;
  if (!webhookUrl || !webhookKey || !KID_NAMES.includes(task.person)) return;
  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${webhookKey}`
      },
      body: JSON.stringify({
        action: "add",
        assignee: task.person,
        title: task.title,
        category: task.category,
        dueDate: getTaskDate(task),
        dueTime: task.dueTime || "15:30",
        completed: false
      })
    });
  } catch (e) {
    console.log("Webhook (add) failed", e);
  }
}

function taskKey(t) {
  return [getTaskDate(t), String(t.person || t.assignee || "").toLowerCase(), String(t.title || "").trim().toLowerCase()].join("|");
}

function rememberFlags(t) {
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

// Extra chores (earnsFreeze) never block a streak - only regular tasks count.
function getRequiredTasks(person, category, date) {
  return tasks.filter(t => t.person === person && getTaskDate(t) === date && !t.earnsFreeze && (!category || t.category === category));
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
  if (!s.lastDate) {
    s.current = 1;
  } else if (s.lastDate === daysAgoStr(1)) {
    s.current += 1;
  } else if (opts.freezable && FREEZE_CATEGORIES.includes(opts.category) && s.lastDate === daysAgoStr(2) && s.current > 0 && (streakFreezes[opts.person] || 0) >= 1) {
    // Auto-bridge one missed day (never Hygiene).
    streakFreezes[opts.person] -= 1;
    s.current += 1;
    s.frozenDate = daysAgoStr(1);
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

function updateStreaks() {
  const today = todayStr();

  // Bank a Streak Freeze for each newly completed extra chore.
  tasks.forEach(t => {
    if (t.done && t.earnsFreeze && !t.freezeAwarded && PEOPLE.includes(t.person)) {
      t.freezeAwarded = true;
      streakFreezes[t.person] = (streakFreezes[t.person] || 0) + 1;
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
  CATEGORY_NAMES.forEach(cat => {
    if (fam.categories[cat].sweep) {
      const s = familyStreaks.categories[cat];
      if (advanceStreak(s, today, { freezable: false })) awardTiers("family-category", { category: cat }, s.current);
    }
  });
  if (fam.overall.sweep) {
    const s = familyStreaks.overall;
    if (advanceStreak(s, today, { freezable: false })) {
      if (!awardTiers("family-overall", {}, s.current)) {
        showToast("🏆 Whole Family Clean Sweep! " + s.current + "-day family streak 🔥", "family");
      }
    }
  }
  save();
}

function canUseFreeze(person, category) {
  if (!FREEZE_CATEGORIES.includes(category)) return false; // Hygiene can never be frozen
  if (!PEOPLE.includes(person) || (streakFreezes[person] || 0) < 1) return false;
  const s = categoryStreaks[person][category];
  return s.current > 0 && s.lastDate === yesterdayStr();
}

function applyFreeze(person, category) {
  if (!(isParent() || currentUser === person)) return;
  if (!canUseFreeze(person, category)) return;
  const s = categoryStreaks[person][category];
  streakFreezes[person] -= 1;
  s.lastDate = todayStr();
  s.frozenDate = todayStr();
  save();
  showToast("❄️ Streak Freeze used on " + person + "'s " + getIcon(category) + " " + category + " streak!", "freeze");
  render();
}

function bankFreeze(person) {
  if (!isParent() || !PEOPLE.includes(person)) return;
  streakFreezes[person] = (streakFreezes[person] || 0) + 1;
  save();
  showToast("❄️ Banked a Streak Freeze for " + person + "!", "freeze");
  render();
}

function getFilteredTasks() {
  if (viewFilter === "all") return tasks;
  return tasks.filter(t => t.person === viewFilter);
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
  return days.map(d => dayNames[d]).join(" ");
}

function switchToTab(tab) {
  document.querySelector(".tabs button.active")?.classList.remove("active");
  document.querySelector(`.tabs button[data-tab="${tab}"]`)?.classList.add("active");
  currentTab = tab;
  render();
}

function showLogin() {
  app.style.display = "none";
  loginScreen.style.display = "block";
  if (floatingAdd) floatingAdd.style.display = "none";
}

function showApp() {
  loginScreen.style.display = "none";
  app.style.display = "block";
  userSelect.value = viewFilter;
  if (floatingAdd) {
    floatingAdd.style.display = isParent() ? "block" : "none";
  }
}

function openAddModal(task = null) {
  editingTaskId = task ? task.id : null;
  document.getElementById("taskTitle").value = task ? task.title : "";
  document.getElementById("taskCategory").value = task ? task.category : "Hygiene";
  document.getElementById("taskPerson").value = task ? task.person : (viewFilter !== "all" ? viewFilter : (currentUser || "Ben"));
  document.getElementById("taskDue").value = task && task.dueTime ? task.dueTime : "15:30";
  document.getElementById("taskEarnsFreeze").checked = Boolean(task && task.earnsFreeze);
  document.querySelectorAll("#dayCheckboxes input").forEach(cb => {
    cb.checked = task && task.days ? task.days.includes(+cb.value) : true;
  });
  const repeatVal = task && task.repeating === false ? "once" : "repeating";
  document.querySelector(`input[name="repeat"][value="${repeatVal}"]`).checked = true;
  document.querySelector("#addModal h3").textContent = task ? "Edit Task" : "Add Task";
  document.getElementById("saveAdd").textContent = task ? "Save" : "Add";
  addModal.style.display = "flex";
}

function closeAddModal() {
  addModal.style.display = "none";
  editingTaskId = null;
}

function saveNewTask() {
  const title = document.getElementById("taskTitle").value.trim();
  const category = document.getElementById("taskCategory").value;
  const person = document.getElementById("taskPerson").value;
  const dueTime = document.getElementById("taskDue").value;
  const days = Array.from(document.querySelectorAll("#dayCheckboxes input:checked")).map(cb => +cb.value);
  const repeating = document.querySelector('input[name="repeat"]:checked').value === "repeating";
  const earnsFreeze = document.getElementById("taskEarnsFreeze").checked;
  if (!title) {
    alert("Please enter a task title");
    return;
  }

  if (editingTaskId) {
    const task = tasks.find(t => String(t.id) === String(editingTaskId));
    if (task) {
      delete taskFlags[taskKey(task)];
      task.earnsFreeze = earnsFreeze;
      task.title = title;
      task.category = category;
      task.person = person;
      task.dueTime = dueTime;
      task.days = days;
      task.repeating = repeating;
      rememberFlags(task);
    }
  } else {
    const viaAlexa = Boolean(KID_NAMES.includes(person) && (mqttIsLive() || (webhookUrl && webhookKey)));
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
    rememberFlags(newTask);
    tasks.push(newTask);
    lastLocalEditAt = Date.now();
    if (viaAlexa) {
      publishTasksToMqtt();
      publishPendingAlexaAction("add", newTask, false);
    }
    notifyAlexaNewTask(newTask);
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
  document.getElementById("webhookUrl").value = webhookUrl;
  document.getElementById("webhookKey").value = webhookKey;
  document.getElementById("flespiToken").value = flespiToken;
  settingsModal.style.display = "flex";
}

function closeSettings() {
  settingsModal.style.display = "none";
}

function saveSettings() {
  webhookUrl = document.getElementById("webhookUrl").value.trim();
  webhookKey = document.getElementById("webhookKey").value.trim();
  flespiToken = document.getElementById("flespiToken").value.trim();
  save();
  closeSettings();
  connectMqtt();
  alert("Settings saved on this device");
}

function renderTask(t) {
  const dayLabel = t.repeating ? formatDays(t.days) : "One-time";
  const editable = isParent() ? `style="cursor:pointer" data-edit-id="${t.id}"` : "";
  return `
    <div class="task">
      <div class="check ${t.done ? "done" : ""}" data-id="${t.id}" ${canEditTask(t) ? "" : "style='opacity:0.5; pointer-events:none'"}>${t.done ? "✓" : ""}</div>
      <div class="title ${t.done ? "done" : ""}" ${editable}>${t.title}${t.earnsFreeze ? ' <small class="freeze-tag">❄️ Extra</small>' : ""} <small class="${personClass(t.person)}">· ${t.person}</small>${t.dueTime ? ` <small style="color:#aaa">· ${formatDue(t.dueTime)}</small>` : ""}${dayLabel ? ` <small style="color:#666">· ${dayLabel}</small>` : ""}</div>
      ${t.source === "alexa" ? '<div class="alexa">Alexa</div>' : ""}
    </div>
  `;
}

function render() {
  if (!currentUser) {
    showLogin();
    return;
  }
  showApp();

  const filtered = getFilteredTasks();

  if (currentTab === "overview") {
    content.innerHTML = categories.map(cat => {
      const catTasks = filtered.filter(t => t.category === cat.name && getTaskDate(t) === todayStr());
      const done = catTasks.filter(t => t.done).length;
      const pct = catTasks.length ? Math.round((done / catTasks.length) * 100) : 0;
      return `
        <div class="card overview-card" data-tab="${cat.tab}">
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
  } else {
    const cat = currentTab === "school" ? "School Prep" : currentTab.charAt(0).toUpperCase() + currentTab.slice(1);
    const catTasks = filtered.filter(t => t.category === cat);
    const icon = getIcon(cat);
    const groups = groupByDay(catTasks);
    const freezeTarget = viewFilter !== "all" ? viewFilter : currentUser;
    const freezeBtn = (freezeTarget && canUseFreeze(freezeTarget, cat) && (isParent() || currentUser === freezeTarget))
      ? '<button class="mini-btn freeze-btn" data-use-freeze="' + freezeTarget + '|' + cat + '">❄️ Use Freeze</button>' : "";

    content.innerHTML = `
      <div class="section-title" style="display:flex; justify-content:space-between; align-items:center;">
        <span><span class="icon">${icon}</span> ${cat}</span>
        <span style="display:flex; gap:0.4rem; align-items:center;">${freezeBtn}<button id="syncNow" style="background:none; border:1px solid #00a8ff; color:#00a8ff; border-radius:8px; padding:0.3rem 0.6rem; font-size:0.8rem;">Sync</button></span>
      </div>
      ${groups.length ? groups.map(g => {
        const isToday = g.date === todayStr();
        const collapsed = !isToday ? "collapsed" : "";
        return `
          <div class="day-group ${collapsed}" data-date="${g.date}">
            <div class="day-header" style="display:flex; justify-content:space-between; align-items:center; padding:0.6rem 1rem; cursor:pointer; font-weight:700;">
              <span>${formatDayLabel(g.date)}</span>
              <span style="color:#888; font-size:0.85rem;">${g.tasks.filter(t => t.done).length} / ${g.tasks.length}</span>
            </div>
            <div class="day-body card" style="margin-top:0;">
              ${g.tasks.map(renderTask).join("")}
            </div>
          </div>
        `;
      }).join("") : "<div class='card'><p style='color:#888'>No tasks yet</p></div>"}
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
      if (el.style.pointerEvents === "none") return;
      el.onclick = async (e) => {
        e.stopPropagation();
        const task = tasks.find(t => String(t.id) === String(el.dataset.id));
        if (task && canEditTask(task)) {
          task.done = !task.done;
          lastLocalEditAt = Date.now();
          updateStreaks();
          render();
          const action = task.done ? "complete" : "uncomplete";
          if (task.source === "alexa") {
            publishTasksToMqtt();
            publishPendingAlexaAction(action, task, task.done);
          }
          await notifyAlexa(task, task.done);
        }
      };
    });

    if (isParent()) {
      document.querySelectorAll("[data-edit-id]").forEach(el => {
        el.onclick = () => {
          const task = tasks.find(t => String(t.id) === String(el.dataset.editId));
          if (task) openAddModal(task);
        };
      });
    }
  }
}

function renderFamilyBonusCard() {
  const today = todayStr();
  const st = getFamilyStatus(today);
  const o = st.overall;
  const pct = o.total ? Math.round((o.done / o.total) * 100) : 0;
  const fs = familyStreaks.overall;
  const liveFam = liveStreak(fs, null, null);
  const chips = CATEGORY_NAMES.map(c => {
    const cs = st.categories[c];
    const cls = cs.total === 0 ? "idle" : cs.sweep ? "sweep" : "pending";
    const fc = liveStreak(familyStreaks.categories[c], null, null);
    return '<span class="sweep-chip ' + cls + '">' + getIcon(c) + " " + (cs.total ? cs.done + "/" + cs.total : "–") + (cs.sweep ? " ✅" : "") + (fc > 0 ? " 🔥" + fc : "") + "</span>";
  }).join("");
  let msg;
  if (o.sweep) msg = "🏆 Family Clean Sweep! Everyone finished everything today!";
  else if (o.people < 2) msg = "A sweep needs at least 2 people with tasks today.";
  else msg = (o.people - o.donePeople) + " of " + o.people + " people still have tasks to finish.";
  return '<div class="card family-bonus' + (o.sweep ? " sweep" : "") + '">' +
    '<div class="fb-title"><span class="icon">🌟</span> Whole Family Bonus</div>' +
    '<div class="fb-count"><b>' + o.done + " / " + o.total + "</b> family tasks done today</div>" +
    '<div class="progress"><div class="progress-bar fb-bar" style="width:' + pct + '%"></div></div>' +
    '<div class="fb-pills"><span class="flame-pill">🔥 Family Streak ' + liveFam + "<small> best " + fs.best + "</small></span></div>" +
    '<div class="fb-msg">' + msg + "</div>" +
    '<div class="sweep-chips">' + chips + "</div>" +
    "</div>";
}

function renderCatPill(person, cat) {
  const s = categoryStreaks[person][cat];
  const today = todayStr();
  const n = liveStreak(s, cat, person);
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
  return '<div class="cat-pill ' + cls + '"><div class="cp-top"><span class="cp-icon">' + getIcon(cat) + '</span><span class="cp-name">' + cat + "</span></div>" +
    '<div class="cp-n">🔥 ' + n + "<small> best " + s.best + '</small></div><div class="cp-extra">' + extra + "</div></div>";
}

function renderStreakSummary() {
  const people = viewFilter === "all" ? PEOPLE : [viewFilter];
  return '<div class="section-title"><span class="icon">🔥</span> Streaks</div>' + renderFamilyBonusCard() + people.map(p => {
    if (!PEOPLE.includes(p)) return "";
    const live = liveStreak(streaks[p], null, p);
    const bank = isParent() ? '<button class="mini-btn freeze-btn" data-bank-freeze="' + p + '">+❄️ Bank Freeze</button>' : "";
    return '<div class="card streak-card">' +
      '<div class="streak-head"><strong class="' + personClass(p) + '">' + p + "</strong>" +
      '<span class="flame-pill">🔥 ' + live + "<small> best " + streaks[p].best + "</small></span>" +
      '<span class="freeze-pill' + (streakFreezes[p] > 0 ? " has" : "") + '" title="Banked Streak Freezes">❄️ ' + streakFreezes[p] + "</span>" + bank + "</div>" +
      '<div class="cat-pills">' + CATEGORY_NAMES.map(c => renderCatPill(p, c)).join("") + "</div></div>";
  }).join("");
}

function tierBadgeHtml(a) {
  const t = tierForDays(a.days);
  const fam = a.scope.indexOf("family") === 0;
  let sub;
  if (a.scope === "person-category") sub = getIcon(a.category) + " " + a.category;
  else if (a.scope === "person-overall") sub = "🔥 All tasks";
  else if (a.scope === "family-category") sub = "🌟 " + getIcon(a.category) + " " + a.category + " sweep";
  else sub = "🏆 Whole family sweep";
  return '<div class="tier-badge tier-' + t.tier + (fam ? " family-badge" : "") + '"><span class="tb-emoji">' + t.emoji + '</span><span class="tb-text"><b>' + t.label + "</b><small>" + sub + "</small></span></div>";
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
  const famHtml = famAch.length ? famOverall.concat(famCats).map(tierBadgeHtml).join("") : "<p style='color:#888'>No family sweeps yet. When everyone finishes every task in a day, you all earn a Family Clean Sweep!</p>";
  const pct = o.total ? Math.round((o.done / o.total) * 100) : 0;
  const famCard = '<div class="card family-bonus' + (o.sweep ? " sweep" : "") + '">' +
    '<div class="fb-count"><b>' + o.done + " / " + o.total + "</b> family tasks done today" + (o.sweep ? " 🏆" : "") + "</div>" +
    '<div class="progress"><div class="progress-bar fb-bar" style="width:' + pct + '%"></div></div>' +
    '<div class="fb-msg">' + (o.sweep ? "Clean Sweep unlocked today!" : o.people < 2 ? "Needs at least 2 people with tasks today." : (o.people - o.donePeople) + " more to finish for today's sweep.") + "</div>" +
    '<div class="badge-grid">' + famHtml + "</div></div>";

  const people = viewFilter === "all" ? PEOPLE : [viewFilter];
  const personHtml = people.map(p => {
    if (!PEOPLE.includes(p)) return "";
    const mine = achievements.filter(a => a.person === p);
    const overall = mine.filter(a => a.scope === "person-overall").sort(byDaysDesc);
    const cats = mine.filter(a => a.scope === "person-category").sort(byDaysDesc);
    const body = mine.length ? '<div class="badge-grid">' + overall.concat(cats).map(tierBadgeHtml).join("") + "</div>" : "<p style='color:#888'>No badges yet - finish a category today for a 🥉 Bronze!</p>";
    return '<div class="card"><div class="streak-head"><strong class="' + personClass(p) + '">' + p + '</strong><span class="freeze-pill' + (streakFreezes[p] > 0 ? " has" : "") + '">❄️ ' + streakFreezes[p] + "</span></div>" + body + "</div>";
  }).join("");

  return '<div class="section-title"><span class="icon">🏆</span> Achievements</div>' +
    '<div class="section-title"><span class="icon">🌟</span> Whole Family Bonus</div>' + famCard +
    '<div class="section-title"><span class="icon">🏅</span> Badges</div>' + personHtml +
    '<div class="section-title">How streaks &amp; achievements work</div>' +
    '<div class="card how-card">' +
    "<p><strong>🔥 Streaks:</strong> Finish <strong>all</strong> of a person's tasks in a category (🪥 Hygiene, 🎒 School Prep, 📝 Homework, 🧹 Chores) to grow that category's streak. Finishing everything across all categories grows the overall streak. Missing a day resets it.</p>" +
    "<p><strong>Metal tiers</strong> (for each category and overall): 🥉 Bronze 1 day · 🥈 Silver 3 days · 🥇 Gold 7 days · 💎 Platinum 14 days.</p>" +
    "<p><strong>🌟 Whole Family Bonus:</strong> When <em>everyone</em> who has tasks finishes all of them (at least 2 people), the family earns a 🏆 Clean Sweep and grows the Family Streak. Each category can be swept too, and the same 🥉🥈🥇💎 tiers apply.</p>" +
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
if (floatingAdd) floatingAdd.onclick = () => openAddModal();
document.getElementById("cancelAdd").onclick = closeAddModal;
document.getElementById("saveAdd").onclick = saveNewTask;
document.getElementById("settingsBtn").onclick = openSettings;
document.getElementById("cancelSettings").onclick = closeSettings;
document.getElementById("saveSettings").onclick = saveSettings;

document.getElementById("loginBtn").onclick = () => {
  const name = document.getElementById("loginName").value;
  const pin = document.getElementById("loginPin").value;
  if (users[name] && users[name].pin === pin) {
    currentUser = name;
    viewFilter = name;
    save();
    showApp();
    render();
  } else {
    alert("Wrong PIN");
  }
};

document.getElementById("logoutBtn").onclick = () => {
  currentUser = null;
  localStorage.removeItem("familyHubCurrentUser");
  showLogin();
};

document.querySelectorAll(".tabs button").forEach(btn => {
  btn.onclick = () => {
    document.querySelector(".tabs button.active")?.classList.remove("active");
    btn.classList.add("active");
    currentTab = btn.dataset.tab;
    render();
  };
});

userSelect.onchange = () => {
  viewFilter = userSelect.value;
  save();
  render();
};

// Initial load
(async () => {
  connectMqtt();
  await loadFromChoresJson(true);
  if (currentUser && users[currentUser]) {
    showApp();
    render();
  } else {
    showLogin();
  }
})();

// Poll for updates every 2 minutes while the app is open
setInterval(async () => {
  if (currentUser) {
    const changed = await loadFromChoresJson();
    if (changed) render();
  }
}, 120000);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js?v=' + APP_VERSION.replace('v', ''))
      .then(reg => console.log('Service Worker registered'))
      .catch(err => console.log('SW registration failed', err));
  });
}
