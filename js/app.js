[... earlier output omitted: 2713 lines, 126631 characters dropped from the start ...]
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
      if (has0) return "unknown";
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
        if (has) return "unknown";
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
function computeStreak(person, category) {
  const today = todayStr();
  let n = 0, end = null, broken = false;
  let d = today;
  for (let i = 0; i < 90; i++) {
    const o = dayOutcome(person, category, d);
    if (o === "done" || o === "empty") { n++; if (!end) end = d; }
    else if (o === "frozen") { /* kept by a past-day freeze: no break, no +1 */ }
    else if (o === "pending") { /* today still open */ }
    else if (o === "missed") { broken = n === 0; break; }
    else break; // unknown / before start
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
        if (creditPastDay(s, date, { freezable: false })) awardTiers("family-category", { category: cat }, s.current);
      }
    });
    if (fam.overall.sweep) {
      const s = familyStreaks.overall;
      if (creditPastDay(s, date, { freezable: false })) awardTiers("family-overall", {}, s.current);
    }
  });
}

function updateStreaks() {
  const today = todayStr();
  reconcilePastStreaks();

  // Bank a Streak Freeze for each newly completed extra chore.
  tasks.forEach(t => {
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
      if (advanceStreak(s, today, { freezable: false })) {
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
    if (advanceStreak(s, today, { freezable: false })) {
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
  if (days.length === 5 && [1, 2, 3, 4, 5].every(d => days.includes(d))) return "Weekdays";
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
  loginScreen.style.display = "flex";
  applyActiveTheme();
  refreshAvatarLabels();
  if (floatingAdd) floatingAdd.style.display = "none";
  const sb0 = document.getElementById("settingsBtn");
  if (sb0) sb0.style.display = "none";
}

function showApp() {
  loginScreen.style.display = "none";
  app.style.display = "block";
  applyActiveTheme();
  refreshAvatarLabels();
  userSelect.value = viewFilter;
  if (floatingAdd) {
    floatingAdd.style.display = isParent() ? "block" : "none";
  }
  const sb = document.getElementById("settingsBtn");
  if (sb) sb.style.display = isParent() ? "" : "none";
}

function openAddModal(task = null) {
  if (!isParent()) return; // kids can never add or edit tasks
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
  if (!isParent()) return; // kids can never add or edit tasks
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
      task.updatedAt = new Date().toISOString(); // v55: edits sync to the other devices (newest updatedAt wins)
      lastLocalEditAt = Date.now();
      publishTasksToMqtt();
    }
  } else {
    const viaAlexa = Boolean(KID_NAMES.includes(person) && (mqttIsLive() || flespiToken || (gasWebhookUrl && gasWebhookSecret))); // v49: Apps Script webhook also counts // was: mqttIsLive() || (webhookUrl && webhookKey). DEPRECATED: browser→api2.cursor.sh webhook, main check-off path through v36; kept from v37 to v44 only as a silent fallback when MQTT was offline; replaced by Flespi MQTT sync (v37). Commented out in v45 for reference.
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
  settingsModal.style.display = "flex";
}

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
  const editable = isParent() ? `style="cursor:pointer" data-edit-id="${t.id}"` : "";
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
  if (!currentUser) {
    showLogin();
    return;
  }
  showApp();

  const filtered = getFilteredTasks();
  renderDateBar();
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
    const groups = groupByDay(catTasks);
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

    if (isParent()) {
      document.querySelectorAll("[data-edit-id]").forEach(el => {
        el.onclick = () => {
          const task = tasks.find(t => String(t.id) === String(el.dataset.editId));
          if (task && isParent()) openAddModal(task);
        };
      });
    }
  }
  applyJumpHighlight(); // v50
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
  else if (dayOutcome(person, category, today) === "empty") { todayText = "No tasks today · counts ✅"; todayKind = "done"; }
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
    '<p class="trk-legend muted-p">Tiers: ' + TIERS.map(t => t.emoji + " " + tierName(t) + " " + t.days + "d").join(" · ") + '. A day with no tasks in a category (weekends, school holidays) counts as a streak day. "—" = never has tasks in that category.</p>';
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
    "<p><strong>🔥 Streaks:</strong> Finish <strong>all</strong> of a person's tasks in a category (🪥 Hygiene, 🎒 School Prep, 📝 Homework, 🧹 Chores) to grow that category's streak. Finishing everything across all categories grows the overall streak. Missing a day resets it. A day with <strong>no tasks</strong> in a category counts as a streak day (+1), including today; a category a person never has shows —.</p>" +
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
    document.querySelector(".tabs button.active")?.classList.remove("active");
    btn.classList.add("active");
    currentTab = btn.dataset.tab;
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
