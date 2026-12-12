const categories = [
  { name: "Hygiene", icon: "🪥", tab: "hygiene" },
  { name: "School Prep", icon: "🎒", tab: "school" },
  { name: "Homework", icon: "📝", tab: "homework" },
  { name: "Chores", icon: "🧹", tab: "chores" }
];

const users = {
  Josh: { role: "parent", pin: "1234" },
  Anne: { role: "parent", pin: "1234" },
  Ben: { role: "kid", pin: "1111" },
  Sarah: { role: "kid", pin: "2222" },
  Emma: { role: "kid", pin: "3333" }
};

// Category mapping logic for Alexa chores:
// Hygiene: bathroom/shower/toilet/sink related
// Homework: anything with "homework"
// School Prep: backpack/lunch/leave (none currently from Alexa)
// Chores: everything else (dishes, floors, laundry, vacuum, trash, etc.)
let tasks = JSON.parse(localStorage.getItem("familyHubTasks")) || [
  // Sample app tasks
  { id: 1, title: "Brush teeth", category: "Hygiene", person: "Ben", done: false, source: "app", dueTime: "07:30" },
  { id: 2, title: "Shower", category: "Hygiene", person: "Sarah", done: false, source: "app", dueTime: "07:00" },
  { id: 3, title: "Brush teeth", category: "Hygiene", person: "Emma", done: false, source: "app", dueTime: "07:30" },
  { id: 4, title: "Backpack ready", category: "School Prep", person: "Ben", done: false, source: "app", dueTime: "07:45" },
  { id: 5, title: "Lunch packed", category: "School Prep", person: "Sarah", done: false, source: "app", dueTime: "07:45" },
  { id: 6, title: "Leave on time", category: "School Prep", person: "Emma", done: false, source: "app", dueTime: "07:50" },

  // Alexa chores mapped (today's list + common recurring)
  // Ben
  { id: 101, title: "Load dish washer", category: "Chores", person: "Ben", done: false, source: "alexa", dueTime: "18:00" },
  { id: 102, title: "Recycling", category: "Chores", person: "Ben", done: false, source: "alexa", dueTime: "15:30" },
  { id: 103, title: "Clean dining table and floor", category: "Chores", person: "Ben", done: false, source: "alexa", dueTime: "15:30" },
  { id: 104, title: "Hallway floor", category: "Chores", person: "Ben", done: false, source: "alexa", dueTime: "15:30" },
  { id: 105, title: "Bedroom floors", category: "Chores", person: "Ben", done: false, source: "alexa", dueTime: "15:30" },
  { id: 106, title: "Mom and Dad's bathroom sink", category: "Hygiene", person: "Ben", done: false, source: "alexa", dueTime: "15:30" },
  { id: 107, title: "Fold laundry", category: "Chores", person: "Ben", done: false, source: "alexa", dueTime: "15:30" },
  { id: 108, title: "Get room ready for Roomba", category: "Chores", person: "Ben", done: false, source: "alexa", dueTime: "15:30" },
  { id: 109, title: "Vacuum Ben’s Room", category: "Chores", person: "Ben", done: false, source: "alexa", dueTime: "15:30" },
  { id: 110, title: "Prep sun room for vacuuming", category: "Chores", person: "Ben", done: false, source: "alexa", dueTime: "15:30" },
  { id: 111, title: "Get Geoffrey ready (clean rollers and brush, empty filter)", category: "Chores", person: "Ben", done: false, source: "alexa", dueTime: "15:30" },
  { id: 112, title: "Do homework", category: "Homework", person: "Ben", done: false, source: "alexa", dueTime: "16:00" },

  // Sarah
  { id: 201, title: "Empty dish washer", category: "Chores", person: "Sarah", done: false, source: "alexa", dueTime: "18:00" },
  { id: 202, title: "Set table", category: "Chores", person: "Sarah", done: false, source: "alexa", dueTime: "18:00" },
  { id: 203, title: "Clean dining table and floor", category: "Chores", person: "Sarah", done: false, source: "alexa", dueTime: "15:30" },
  { id: 204, title: "Bedroom floors", category: "Chores", person: "Sarah", done: false, source: "alexa", dueTime: "15:30" },
  { id: 205, title: "Both toilets", category: "Hygiene", person: "Sarah", done: false, source: "alexa", dueTime: "15:30" },
  { id: 206, title: "Fold laundry", category: "Chores", person: "Sarah", done: false, source: "alexa", dueTime: "15:30" },
  { id: 207, title: "Get room ready for Roomba", category: "Chores", person: "Sarah", done: false, source: "alexa", dueTime: "15:30" },
  { id: 208, title: "Vacuum Sarah’s Room", category: "Chores", person: "Sarah", done: false, source: "alexa", dueTime: "15:30" },
  { id: 209, title: "Prep dining room and entry for vacuuming", category: "Chores", person: "Sarah", done: false, source: "alexa", dueTime: "15:30" },
  { id: 210, title: "Do homework", category: "Homework", person: "Sarah", done: false, source: "alexa", dueTime: "16:00" },

  // Emma
  { id: 301, title: "Hand washing", category: "Chores", person: "Emma", done: false, source: "alexa", dueTime: "18:00" },
  { id: 302, title: "Wipe counters", category: "Chores", person: "Emma", done: false, source: "alexa", dueTime: "18:00" },
  { id: 303, title: "Living room and entry floor", category: "Chores", person: "Emma", done: false, source: "alexa", dueTime: "15:30" },
  { id: 304, title: "Bedroom floors", category: "Chores", person: "Emma", done: false, source: "alexa", dueTime: "15:30" },
  { id: 305, title: "Kid bathroom sink", category: "Hygiene", person: "Emma", done: false, source: "alexa", dueTime: "15:30" },
  { id: 306, title: "Fold laundry", category: "Chores", person: "Emma", done: false, source: "alexa", dueTime: "15:30" },
  { id: 307, title: "Get room ready for Roomba", category: "Chores", person: "Emma", done: false, source: "alexa", dueTime: "15:30" },
  { id: 308, title: "Vacuum Emma’s Room", category: "Chores", person: "Emma", done: false, source: "alexa", dueTime: "15:30" },
  { id: 309, title: "Prep living room and den for vacuuming", category: "Chores", person: "Emma", done: false, source: "alexa", dueTime: "15:30" },
  { id: 310, title: "Do homework", category: "Homework", person: "Emma", done: false, source: "alexa", dueTime: "16:00" },
];

let streaks = JSON.parse(localStorage.getItem("familyHubStreaks")) || {
  Ben: { current: 0, best: 0, lastDate: null },
  Sarah: { current: 0, best: 0, lastDate: null },
  Emma: { current: 0, best: 0, lastDate: null },
  Josh: { current: 0, best: 0, lastDate: null },
  Anne: { current: 0, best: 0, lastDate: null },
};

let achievements = JSON.parse(localStorage.getItem("familyHubAchievements")) || [];

let currentUser = localStorage.getItem("familyHubCurrentUser") || null;
let currentTab = "overview";

const content = document.getElementById("content");
const userSelect = document.getElementById("userSelect");
const loginScreen = document.getElementById("loginScreen");
const app = document.getElementById("app");
const floatingAdd = document.getElementById("floatingAdd");
const addModal = document.getElementById("addModal");

function save() {
  localStorage.setItem("familyHubTasks", JSON.stringify(tasks));
  localStorage.setItem("familyHubStreaks", JSON.stringify(streaks));
  localStorage.setItem("familyHubAchievements", JSON.stringify(achievements));
  if (currentUser) localStorage.setItem("familyHubCurrentUser", currentUser);
}

function isParent() {
  return currentUser === "Josh" || currentUser === "Anne";
}

function canEditTask(task) {
  if (isParent()) return true;
  return currentUser && task.person === currentUser;
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function updateStreaks() {
  const today = todayStr();
  const people = ["Ben", "Sarah", "Emma", "Josh", "Anne"];

  people.forEach(person => {
    const personTasks = tasks.filter(t => t.person === person);
    const allDone = personTasks.length > 0 && personTasks.every(t => t.done);
    const s = streaks[person];

    if (allDone && s.lastDate !== today) {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yStr = yesterday.toISOString().slice(0, 10);

      if (s.lastDate === yStr || s.lastDate === null) {
        s.current += 1;
      } else {
        s.current = 1;
      }
      s.best = Math.max(s.best, s.current);
      s.lastDate = today;

      if (s.current === 3 && !achievements.includes(`${person}-3day`)) {
        achievements.push(`${person}-3day`);
      }
      if (s.current === 7 && !achievements.includes(`${person}-7day`)) {
        achievements.push(`${person}-7day`);
      }
      if (s.current === 14 && !achievements.includes(`${person}-14day`)) {
        achievements.push(`${person}-14day`);
      }
    }
  });
  save();
}

function getFilteredTasks() {
  if (isParent()) return tasks;
  return tasks.filter(t => t.person === currentUser);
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
  userSelect.value = currentUser;
  if (floatingAdd) {
    floatingAdd.style.display = isParent() ? "block" : "none";
  }
}

function openAddModal() {
  document.getElementById("taskTitle").value = "";
  document.getElementById("taskCategory").value = "Hygiene";
  document.getElementById("taskPerson").value = currentUser || "Ben";
  document.getElementById("taskDue").value = "15:30";
  addModal.style.display = "flex";
}

function closeAddModal() {
  addModal.style.display = "none";
}

function saveNewTask() {
  const title = document.getElementById("taskTitle").value.trim();
  const category = document.getElementById("taskCategory").value;
  const person = document.getElementById("taskPerson").value;
  const dueTime = document.getElementById("taskDue").value;
  if (!title) {
    alert("Please enter a task title");
    return;
  }
  tasks.push({ id: Date.now(), title, category, person, done: false, source: "app", dueTime });
  save();
  closeAddModal();
  const tabMap = { "Hygiene": "hygiene", "School Prep": "school", "Homework": "homework", "Chores": "chores" };
  if (tabMap[category]) {
    switchToTab(tabMap[category]);
  } else {
    render();
  }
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
      const catTasks = filtered.filter(t => t.category === cat.name);
      const done = catTasks.filter(t => t.done).length;
      const pct = catTasks.length ? Math.round((done / catTasks.length) * 100) : 0;
      return `
        <div class="card overview-card" data-tab="${cat.tab}">
          <div class="section-title"><span class="icon">${cat.icon}</span> ${cat.name}</div>
          <div>${done} / ${catTasks.length} done</div>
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
    content.innerHTML = `
      <div class="section-title"><span class="icon">${icon}</span> ${cat}</div>
      <div class="card">
        ${catTasks.length ? catTasks.map(t => `
          <div class="task">
            <div class="check ${t.done ? "done" : ""}" data-id="${t.id}" ${canEditTask(t) ? "" : "style='opacity:0.5; pointer-events:none'"}>${t.done ? "✓" : ""}</div>
            <div class="title ${t.done ? "done" : ""}">${t.title} <small class="${personClass(t.person)}">· ${t.person}</small>${t.dueTime ? ` <small style="color:#aaa">· ${formatDue(t.dueTime)}</small>` : ""}</div>
            ${t.source === "alexa" ? '<div class="alexa">Alexa</div>' : ""}
          </div>
        `).join("") : "<p style='color:#888'>No tasks yet</p>"}
      </div>
    `;

    document.querySelectorAll(".check").forEach(el => {
      if (el.style.pointerEvents === "none") return;
      el.onclick = () => {
        const id = +el.dataset.id;
        const task = tasks.find(t => t.id === id);
        if (task && canEditTask(task)) {
          task.done = !task.done;
          updateStreaks();
          render();
        }
      };
    });
  }
}

function renderStreakSummary() {
  const people = isParent() ? ["Ben", "Sarah", "Emma", "Josh", "Anne"] : [currentUser];
  return `
    <div class="section-title"><span class="icon">🔥</span> Streaks</div>
    <div class="card">
      ${people.map(p => {
        const s = streaks[p] || { current: 0, best: 0 };
        return `<div class="task"><strong class="${personClass(p)}">${p}</strong> <span style="margin-left:auto">${s.current} day streak (best: ${s.best})</span></div>`;
      }).join("")}
    </div>
  `;
}

function renderAchievements() {
  const list = achievements.length ? achievements.map(a => {
    const [person, type] = a.split("-");
    const label = type === "3day" ? "3-Day Streak" : type === "7day" ? "7-Day Streak" : "14-Day Streak";
    return `<div class="badge"><span class="${personClass(person)}">🏅 ${person}</span> — ${label}</div>`;
  }).join("") : "<p style='color:#888'>No achievements yet. Complete all tasks for a day to start a streak!</p>";

  return `
    <div class="section-title"><span class="icon">🏆</span> Achievements</div>
    <div class="card">${list}</div>
    <div class="section-title">How streaks work</div>
    <div class="card">
      <p>Complete <strong>all</strong> of a person's tasks in a day to continue their streak. Missing a day resets it. Achievements unlock at 3, 7, and 14 days.</p>
    </div>
  `;
}

// Floating add button
if (floatingAdd) {
  floatingAdd.onclick = openAddModal;
}

document.getElementById("cancelAdd").onclick = closeAddModal;
document.getElementById("saveAdd").onclick = saveNewTask;

// Login handling
document.getElementById("loginBtn").onclick = () => {
  const name = document.getElementById("loginName").value;
  const pin = document.getElementById("loginPin").value;
  if (users[name] && users[name].pin === pin) {
    currentUser = name;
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
  if (isParent()) {
    render();
  }
};

// Initial load
if (currentUser && users[currentUser]) {
  showApp();
  render();
} else {
  showLogin();
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js?v=20')
      .then(reg => console.log('Service Worker registered'))
      .catch(err => console.log('SW registration failed', err));
  });
}
