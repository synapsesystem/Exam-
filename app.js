// ── Config ──────────────────────────────────────────────────────────────────
const DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
const GDRIVE_MCP_URL = "https://drivemcp.googleapis.com/mcp/v1";
const DRIVE_FILE_ID   = "1CEvXfZlG-ZZ2xNaTs0lZuqFGOTfNLdQ8";
const DRIVE_FOLDER_URL = "https://drive.google.com/drive/folders/1uxnzy3-enVOgGPY5Q7tduw1JgPJdXnyA";
const PRIORITY_COLORS = { high: "#ff4136", normal: "#f5a623", low: "#7bc8f6" };

// ── State ────────────────────────────────────────────────────────────────────
const state = {
  dayChecks: DAYS.reduce((a, d) => ({ ...a, [d]: { studied: false, avoided: false } }), {}),
  activeDay: null,
  energy: null,
  mantraOpen: false,
  currentTab: "tracker",
  subjects: ["Mathematics", "Physics", "Chemistry", "English"],
  studyLog: [],
  logOpen: false,
  logForm: { subject: "Mathematics", duration: 60, notes: "" },
  todos: [],
  todoForm: { subject: "Mathematics", task: "", priority: "normal" },
};

// ── Helpers ──────────────────────────────────────────────────────────────────
function todayDayKey() {
  const d = new Date().getDay();
  return DAYS[d === 0 ? 6 : d - 1];
}
function todayLabel() {
  return new Date().toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short" });
}
function nowTime() {
  return new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}
function studiedCount() {
  return Object.values(state.dayChecks).filter(d => d.studied).length;
}
function el(id) { return document.getElementById(id); }

// ── Drive API ────────────────────────────────────────────────────────────────
async function callDrive(prompt) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1024,
      messages: [{ role: "user", content: prompt }],
      mcp_servers: [{ type: "url", url: GDRIVE_MCP_URL, name: "gdrive" }],
    }),
  });
  const data = await res.json();
  return (data.content || []).filter(b => b.type === "text").map(b => b.text).join("\n");
}

function setDriveMsg(msg, type = "working") {
  const el = document.getElementById("drive-msg");
  el.textContent = msg;
  el.className = type;
}

async function saveToGDrive() {
  setDriveMsg("Saving to Drive…", "working");
  document.getElementById("btn-save").disabled = true;
  document.getElementById("btn-load").disabled = true;
  try {
    const payload = JSON.stringify({
      owner: "pj895386@gmail.com",
      dayChecks: state.dayChecks,
      studyLog: state.studyLog,
      todos: state.todos,
      subjects: state.subjects,
      lastUpdated: new Date().toISOString(),
    }, null, 2);
    await callDrive(`Update the Google Drive file with ID "${DRIVE_FILE_ID}" with this exact JSON content:\n${payload}`);
    setDriveMsg("✔ Saved → Exam Week Tracker / exam-week-tracker.json", "success");
  } catch {
    setDriveMsg("✗ Save failed — reconnect Drive and try again", "error");
  }
  document.getElementById("btn-save").disabled = false;
  document.getElementById("btn-load").disabled = false;
}

async function loadFromGDrive() {
  setDriveMsg("Loading from Drive…", "working");
  document.getElementById("btn-save").disabled = true;
  document.getElementById("btn-load").disabled = true;
  try {
    const text = await callDrive(`Download and return the full text content of the Google Drive file with ID "${DRIVE_FILE_ID}".`);
    const jsonMatch = text.match(/\{[\s\S]+\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (parsed.dayChecks) state.dayChecks = parsed.dayChecks;
      if (parsed.studyLog)  state.studyLog  = parsed.studyLog;
      if (parsed.todos)     state.todos     = parsed.todos;
      if (parsed.subjects)  state.subjects  = parsed.subjects;
      renderAll();
      setDriveMsg("✔ Loaded from Drive", "success");
    } else {
      setDriveMsg("No data found — save first", "error");
    }
  } catch {
    setDriveMsg("✗ Load failed — reconnect Drive and try again", "error");
  }
  document.getElementById("btn-save").disabled = false;
  document.getElementById("btn-load").disabled = false;
}

// ── Tab Switching ─────────────────────────────────────────────────────────────
function switchTab(tab) {
  state.currentTab = tab;
  document.querySelectorAll(".tab-btn").forEach(b => {
    b.className = "tab-btn";
    if (b.dataset.tab === tab) b.classList.add(`active-${tab}`);
  });
  document.querySelectorAll(".tab-panel").forEach(p => {
    p.classList.toggle("active", p.id === `tab-${tab}`);
  });
  if (tab === "graph") renderGraph();
}

// ── Day Grid ──────────────────────────────────────────────────────────────────
function renderDayGrid() {
  const grid = el("day-grid");
  grid.innerHTML = "";
  DAYS.forEach(day => {
    const d = state.dayChecks[day];
    const cell = document.createElement("div");
    cell.className = "day-cell" + (d.studied ? " studied" : "") + (state.activeDay === day ? " active" : "");
    cell.innerHTML = `<div class="day-name">${day}</div><div class="day-icon">${d.studied ? "✅" : "⬜"}</div>`;
    cell.addEventListener("click", () => toggleDayDetail(day));
    grid.appendChild(cell);
  });

  // Progress bar
  const count = studiedCount();
  const fill = el("progress-fill");
  fill.style.width = `${(count / 6) * 100}%`;
  fill.className = "progress-fill" + (count >= 5 ? " goal" : "");
  el("progress-count").textContent = `${count}/6`;
  el("progress-count").style.color = count >= 5 ? "#4caf50" : "#e8e0d0";
}

function toggleDayDetail(day) {
  if (state.activeDay === day) {
    state.activeDay = null;
    el("day-detail").classList.remove("open");
  } else {
    state.activeDay = day;
    renderDayDetail(day);
    el("day-detail").classList.add("open");
  }
  renderDayGrid();
}

function renderDayDetail(day) {
  el("day-detail-title").textContent = `${day} — END OF DAY`;
  const d = state.dayChecks[day];

  ["studied", "avoided"].forEach(key => {
    const row = el(`check-${key}`);
    row.className = "check-row" + (d[key] ? " checked" : "");
    el(`checkmark-${key}`).textContent = d[key] ? "✔" : "○";
    row.onclick = () => {
      state.dayChecks[day][key] = !state.dayChecks[day][key];
      renderDayDetail(day);
      renderDayGrid();
    };
  });
}

// ── Log Session ───────────────────────────────────────────────────────────────
function toggleLogForm(open) {
  state.logOpen = open;
  el("log-form").style.display = open ? "flex" : "none";
  el("btn-open-log").style.display = open ? "none" : "block";
  if (open) renderSubjectSelect("log-subject", state.logForm.subject);
}

function renderSubjectSelect(selectId, currentVal) {
  const sel = el(selectId);
  sel.innerHTML = state.subjects.map(s =>
    `<option value="${s}" ${s === currentVal ? "selected" : ""}>${s}</option>`
  ).join("");
}

function logStudy() {
  const subject  = el("log-subject").value;
  const duration = Number(el("log-duration").value) || 60;
  const notes    = el("log-notes").value.trim();
  const day      = todayDayKey();

  state.studyLog.unshift({ id: Date.now(), date: todayLabel(), day, time: nowTime(), subject, duration, notes });
  state.dayChecks[day].studied = true;

  toggleLogForm(false);
  el("log-notes").value = "";
  renderDayGrid();
  renderLog();
  if (state.currentTab === "graph") renderGraph();
}

// ── Energy ────────────────────────────────────────────────────────────────────
function selectEnergy(level) {
  if (state.energy === level) {
    state.energy = null;
    el("energy-detail").classList.remove("open");
    document.querySelectorAll(".energy-card").forEach(c => c.className = "energy-card");
  } else {
    state.energy = level;
    el("energy-detail").classList.add("open");
    el("energy-high").className = "energy-card" + (level === "high" ? " active-high" : "");
    el("energy-low").className  = "energy-card" + (level === "low"  ? " active-low"  : "");
    renderEnergyDetail(level);
  }
}

function renderEnergyDetail(level) {
  const d = el("energy-detail");
  if (level === "high") {
    d.innerHTML = `
      <div class="block-row">
        <span class="block-tag green">BLOCK 1</span>
        <span class="block-name">MAIN STUDY</span><span class="block-time">60–120 min</span>
      </div>
      <div class="block-row">
        <span class="block-tag green">BLOCK 2</span>
        <span class="block-name">MAIN STUDY</span><span class="block-time">60–120 min</span>
      </div>
      <div class="block-row optional">
        <span class="block-tag gray">BLOCK 3</span>
        <span class="block-name">LIGHT REVIEW</span><span class="block-time">20–30 min (optional)</span>
      </div>`;
  } else {
    d.innerHTML = `
      <div class="block-row">
        <span class="block-tag yellow">BLOCK 1</span>
        <span class="block-name">MAIN STUDY</span><span class="block-time">60 min — enough</span>
      </div>`;
  }
}

// ── Subjects ──────────────────────────────────────────────────────────────────
function renderSubjects() {
  const wrap = el("subject-chips");
  wrap.innerHTML = "";
  state.subjects.forEach(s => {
    const chip = document.createElement("div");
    chip.className = "subject-chip";
    chip.innerHTML = `${s} <button class="remove-chip" aria-label="Remove ${s}">×</button>`;
    chip.querySelector(".remove-chip").addEventListener("click", () => removeSubject(s));
    wrap.appendChild(chip);
  });
  // Sync all subject selects
  renderSubjectSelect("log-subject",  el("log-subject")?.value  || state.subjects[0]);
  renderSubjectSelect("todo-subject", el("todo-subject")?.value || state.subjects[0]);
}

function addSubject() {
  const inp = el("new-subject");
  const s = inp.value.trim();
  if (s && !state.subjects.includes(s)) {
    state.subjects.push(s);
    inp.value = "";
    renderSubjects();
  }
}

function removeSubject(s) {
  state.subjects = state.subjects.filter(x => x !== s);
  renderSubjects();
}

// ── Mantra ────────────────────────────────────────────────────────────────────
function toggleMantra() {
  state.mantraOpen = !state.mantraOpen;
  el("mantra-icon").style.display = state.mantraOpen ? "none" : "block";
  el("mantra-text").classList.toggle("open", state.mantraOpen);
}

// ── To-Do ─────────────────────────────────────────────────────────────────────
function setPriority(p) {
  state.todoForm.priority = p;
  document.querySelectorAll(".priority-btn").forEach(b => {
    b.className = "priority-btn" + (b.dataset.priority === p ? ` active-${p}` : "");
  });
}

function addTodo() {
  const task = el("todo-task").value.trim();
  if (!task) return;
  const subject  = el("todo-subject").value;
  const priority = state.todoForm.priority;
  state.todos.unshift({ id: Date.now(), task, subject, priority, done: false });
  el("todo-task").value = "";
  renderTodos();
}

function toggleTodo(id) {
  const t = state.todos.find(t => t.id === id);
  if (t) { t.done = !t.done; renderTodos(); }
}

function deleteTodo(id) {
  state.todos = state.todos.filter(t => t.id !== id);
  renderTodos();
}

function renderTodos() {
  const wrap = el("todo-list");
  wrap.innerHTML = "";

  const hasTodos = state.todos.length > 0;
  if (!hasTodos) {
    wrap.innerHTML = `<div class="empty-state">No tasks yet. Add one above.</div>`;
    return;
  }

  ["high", "normal", "low"].forEach(prio => {
    const group = state.todos.filter(t => t.priority === prio);
    if (!group.length) return;

    const groupEl = document.createElement("div");
    groupEl.style.marginBottom = "18px";
    groupEl.innerHTML = `<div class="priority-group-label ${prio}">${prio.toUpperCase()} PRIORITY</div>`;

    group.forEach(t => {
      const item = document.createElement("div");
      item.className = "todo-item" + (t.done ? " done" : "");
      item.innerHTML = `
        <div class="todo-checkbox ${prio} ${t.done ? "checked" : ""}">${t.done ? "✓" : ""}</div>
        <div class="todo-info">
          <div class="todo-task ${t.done ? "done" : ""}">${t.task}</div>
          <div class="todo-subject">${t.subject}</div>
        </div>
        <button class="todo-delete">×</button>`;
      item.querySelector(".todo-checkbox").addEventListener("click", () => toggleTodo(t.id));
      item.querySelector(".todo-delete").addEventListener("click", () => deleteTodo(t.id));
      groupEl.appendChild(item);
    });

    wrap.appendChild(groupEl);
  });
}

// ── Graph ─────────────────────────────────────────────────────────────────────
function renderGraph() {
  renderBarChart();
  renderSubjectBars();
  renderSummaryCards();
}

function renderBarChart() {
  const wrap = el("bar-chart");
  if (!wrap) return;
  wrap.innerHTML = "";

  const maxMin = Math.max(...DAYS.map(day =>
    state.studyLog.filter(l => l.day === day).reduce((s, l) => s + Number(l.duration), 0)
  ), 1);

  DAYS.forEach(day => {
    const mins = state.studyLog.filter(l => l.day === day).reduce((s, l) => s + Number(l.duration), 0);
    const pct  = (mins / maxMin) * 100;
    const color = mins >= 120 ? "#4caf50" : mins > 0 ? "#7bc8f6" : "#1a1a1a";

    const col = document.createElement("div");
    col.className = "bar-col";
    col.innerHTML = `
      <div class="bar-fill" style="height:${pct}%; background:${color};">
        <div class="bar-tooltip">${mins} min</div>
      </div>
      <div class="bar-label">${day}</div>`;
    wrap.appendChild(col);
  });

  const noData = state.studyLog.length === 0;
  el("chart-wrap").style.display = noData ? "none" : "block";
  el("chart-empty").style.display = noData ? "block" : "none";
}

function renderSubjectBars() {
  const wrap = el("subject-bars");
  wrap.innerHTML = "";

  const stats = state.subjects.map(s => ({
    subject: s,
    total: state.studyLog.filter(l => l.subject === s).reduce((a, l) => a + Number(l.duration), 0),
    sessions: state.studyLog.filter(l => l.subject === s).length,
  })).filter(s => s.total > 0);

  if (!stats.length) {
    wrap.innerHTML = `<div class="empty-state" style="padding:24px">No subject data yet</div>`;
    return;
  }

  const max = Math.max(...stats.map(s => s.total), 1);
  stats.forEach(s => {
    const row = document.createElement("div");
    row.className = "subject-bar-row";
    row.innerHTML = `
      <div class="subject-bar-header">
        <span class="subject-bar-name">${s.subject}</span>
        <span class="subject-bar-stat">${s.total} min · ${s.sessions} session${s.sessions !== 1 ? "s" : ""}</span>
      </div>
      <div class="subject-track">
        <div class="subject-fill" style="width:${(s.total / max) * 100}%"></div>
      </div>`;
    wrap.appendChild(row);
  });
}

function renderSummaryCards() {
  const totalMin  = state.studyLog.reduce((a, l) => a + l.duration, 0);
  const sessions  = state.studyLog.length;
  const studyDays = studiedCount();

  el("summary-total-min").textContent  = totalMin;
  el("summary-sessions").textContent   = sessions;
  el("summary-study-days").textContent = studyDays;
}

// ── Log Tab ───────────────────────────────────────────────────────────────────
function renderLog() {
  const wrap = el("log-list");
  wrap.innerHTML = "";

  if (!state.studyLog.length) {
    wrap.innerHTML = `<div class="empty-state">No sessions yet.<br>Go to Tracker → Record Study Session.</div>`;
    return;
  }

  state.studyLog.forEach(entry => {
    const item = document.createElement("div");
    item.className = "log-entry";
    item.innerHTML = `
      <div class="log-entry-row">
        <div>
          <div class="log-subject">${entry.subject}</div>
          ${entry.notes ? `<div class="log-notes">${entry.notes}</div>` : ""}
        </div>
        <div>
          <div class="log-duration">${entry.duration} min</div>
          <div class="log-datetime">${entry.date} · ${entry.time}</div>
        </div>
      </div>`;
    wrap.appendChild(item);
  });
}

// ── Render All ────────────────────────────────────────────────────────────────
function renderAll() {
  renderDayGrid();
  renderSubjects();
  renderTodos();
  renderLog();
  if (state.currentTab === "graph") renderGraph();
}

// ── Init ──────────────────────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  // Tabs
  document.querySelectorAll(".tab-btn").forEach(b => {
    b.addEventListener("click", () => switchTab(b.dataset.tab));
  });

  // Drive buttons
  el("btn-save").addEventListener("click", saveToGDrive);
  el("btn-load").addEventListener("click", loadFromGDrive);

  // Log form
  el("btn-open-log").addEventListener("click", () => toggleLogForm(true));
  el("btn-cancel-log").addEventListener("click", () => toggleLogForm(false));
  el("btn-log-submit").addEventListener("click", logStudy);

  // Energy cards
  el("energy-high").addEventListener("click", () => selectEnergy("high"));
  el("energy-low").addEventListener("click",  () => selectEnergy("low"));

  // Subject add
  el("btn-add-subject").addEventListener("click", addSubject);
  el("new-subject").addEventListener("keydown", e => { if (e.key === "Enter") addSubject(); });

  // Mantra
  el("mantra-box").addEventListener("click", toggleMantra);

  // Priority buttons
  document.querySelectorAll(".priority-btn").forEach(b => {
    b.addEventListener("click", () => setPriority(b.dataset.priority));
  });

  // Todo add
  el("btn-add-todo").addEventListener("click", addTodo);
  el("todo-task").addEventListener("keydown", e => { if (e.key === "Enter") addTodo(); });

  // Initial render
  renderAll();
  switchTab("tracker");
});
