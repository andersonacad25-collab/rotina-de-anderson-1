const STORAGE_KEY = "minha-rotina-forte-v2";

const quotes = [
  "Disciplina pequena, repetida hoje, vira força amanhã.",
  "Faça o combinado antes de negociar com a preguiça.",
  "Seu futuro está olhando para o que você faz agora.",
  "Comece por cinco minutos. O resto ganha movimento.",
];

const chargeMessages = [
  "Você marcou isso como importante. Não jogue contra seu próprio futuro.",
  "Faça agora por 5 minutos. Começar é a parte mais difícil.",
  "Você não precisa estar motivado, precisa cumprir o combinado.",
  "Essa tarefa ainda está pendente. Resolva antes de abrir distrações.",
];

const defaultHabits = ["Acordar cedo", "Estudar", "Beber água", "Treinar", "Ler", "Dormir no horário"];
const defaultRoutine = [
  "Acordar",
  "Arrumar a cama",
  "Beber água",
  "Tomar banho",
  "Estudar ou trabalhar",
  "Pausa planejada",
  "Organização financeira rápida",
  "Revisar compromissos",
  "Dormir em horário definido",
];

const emptyState = () => ({
  appointments: [],
  tasks: [],
  habits: defaultHabits.map((name) => ({ id: uid(), name, frequency: "Diária", completions: [] })),
  finances: [],
  alerts: [],
  distractions: ["Instagram", "TikTok", "YouTube", "Jogos"],
  routine: defaultRoutine.map((text, index) => ({ id: uid(), text, time: index === 0 ? "06:30" : "" })),
  settings: {
    wakeTime: "06:30",
    sleepTime: "22:30",
    sounds: true,
    notifications: false,
  },
});

let state = loadState();
let view = "dashboard";
let editing = null;
let deferredInstall = null;
let focus = {
  mode: "focus",
  running: false,
  seconds: 25 * 60,
  timer: null,
};

const content = document.querySelector("#content");
const pageTitle = document.querySelector("#pageTitle");
const toast = document.querySelector("#toast");
const editDialog = document.querySelector("#editDialog");
const editForm = document.querySelector("#editForm");
const dialogTitle = document.querySelector("#dialogTitle");
const dialogFields = document.querySelector("#dialogFields");
const installBtn = document.querySelector("#installBtn");

const titles = {
  dashboard: "Painel do dia",
  agenda: "Agenda",
  tasks: "Tarefas diárias",
  habits: "Hábitos",
  focus: "Modo foco",
  finance: "Controle financeiro",
  routine: "Plano de Rotina",
  settings: "Configurações",
};

function uid() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function loadState() {
  const fallback = emptyState();
  const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("minha-rotina-forte-v1");
  if (!saved) return fallback;
  try {
    const parsed = JSON.parse(saved);
    return {
      ...fallback,
      ...parsed,
      habits: Array.isArray(parsed.habits) && parsed.habits.length ? parsed.habits : fallback.habits,
      routine: Array.isArray(parsed.routine) && parsed.routine.length ? parsed.routine : fallback.routine,
      alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
      settings: { ...fallback.settings, ...(parsed.settings || {}) },
    };
  } catch {
    return fallback;
  }
}

function save({ rerender = true } = {}) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (rerender) render();
}

function todayKey(date = new Date()) {
  const copy = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return copy.toISOString().slice(0, 10);
}

function monthKey(date = new Date()) {
  return todayKey(date).slice(0, 7);
}

function money(value) {
  return Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  }[char]));
}

function isTaskDoneToday(task) {
  return task.doneAt?.startsWith(todayKey());
}

function isHabitDoneToday(habit) {
  return (habit.completions || []).some((entry) => entry.date === todayKey());
}

function isOverdue(time, done) {
  if (!time || done) return false;
  return new Date(`${todayKey()}T${time}`) < new Date();
}

function todaysAppointments() {
  return state.appointments
    .filter((item) => item.date === todayKey())
    .sort((a, b) => (a.time || "").localeCompare(b.time || ""));
}

function dailyTasks() {
  return state.tasks.slice().sort((a, b) => (a.time || "").localeCompare(b.time || ""));
}

function monthFinance() {
  const current = monthKey();
  const items = state.finances.filter((item) => item.date?.startsWith(current));
  const income = items.filter((item) => item.type === "income").reduce((sum, item) => sum + Number(item.value || 0), 0);
  const expense = items.filter((item) => item.type === "expense").reduce((sum, item) => sum + Number(item.value || 0), 0);
  const categories = {};
  items.filter((item) => item.type === "expense").forEach((item) => {
    const key = item.category || "Outros";
    categories[key] = (categories[key] || 0) + Number(item.value || 0);
  });
  return { income, expense, balance: income - expense, categories, items };
}

function taskProgress() {
  const tasks = dailyTasks();
  if (!tasks.length) return 0;
  return Math.round((tasks.filter(isTaskDoneToday).length / tasks.length) * 100);
}

function render() {
  pageTitle.textContent = titles[view];
  document.querySelectorAll(".nav-btn").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === view);
  });
  const views = {
    dashboard: renderDashboard,
    agenda: renderAgenda,
    tasks: renderTasks,
    habits: renderHabits,
    focus: renderFocus,
    finance: renderFinance,
    routine: renderRoutine,
    settings: renderSettings,
  };
  views[view]();
}

function renderDashboard() {
  const finance = monthFinance();
  const pendingTasks = dailyTasks().filter((task) => !isTaskDoneToday(task));
  const habitDone = state.habits.filter(isHabitDoneToday).length;
  const overdueTasks = pendingTasks.filter((task) => isOverdue(task.time, false));
  content.innerHTML = `
    <section class="hero">
      <div>
        <p class="date-line">${new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}</p>
        <p class="quote">${quotes[new Date().getDate() % quotes.length]}</p>
      </div>
      <div class="stats">
        <div class="stat"><strong>${todaysAppointments().length}</strong><span>compromissos hoje</span></div>
        <div class="stat"><strong>${pendingTasks.length}</strong><span>tarefas pendentes</span></div>
        <div class="stat"><strong>${habitDone}/${state.habits.length}</strong><span>hábitos feitos</span></div>
        <div class="stat"><strong>${money(finance.balance)}</strong><span>saldo do mês</span></div>
      </div>
    </section>
    ${overdueTasks.length ? chargeBox() : ""}
    ${alertPanel()}
    <section class="panel">${sectionHead("Compromissos de hoje", "agenda")}${cards(todaysAppointments(), appointmentCard)}</section>
    <section class="panel">${sectionHead("Tarefas do dia", "tasks")}${progressHtml(taskProgress())}${cards(pendingTasks, taskCard)}</section>
    <section class="panel">${sectionHead("Hábitos do dia", "habits")}${cards(state.habits, habitCard)}</section>
    <section class="panel">${sectionHead("Resumo financeiro do mês", "finance")}${financeSummary(finance)}</section>
  `;
}

function sectionHead(title, target) {
  return `<div class="panel-head"><h2>${title}</h2><button class="mini" type="button" data-go="${target}">Abrir</button></div>`;
}

function chargeBox() {
  const message = chargeMessages[new Date().getMinutes() % chargeMessages.length];
  return `<section class="alert-box"><strong>Cobrança pessoal</strong><p>${message}</p></section>`;
}

function alertPanel() {
  const active = state.alerts.filter((alert) => !alert.done && new Date(alert.dueAt) <= new Date());
  if (!active.length) return "";
  return `
    <section class="panel">
      <div class="panel-head"><h2>Alertas e lembretes</h2><span class="badge warn">${active.length}</span></div>
      <div class="cards">${active.slice(0, 4).map(alertCard).join("")}</div>
    </section>`;
}

function alertCard(alert) {
  return `
    <article class="card important">
      <div class="badge-row"><span class="badge warn">${alert.kind}</span><span class="badge">${new Date(alert.dueAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span></div>
      <h3>${escapeHtml(alert.title)}</h3>
      <p class="meta">${escapeHtml(alert.body)}</p>
      <div class="actions">
        <button class="mini" type="button" data-snooze-alert="${alert.id}">Adiar 10 minutos</button>
        <button class="mini" type="button" data-done-alert="${alert.id}">Marcar como feito</button>
        <button class="mini" type="button" data-open-alert="${alert.id}">Ver compromisso</button>
      </div>
    </article>`;
}

function progressHtml(value) {
  return `<div><p class="small">Progresso diário: ${value}%</p><div class="progress"><span style="width:${value}%"></span></div></div>`;
}

function cards(items, renderer) {
  return `<div class="cards">${items.length ? items.map(renderer).join("") : `<p class="empty wide">Nada registrado aqui ainda.</p>`}</div>`;
}

function appointmentCard(item) {
  const important = item.importance === "alta";
  return `
    <article class="card ${important ? "important" : ""} ${item.done ? "done" : ""}">
      <div class="badge-row">
        <span class="badge ${important ? "warn" : ""}">${item.importance || "média"}</span>
        <span class="badge">${item.date || ""} ${item.time || ""}</span>
        ${item.done ? `<span class="badge ok">concluído</span>` : ""}
      </div>
      <h3>${escapeHtml(item.title)}</h3>
      <p class="meta">${escapeHtml(item.description || "Sem descrição")}</p>
      <div class="actions">
        <button class="mini" type="button" data-complete-appointment="${item.id}">${item.done ? "Reabrir" : "Concluir"}</button>
        <button class="mini" type="button" data-edit="appointment:${item.id}">Editar</button>
        <button class="mini danger" type="button" data-delete="appointment:${item.id}">Excluir</button>
      </div>
    </article>`;
}

function taskCard(item) {
  const done = isTaskDoneToday(item);
  const overdue = isOverdue(item.time, done);
  return `
    <article class="card ${overdue ? "overdue" : ""} ${done ? "done" : ""}">
      <div class="badge-row">
        <span class="badge ${item.priority === "alta" ? "warn" : ""}">${item.priority || "média"}</span>
        <span class="badge">${item.time || "sem horário"}</span>
        ${overdue ? `<span class="badge danger">atrasada</span>` : ""}
      </div>
      <h3>${escapeHtml(item.name)}</h3>
      <p class="meta">${escapeHtml(item.description || "Sem descrição")}</p>
      ${item.doneAt ? `<p class="small">Última conclusão: ${new Date(item.doneAt).toLocaleString("pt-BR")}</p>` : ""}
      <div class="actions">
        <button class="mini" type="button" data-complete-task="${item.id}">Eu realmente fiz</button>
        <button class="mini" type="button" data-edit="task:${item.id}">Editar</button>
        <button class="mini danger" type="button" data-delete="task:${item.id}">Excluir</button>
      </div>
    </article>`;
}

function habitCard(item) {
  const done = isHabitDoneToday(item);
  return `
    <article class="card ${done ? "done" : "missed"}">
      <div class="badge-row">
        <span class="badge">${item.frequency || "Diária"}</span>
        <span class="badge ${done ? "ok" : "warn"}">${done ? "feito hoje" : "pendente"}</span>
      </div>
      <h3>${escapeHtml(item.name)}</h3>
      <p class="meta">Sequência atual: ${habitStreak(item)} dia(s)</p>
      <div class="actions">
        <button class="mini" type="button" data-complete-habit="${item.id}">Marcar feito</button>
        <button class="mini" type="button" data-edit="habit:${item.id}">Editar</button>
        <button class="mini danger" type="button" data-delete="habit:${item.id}">Excluir</button>
      </div>
    </article>`;
}

function habitStreak(habit) {
  const dates = new Set((habit.completions || []).map((entry) => entry.date));
  let streak = 0;
  const cursor = new Date();
  while (dates.has(todayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function renderAgenda() {
  const list = state.appointments.slice().sort((a, b) => `${a.date || ""}${a.time || ""}`.localeCompare(`${b.date || ""}${b.time || ""}`));
  content.innerHTML = `
    ${alertPanel()}
    <section class="panel">
      <div class="panel-head"><h2>Novo compromisso</h2></div>
      <form class="inline-form" data-form="appointment">
        ${input("title", "Título", "text", "", true)}
        ${input("date", "Data", "date", todayKey(), true)}
        ${input("time", "Horário", "time")}
        ${select("importance", "Importância", ["baixa", "média", "alta"], "média")}
        ${textarea("description", "Descrição", "wide")}
        <button class="primary wide" type="submit">Salvar compromisso</button>
      </form>
    </section>
    <section class="panel"><div class="panel-head"><h2>Compromissos</h2></div>${cards(list, appointmentCard)}</section>`;
}

function renderTasks() {
  const overdue = dailyTasks().some((task) => isOverdue(task.time, isTaskDoneToday(task)));
  content.innerHTML = `
    ${alertPanel()}
    <section class="panel">
      <div class="panel-head"><h2>Progresso</h2><strong>${taskProgress()}%</strong></div>
      ${progressHtml(taskProgress())}
      ${overdue ? chargeBox() : ""}
    </section>
    <section class="panel">
      <div class="panel-head"><h2>Nova tarefa diária</h2></div>
      <form class="inline-form" data-form="task">
        ${input("name", "Nome da tarefa", "text", "", true)}
        ${input("time", "Horário sugerido", "time")}
        ${select("priority", "Prioridade", ["baixa", "média", "alta"], "média")}
        ${textarea("description", "Descrição", "wide")}
        <button class="primary wide" type="submit">Criar tarefa</button>
      </form>
    </section>
    <section class="panel"><div class="panel-head"><h2>Tarefas</h2></div>${cards(dailyTasks(), taskCard)}</section>`;
}

function renderHabits() {
  content.innerHTML = `
    <section class="panel">
      <div class="panel-head"><h2>Novo hábito</h2></div>
      <form class="inline-form" data-form="habit">
        ${input("name", "Hábito", "text", "", true)}
        ${input("frequency", "Frequência", "text", "Diária")}
        <button class="primary wide" type="submit">Cadastrar hábito</button>
      </form>
    </section>
    <section class="panel"><div class="panel-head"><h2>Hábitos de hoje</h2></div>${cards(state.habits, habitCard)}</section>`;
}

function renderFocus() {
  const label = focus.mode === "focus" ? "Foco" : "Pausa";
  content.innerHTML = `
    <section class="focus-screen">
      <div class="grid">
        <p class="eyebrow">${label}</p>
        <div class="timer">${formatTime(focus.seconds)}</div>
        <h2>Agora é hora de focar. Evite redes sociais e distrações.</h2>
        <p class="meta">O navegador não consegue bloquear outros apps diretamente. Enquanto o foco estiver ativo, este app mostra alertas e lembretes fortes.</p>
        <div class="actions">
          <button class="primary" type="button" data-focus="${focus.running ? "pause" : "start"}">${focus.running ? "Pausar" : "Iniciar"}</button>
          <button class="secondary" type="button" data-focus="reset">Reiniciar</button>
          <button class="secondary" type="button" data-focus="switch">Alternar foco/pausa</button>
        </div>
      </div>
    </section>
    <section class="panel">
      <div class="panel-head"><h2>Distrações declaradas</h2></div>
      <form class="inline-form" data-form="distraction">
        ${input("name", "App ou site", "text", "", true)}
        <button class="primary" type="submit">Adicionar</button>
      </form>
      <div class="badge-row">${state.distractions.map((item) => `<span class="badge">${escapeHtml(item)} <button class="mini" type="button" data-remove-distraction="${escapeHtml(item)}">×</button></span>`).join("")}</div>
    </section>`;
}

function renderFinance() {
  const finance = monthFinance();
  content.innerHTML = `
    ${finance.expense > finance.income ? `<section class="alert-box"><strong>Atenção</strong><p>Os gastos do mês estão maiores que as entradas.</p></section>` : ""}
    <section class="panel">${financeSummary(finance)}</section>
    <section class="panel">
      <div class="panel-head"><h2>Novo registro</h2></div>
      <form class="inline-form" data-form="finance">
        ${select("type", "Tipo", [["income", "Entrada"], ["expense", "Saída/gasto"]])}
        ${input("value", "Valor", "number", "", true)}
        ${input("category", "Categoria", "text", "Geral")}
        ${input("date", "Data", "date", todayKey(), true)}
        ${input("description", "Descrição", "text", "", false, "wide")}
        <button class="primary wide" type="submit">Registrar</button>
      </form>
    </section>
    <section class="panel"><div class="panel-head"><h2>Movimentações</h2></div>${cards(state.finances.slice().reverse(), financeCard)}</section>`;
}

function financeSummary(finance) {
  const cats = Object.entries(finance.categories);
  return `
    <div class="finance-grid">
      <div class="stat"><strong>${money(finance.income)}</strong><span>entradas</span></div>
      <div class="stat"><strong>${money(finance.expense)}</strong><span>saídas</span></div>
      <div class="stat"><strong>${money(finance.balance)}</strong><span>saldo</span></div>
    </div>
    <div class="grid">
      <h3>Gastos por categoria</h3>
      ${cats.length ? cats.map(([name, value]) => `<p class="small">${escapeHtml(name)}: <strong>${money(value)}</strong></p>`).join("") : `<p class="empty">Sem gastos neste mês.</p>`}
    </div>`;
}

function financeCard(item) {
  return `
    <article class="card">
      <div class="badge-row"><span class="badge ${item.type === "expense" ? "warn" : "ok"}">${item.type === "expense" ? "saída" : "entrada"}</span><span class="badge">${item.date}</span></div>
      <h3>${money(item.value)}</h3>
      <p class="meta">${escapeHtml(item.description || "Sem descrição")} · ${escapeHtml(item.category || "Geral")}</p>
      <div class="actions"><button class="mini" type="button" data-edit="finance:${item.id}">Editar</button><button class="mini danger" type="button" data-delete="finance:${item.id}">Excluir</button></div>
    </article>`;
}

function renderRoutine() {
  content.innerHTML = `
    <section class="panel">
      <div class="panel-head"><h2>Adicionar passo</h2></div>
      <form class="inline-form" data-form="routine">
        ${input("time", "Horário", "time")}
        ${input("text", "Atividade", "text", "", true)}
        <button class="primary wide" type="submit">Adicionar à rotina</button>
      </form>
    </section>
    <section class="panel">
      <div class="panel-head"><h2>Rotina inicial editável</h2></div>
      <div class="grid">
        ${state.routine.map((item, index) => `
          <article class="card routine-item">
            <span class="badge">${index + 1}</span>
            <div><h3>${escapeHtml(item.text)}</h3><p class="meta">${item.time || "Sem horário definido"}</p></div>
            <div class="actions"><button class="mini" type="button" data-edit="routine:${item.id}">Editar</button><button class="mini danger" type="button" data-delete="routine:${item.id}">Excluir</button></div>
          </article>`).join("")}
      </div>
    </section>`;
}

function renderSettings() {
  content.innerHTML = `
    <section class="panel">
      <div class="panel-head"><h2>Preferências</h2></div>
      <form class="inline-form" data-form="settings">
        ${input("wakeTime", "Horário ideal de acordar", "time", state.settings.wakeTime)}
        ${input("sleepTime", "Horário ideal de dormir", "time", state.settings.sleepTime)}
        ${select("sounds", "Sons", [["true", "Ativados"], ["false", "Desativados"]], String(state.settings.sounds))}
        ${select("notifications", "Notificações", [["true", "Ativadas"], ["false", "Desativadas"]], String(state.settings.notifications))}
        <button class="primary wide" type="submit">Salvar ajustes</button>
      </form>
      <button class="secondary" type="button" id="permissionBtn">Pedir permissão de notificações</button>
      <button class="danger" type="button" id="resetBtn">Resetar todos os dados</button>
    </section>
    <section class="panel">
      <h2>Sobre o PWA</h2>
      <p class="meta">Os dados ficam somente neste navegador usando localStorage. Depois de carregado, o app funciona offline com cache básico.</p>
    </section>`;
}

function input(name, label, type, value = "", required = false, extraClass = "") {
  const step = type === "number" ? ` step="0.01" min="0"` : "";
  return `<div class="field ${extraClass}"><label for="${name}">${label}</label><input id="${name}" name="${name}" type="${type}" value="${escapeHtml(value)}"${step} ${required ? "required" : ""}></div>`;
}

function textarea(name, label, extraClass = "") {
  return `<div class="field ${extraClass}"><label for="${name}">${label}</label><textarea id="${name}" name="${name}"></textarea></div>`;
}

function select(name, label, options, value = "") {
  return `<div class="field"><label for="${name}">${label}</label><select id="${name}" name="${name}">
    ${options.map((option) => {
      const val = Array.isArray(option) ? option[0] : option;
      const text = Array.isArray(option) ? option[1] : option;
      return `<option value="${escapeHtml(val)}" ${String(val) === value ? "selected" : ""}>${escapeHtml(text)}</option>`;
    }).join("")}
  </select></div>`;
}

function addItem(type, data) {
  const item = { id: uid(), ...data };
  if (type === "appointment") state.appointments.push({ done: false, reminded: "", ...item });
  if (type === "task") state.tasks.push({ doneAt: "", overdueAlerted: "", ...item });
  if (type === "habit") state.habits.push({ frequency: "Diária", completions: [], ...item });
  if (type === "finance") state.finances.push({ ...item, value: Number(item.value || 0) });
  if (type === "routine") state.routine.push(item);
  if (type === "distraction" && data.name.trim()) state.distractions.push(data.name.trim());
  save();
  showToast("Salvo.");
}

function deleteItem(type, id) {
  if (!confirm("Excluir este item?")) return;
  const map = { appointment: "appointments", task: "tasks", habit: "habits", finance: "finances", routine: "routine" };
  state[map[type]] = state[map[type]].filter((item) => item.id !== id);
  save();
}

function completeTask(id) {
  const task = state.tasks.find((item) => item.id === id);
  if (!task) return;
  task.doneAt = new Date().toISOString();
  markRelatedAlertsDone("task", id);
  save();
  notify("Tarefa concluída", "Você realmente fez. Isso conta.");
}

function completeHabit(id) {
  const habit = state.habits.find((item) => item.id === id);
  if (!habit) return;
  habit.completions = habit.completions || [];
  if (!isHabitDoneToday(habit)) habit.completions.push({ date: todayKey(), at: new Date().toISOString() });
  save();
}

function toggleAppointment(id) {
  const item = state.appointments.find((entry) => entry.id === id);
  if (!item) return;
  item.done = !item.done;
  if (item.done) markRelatedAlertsDone("appointment", id);
  save();
}

function openEdit(type, id) {
  const map = { appointment: "appointments", task: "tasks", habit: "habits", finance: "finances", routine: "routine" };
  const item = state[map[type]].find((entry) => entry.id === id);
  if (!item) return;
  editing = { type, id };
  dialogTitle.textContent = "Editar";
  const fields = {
    appointment: [input("title", "Título", "text", item.title), textarea("description", "Descrição"), input("date", "Data", "date", item.date), input("time", "Horário", "time", item.time), select("importance", "Importância", ["baixa", "média", "alta"], item.importance)],
    task: [input("name", "Nome", "text", item.name), textarea("description", "Descrição"), input("time", "Horário", "time", item.time), select("priority", "Prioridade", ["baixa", "média", "alta"], item.priority)],
    habit: [input("name", "Hábito", "text", item.name), input("frequency", "Frequência", "text", item.frequency || "Diária")],
    finance: [select("type", "Tipo", [["income", "Entrada"], ["expense", "Saída/gasto"]], item.type), input("description", "Descrição", "text", item.description), input("value", "Valor", "number", item.value), input("category", "Categoria", "text", item.category), input("date", "Data", "date", item.date)],
    routine: [input("time", "Horário", "time", item.time), input("text", "Atividade", "text", item.text)],
  };
  dialogFields.innerHTML = fields[type].join("");
  const desc = dialogFields.querySelector("[name='description']");
  if (desc) desc.value = item.description || "";
  editDialog.showModal();
}

function saveEdit() {
  const data = Object.fromEntries(new FormData(editForm).entries());
  const map = { appointment: "appointments", task: "tasks", habit: "habits", finance: "finances", routine: "routine" };
  const list = state[map[editing.type]];
  const index = list.findIndex((item) => item.id === editing.id);
  if (index < 0) return;
  if (editing.type === "finance") data.value = Number(data.value || 0);
  list[index] = { ...list[index], ...data };
  save();
}

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  const rest = (seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${rest}`;
}

function tickFocus() {
  if (!focus.running) return;
  focus.seconds -= 1;
  if (focus.seconds <= 0) {
    playBeep();
    notify("Tempo finalizado", focus.mode === "focus" ? "Hora da pausa de 5 minutos." : "Pausa finalizada. Volte ao foco.");
    focus.mode = focus.mode === "focus" ? "break" : "focus";
    focus.seconds = focus.mode === "focus" ? 25 * 60 : 5 * 60;
  }
  if (view === "focus") renderFocus();
}

function setFocus(action) {
  if (action === "start") {
    focus.running = true;
    notify("Modo foco ativo", "Agora é hora de focar. Evite redes sociais e distrações.");
  }
  if (action === "pause") focus.running = false;
  if (action === "reset") {
    focus.running = false;
    focus.seconds = focus.mode === "focus" ? 25 * 60 : 5 * 60;
  }
  if (action === "switch") {
    focus.mode = focus.mode === "focus" ? "break" : "focus";
    focus.seconds = focus.mode === "focus" ? 25 * 60 : 5 * 60;
  }
  renderFocus();
}

function playBeep() {
  if (!state.settings.sounds) return;
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  const ctx = new AudioContext();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = 880;
  gain.gain.value = 0.08;
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  setTimeout(() => {
    osc.stop();
    ctx.close();
  }, 220);
}

function notify(title, body, related = {}) {
  createInternalAlert(title, body, related);
  if (state.settings.notifications && "Notification" in window && Notification.permission === "granted") {
    new Notification(title, { body, badge: "./manifest.json" });
  } else {
    showToast(`${title}: ${body}`);
  }
  playBeep();
}

function createInternalAlert(title, body, related = {}) {
  state.alerts.unshift({
    id: uid(),
    title,
    body,
    kind: related.kind || "lembrete",
    targetType: related.targetType || "",
    targetId: related.targetId || "",
    dueAt: related.dueAt || new Date().toISOString(),
    done: false,
  });
  state.alerts = state.alerts.slice(0, 30);
  save({ rerender: false });
}

function checkReminders() {
  const now = new Date();
  let changed = false;
  todaysAppointments().forEach((item) => {
    if (!item.time || item.done || item.reminded === todayKey()) return;
    const diff = (new Date(`${item.date}T${item.time}`) - now) / 60000;
    if (diff <= 10 && diff >= 0) {
      item.reminded = todayKey();
      changed = true;
      notify("Compromisso próximo", `${item.title} às ${item.time}`, { kind: "compromisso", targetType: "appointment", targetId: item.id });
    }
  });
  dailyTasks().forEach((task) => {
    if (!isOverdue(task.time, isTaskDoneToday(task)) || task.overdueAlerted === todayKey()) return;
    task.overdueAlerted = todayKey();
    changed = true;
    notify("Tarefa atrasada", chargeMessages[Math.floor(Math.random() * chargeMessages.length)], { kind: "tarefa", targetType: "task", targetId: task.id });
  });
  if (focus.running && focus.mode === "focus" && now.getMinutes() % 5 === 0 && now.getSeconds() < 10) {
    showToast("Modo foco ativo: evite distrações agora.");
  }
  if (changed) save();
}

function snoozeAlert(id) {
  const alert = state.alerts.find((item) => item.id === id);
  if (!alert) return;
  alert.dueAt = new Date(Date.now() + 10 * 60000).toISOString();
  showToast("Lembrete adiado por 10 minutos.");
  save();
}

function finishAlert(id) {
  const alert = state.alerts.find((item) => item.id === id);
  if (!alert) return;
  alert.done = true;
  if (alert.targetType === "task") completeTask(alert.targetId);
  else if (alert.targetType === "appointment") {
    const appt = state.appointments.find((item) => item.id === alert.targetId);
    if (appt) appt.done = true;
    save();
  } else {
    save();
  }
}

function openAlert(id) {
  const alert = state.alerts.find((item) => item.id === id);
  if (!alert) return;
  view = alert.targetType === "task" ? "tasks" : "agenda";
  render();
  content.focus();
}

function markRelatedAlertsDone(targetType, targetId) {
  state.alerts.forEach((alert) => {
    if (alert.targetType === targetType && alert.targetId === targetId) alert.done = true;
  });
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 3200);
}

document.addEventListener("submit", (event) => {
  const form = event.target.closest("[data-form]");
  if (!form) return;
  event.preventDefault();
  const type = form.dataset.form;
  if (type === "settings") {
    const data = Object.fromEntries(new FormData(form).entries());
    state.settings = {
      wakeTime: data.wakeTime,
      sleepTime: data.sleepTime,
      sounds: data.sounds === "true",
      notifications: data.notifications === "true",
    };
    save();
    showToast("Configurações salvas.");
    return;
  }
  addItem(type, Object.fromEntries(new FormData(form).entries()));
  form.reset();
});

document.addEventListener("click", async (event) => {
  const target = event.target;
  const go = target.closest("[data-go]");
  const edit = target.closest("[data-edit]");
  const del = target.closest("[data-delete]");
  const focusButton = target.closest("[data-focus]");
  const removeDistraction = target.closest("[data-remove-distraction]");

  if (target.matches(".nav-btn")) {
    view = target.dataset.view;
    render();
    content.focus();
  }
  if (go) {
    view = go.dataset.go;
    render();
  }
  if (target.dataset.completeTask) completeTask(target.dataset.completeTask);
  if (target.dataset.completeHabit) completeHabit(target.dataset.completeHabit);
  if (target.dataset.completeAppointment) toggleAppointment(target.dataset.completeAppointment);
  if (edit) {
    const [type, id] = edit.dataset.edit.split(":");
    openEdit(type, id);
  }
  if (del) {
    const [type, id] = del.dataset.delete.split(":");
    deleteItem(type, id);
  }
  if (focusButton) setFocus(focusButton.dataset.focus);
  if (target.dataset.snoozeAlert) snoozeAlert(target.dataset.snoozeAlert);
  if (target.dataset.doneAlert) finishAlert(target.dataset.doneAlert);
  if (target.dataset.openAlert) openAlert(target.dataset.openAlert);
  if (target.id === "permissionBtn" && "Notification" in window) {
    const result = await Notification.requestPermission();
    state.settings.notifications = result === "granted";
    save();
  }
  if (target.id === "resetBtn" && confirm("Resetar todos os dados do aplicativo?")) {
    state = emptyState();
    save();
  }
  if (removeDistraction) {
    state.distractions = state.distractions.filter((item) => item !== removeDistraction.dataset.removeDistraction);
    save();
  }
});

editForm.addEventListener("submit", (event) => {
  if (event.submitter?.value !== "save") return;
  event.preventDefault();
  saveEdit();
  editDialog.close();
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstall = event;
  installBtn.hidden = false;
});

installBtn.addEventListener("click", async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  await deferredInstall.userChoice;
  deferredInstall = null;
  installBtn.hidden = true;
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("service-worker.js").catch(() => {});
}

focus.timer = setInterval(tickFocus, 1000);
setInterval(checkReminders, 30000);
render();
