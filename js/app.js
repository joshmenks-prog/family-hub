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

const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

let tasks = JSON.parse(localStorage.getItem("familyHubTasks")) || [];
let streaks = JSON.parse(localStorage.getItem("familyHubStreaks")) || {
  Ben: { current: 0, best: 0, lastDate: null },
  Sarah: { current: 0, best: 0, lastDate: null },
  Emma: { current: 0, best: 0, lastDate: null },
  Josh: { current: 0, best: 0, lastDate: null },
  Anne: { current: 0, best: 0, lastDate: null },
};
let achievements = JSON.parse(localStorage.getItem("familyHubAchievements")) || [];

let currentUser = localStorage.getItem("familyHubCurrentUser") || null;
let viewFilter = localStorage.getItem("familyHubViewFilter") || "all";
let currentTab = "overview";
let webhookUrl = localStorage.getItem("familyHubWebhookUrl") || "";
let webhookKey = localStorage.getItem("familyHubWebhookKey") || "";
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
  if (currentUser) localStorage.setItem("familyHubCurrentUser", currentUser);
  localStorage.setItem("familyHubViewFilter", viewFilter);
  localStorage.setItem("familyHubWebhookUrl", webhookUrl);
  localStorage.setItem("familyHubWebhookKey", webhookKey);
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

function tomorrowStr() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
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

async function loadFromChoresJson() {
  try {
    const res = await fetch("./chores.json?" + Date.now());
    if (!res.ok) return false;
    const remote = await res.json();
    const list = Array.isArray(remote) ? remote : (remote.tasks || []);
    if (list.length) {
      const localApp = tasks.filter(t => t.source !== "alexa");
      const alexa = list.map(t => ({
        ...t,
        source: "alexa",
        done: t.done || t.completed || false,
        id: t.id || Date.now() + Math.random()
      }));
      tasks = [...localApp, ...alexa];
      save();
      return true;
    }
  } catch (e) {
    console.log("No chores.json yet");
  }
  return false;
}

async function notifyAlexa(task, completed) {
  if (!webhookUrl || !webhookKey || task.source !== "alexa") return;
  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${webhookKey}`
      },
      body: JSON.stringify({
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

function updateStreaks() {
  const today = todayStr();
  const people = ["Ben", "Sarah", "Emma", "Josh", "Anne"];

  people.forEach(person => {
    const personTasks = tasks.filter(t => t.person === person && getTaskDate(t) === today);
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
  if (!title) {
    alert("Please enter a task title");
    return;
  }

  if (editingTaskId) {
    const task = tasks.find(t => t.id === editingTaskId);
    if (task) {
      task.title = title;
      task.category = category;
      task.person = person;
      task.dueTime = dueTime;
      task.days = days;
      task.repeating = repeating;
    }
  } else {
    tasks.push({
      id: Date.now(),
      title,
      category,
      person,
      done: false,
      source: "app",
      dueTime,
      days,
      repeating,
      dueDate: todayStr()
    });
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
  settingsModal.style.display = "flex";
}

function closeSettings() {
  settingsModal.style.display = "none";
}

function saveSettings() {
  webhookUrl = document.getElementById("webhookUrl").value.trim();
  webhookKey = document.getElementById("webhookKey").value.trim();
  save();
  closeSettings();
  alert("Webhook settings saved on this device");
}

function renderTask(t) {
  const dayLabel = t.repeating ? formatDays(t.days) : "One-time";
  const editable = isParent() ? `style="cursor:pointer" data-edit-id="${t.id}"` : "";
  return `
    <div class="task">
      <div class="check ${t.done ? "done" : ""}" data-id="${t.id}" ${canEditTask(t) ? "" : "style='opacity:0.5; pointer-events:none'"}>${t.done ? "✓" : ""}</div>
      <div class="title ${t.done ? "done" : ""}" ${editable}>${t.title} <small class="${personClass(t.person)}">· ${t.person}</small>${t.dueTime ? ` <small style="color:#aaa">· ${formatDue(t.dueTime)}</small>` : ""}${dayLabel ? ` <small style="color:#666">· ${dayLabel}</small>` : ""}</div>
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

    content.innerHTML = `
      <div class="section-title" style="display:flex; justify-content:space-between; align-items:center;">
        <span><span class="icon">${icon}</span> ${cat}</span>
        <button id="syncNow" style="background:none; border:1px solid #00a8ff; color:#00a8ff; border-radius:8px; padding:0.3rem 0.6rem; font-size:0.8rem;">Sync</button>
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
      await loadFromChoresJson();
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
        const id = +el.dataset.id;
        const task = tasks.find(t => t.id === id);
        if (task && canEditTask(task)) {
          task.done = !task.done;
          updateStreaks();
          await notifyAlexa(task, task.done);
          render();
        }
      };
    });

    if (isParent()) {
      document.querySelectorAll("[data-edit-id]").forEach(el => {
        el.onclick = () => {
          const id = +el.dataset.editId;
          const task = tasks.find(t => t.id === id);
          if (task) openAddModal(task);
        };
      });
    }
  }
}

function renderStreakSummary() {
  const people = viewFilter === "all" ? ["Ben", "Sarah", "Emma", "Josh", "Anne"] : [viewFilter];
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

// Event listeners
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
  await loadFromChoresJson();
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
    navigator.serviceWorker.register('./sw.js?v=29')
      .then(reg => console.log('Service Worker registered'))
      .catch(err => console.log('SW registration failed', err));
  });
}
