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

let tasks = JSON.parse(localStorage.getItem("familyHubTasks")) || [
  { id: 1, title: "Brush teeth", category: "Hygiene", person: "Ben", done: false, source: "app" },
  { id: 2, title: "Shower", category: "Hygiene", person: "Sarah", done: false, source: "app" },
  { id: 3, title: "Brush teeth", category: "Hygiene", person: "Emma", done: false, source: "app" },
  { id: 4, title: "Backpack ready", category: "School Prep", person: "Ben", done: false, source: "app" },
  { id: 5, title: "Lunch packed", category: "School Prep", person: "Sarah", done: false, source: "app" },
  { id: 6, title: "Leave on time", category: "School Prep", person: "Emma", done: false, source: "app" },
  { id: 7, title: "Math homework", category: "Homework", person: "Ben", done: false, source: "app" },
  { id: 8, title: "English reading", category: "Homework", person: "Sarah", done: false, source: "app" },
  { id: 9, title: "Science worksheet", category: "Homework", person: "Emma", done: false, source: "app" },
  { id: 10, title: "Empty dishwasher", category: "Chores", person: "Ben", done: false, source: "alexa" },
  { id: 11, title: "Set table", category: "Chores", person: "Sarah", done: false, source: "alexa" },
  { id: 12, title: "Load dishwasher", category: "Chores", person: "Emma", done: false, source: "alexa" },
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
  return tasks.filter(t => currentUser === "all" || t.person === currentUser || isParent());
}

function getIcon(cat) {
  const found = categories.find(c => c.name === cat);
  return found ? found.icon : "✨";
}

function personClass(name) {
  return `person-${name}`;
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
}

function showApp() {
  loginScreen.style.display = "none";
  app.style.display = "block";
  userSelect.value = currentUser;
  render();
}

function addTask(category) {
  const title = prompt("Task title:");
  if (!title) return;
  const person = prompt("For who? (Ben, Sarah, Emma, Josh, Anne)") || currentUser;
  tasks.push({ id: Date.now(), title, category, person, done: false, source: "app" });
  save();
  render();
}

function render() {
  if (!currentUser) {
    showLogin();
    return;
  }
  showApp();

  const filtered = getFilteredTasks();
  const parentBar = isParent()
    ? `<div class="add-bar"><button id="globalAddBtn" style="background:#00ff9d !important; color:#000 !important; font-size:1.1rem !important;">+ ADD TASK (Parent)</button></div>`
    : `<div style="padding:0.5rem 1rem; color:#888; font-size:0.85rem;">Logged in as ${currentUser} (kid mode)</div>`;

  if (currentTab === "overview") {
    content.innerHTML = parentBar + categories.map(cat => {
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

    const globalAdd = document.getElementById("globalAddBtn");
    if (globalAdd) {
      globalAdd.onclick = () => {
        const cat = prompt("Category? (Hygiene, School Prep, Homework, Chores)") || "Hygiene";
        addTask(cat);
      };
    }
  } else if (currentTab === "achievements") {
    content.innerHTML = renderAchievements();
  } else {
    const cat = currentTab === "school" ? "School Prep" : currentTab.charAt(0).toUpperCase() + currentTab.slice(1);
    const catTasks = filtered.filter(t => t.category === cat);
    const icon = getIcon(cat);
    const addButton = isParent()
      ? `<div class="add-bar"><button id="addTaskBtn" style="background:#00ff9d !important; color:#000 !important;">+ ADD TASK TO ${cat.toUpperCase()}</button></div>`
      : "";
    content.innerHTML = `
      <div class="section-title"><span class="icon">${icon}</span> ${cat}</div>
      ${addButton}
      <div class="card">
        ${catTasks.map(t => `
          <div class="task">
            <div class="check ${t.done ? "done" : ""}" data-id="${t.id}" ${canEditTask(t) ? "" : "style='opacity:0.5; pointer-events:none'"}>${t.done ? "✓" : ""}</div>
            <div class="title ${t.done ? "done" : ""}">${t.title} <small class="${personClass(t.person)}">· ${t.person}</small></div>
            ${t.source === "alexa" ? '<div class="alexa">Alexa</div>' : ""}
          </div>
        `).join("") || "<p style='color:#888'>No tasks</p>"}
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

    const addBtn = document.getElementById("addTaskBtn");
    if (addBtn) {
      addBtn.onclick = () => addTask(cat);
    }
  }
}

function renderStreakSummary() {
  const people = currentUser === "all" || isParent() ? ["Ben", "Sarah", "Emma", "Josh", "Anne"] : [currentUser];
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

// Login handling
document.getElementById("loginBtn").onclick = () => {
  const name = document.getElementById("loginName").value;
  const pin = document.getElementById("loginPin").value;
  if (users[name] && users[name].pin === pin) {
    currentUser = name;
    save();
    showApp();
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
    currentUser = userSelect.value === "all" ? currentUser : userSelect.value;
    render();
  }
};

// Initial load
if (currentUser && users[currentUser]) {
  showApp();
} else {
  showLogin();
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js?v=16')
      .then(reg => console.log('Service Worker registered'))
      .catch(err => console.log('SW registration failed', err));
  });
}
