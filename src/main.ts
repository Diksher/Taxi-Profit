import "./styles.css";
import { formatBYN, type DateKey, type DailyIncome, type Expense, type Mileage, type Payout } from "./core/finance";
import { addExpense, addManualIncome, addPayout, getAppSettings, getExpenseCategories, getExpenseRecords, getFinanceSummary, getIncomeRecords, getMileageRecords, getPayoutRecords, getRentRules, localDateKey, saveAppSettings, saveDailyMileage, saveRentRule, getCardBalance, saveInitialCardBalance, addCardWithdrawal, getLastImportedReportDate, resetAllData, updateExpenseRecord, deleteExpenseRecord, updateIncomeRecord, deleteIncomeRecord, updateMileageRecord, deleteMileageRecord, updatePayoutRecord, deletePayoutRecord } from "./app/data";
import { downloadBackup, restoreBackupFile } from "./database/backup";
import { downloadCsvReport } from "./database/csv";
import { mountImportScreen } from "./import/controller";

const today = localDateKey() as DateKey;
let selectedDashboardDate: DateKey = today;
let dashboardDateInitialized = false;
const sections = [
  { id: "home", label: "Главная", icon: "⌂" },
  { id: "expenses", label: "Расходы", icon: "↗" },
  { id: "stats", label: "Статистика", icon: "▥" },
  { id: "settings", label: "Настройки", icon: "⚙" },
] as const;

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("Не найден корневой элемент приложения");

function renderShell(content: string): void {
  app!.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <div class="brand-mark">TP</div>
        <div><strong>Taxi Profit</strong><span>Ваш реальный заработок</span></div>
        <span class="offline-pill"><i></i> На устройстве</span>
      </header>
      <main class="content" id="screen-content">${content}</main>
      <nav class="bottom-nav" aria-label="Основная навигация">
        ${sections.map((section, index) => `
          <button class="nav-item ${index === 0 ? "active" : ""}" data-section="${section.id}">
            <span>${section.icon}</span><small>${section.label}</small>
          </button>`).join("")}
      </nav>
    </div>
  `;

  app!.querySelectorAll<HTMLButtonElement>("[data-section]").forEach((button) => {
    button.addEventListener("click", () => {
      app!.querySelectorAll(".nav-item").forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      const section = sections.find((item) => item.id === button.dataset.section);
      if (section?.id === "home") void renderDashboard();
      else if (section?.id === "expenses") void renderExpensesScreen();
      else if (section?.id === "stats") void renderStatsScreen("week");
      else if (section?.id === "settings") renderSettingsScreen();
    });
  });
}

async function renderDashboard(): Promise<void> {
  const target = app!.querySelector<HTMLElement>("#screen-content");
  if (!target) return;
  target.innerHTML = '<p class="muted">Загружаем данные с устройства…</p>';
  try {
    if (!dashboardDateInitialized) {
      const lastReportDate = await getLastImportedReportDate();
      if (lastReportDate) selectedDashboardDate = lastReportDate as DateKey;
      dashboardDateInitialized = true;
    }
    const selectedDate = selectedDashboardDate;
    const [summary, incomes] = await Promise.all([
      getFinanceSummary({ from: selectedDate, to: selectedDate }), getIncomeRecords(),
    ]);
    const hasReport = incomes.some(item => item.date === selectedDate);
    const dateLabel = new Date(selectedDate + "T12:00:00").toLocaleDateString("ru-RU", {day:"numeric",month:"long",year:"numeric"});
    const yesterday = dateKeyOf(shiftDate(new Date(selectedDate + "T12:00:00"), -1));
    const tomorrow = dateKeyOf(shiftDate(new Date(selectedDate + "T12:00:00"), 1));
    const priorDay = dateKeyOf(shiftDate(new Date(today + "T12:00:00"), -1));
    target.innerHTML = `
      <p class="eyebrow">ФИНАНСЫ ЗА ВЫБРАННУЮ ДАТУ</p><h1>Чистая прибыль</h1>
      <section class="date-picker-card">
        <div class="date-shortcuts">
          <button type="button" data-date="${yesterday}" aria-label="Предыдущий день">‹</button>
          <button type="button" data-date="${today}" class="${selectedDate===today?"selected":""}">Сегодня</button>
          <button type="button" data-date="${priorDay}" class="${selectedDate===priorDay?"selected":""}">Вчера</button>
          <button type="button" data-date="${tomorrow}" aria-label="Следующий день">›</button>
        </div>
        <label class="date-input-label">Выбрать дату<input id="dashboard-date" type="date" value="${selectedDate}" max="${today}"></label>
        <strong class="selected-date-label">${dateLabel}</strong>
      </section>
      <section class="profit-card"><span class="muted">Прибыль за ${dateLabel}</span><strong class="profit-value">${formatBYN(summary.profitMinor)}</strong><span class="muted">После аренды и всех расходов за выбранный день</span></section>
      ${hasReport ? "" : '<p class="notice no-report">За эту дату отчёт ещё не добавлен. Если ты не работал, это нормально — выбери другой день.</p>'}
      ${hasReport && summary.kilometers <= 0 ? '<p class="notice">За этот рабочий день ещё не внесён обязательный пробег. Добавь его, чтобы рассчитать прибыль за 1 км.</p>' : ""}
      <div class="section-heading"><h2>Быстрые действия</h2></div>
      <div class="action-grid">
        <button data-action="import"><b>＋</b><span>Скриншот</span></button><button data-action="expense"><b>−</b><span>Расход</span></button>
        <button data-action="income"><b>↗</b><span>Доход / выплата</span></button><button data-action="mileage"><b>⌁</b><span>Пробег</span></button>
      </div>
      <div class="section-heading"><h2>Показатели за день</h2><span class="muted">BYN</span></div>
      <div class="metrics-grid">
        <article><span>Начисленный доход</span><strong>${formatBYN(summary.incomeMinor)}</strong></article>
        <article><span>Расходы с арендой</span><strong>${formatBYN(summary.expensesMinor)}</strong></article>
        <article><span>Пробег · обязательно</span><strong>${summary.kilometers.toLocaleString("ru-RU")} км</strong></article>
        <article><span>Прибыль на 1 км</span><strong>${summary.profitPerKm===null?"—":formatBYN(Math.round(summary.profitPerKm*100))}</strong></article>
      </div>
      <p class="notice">Баланс карты в настройках остаётся общим текущим балансом и не меняется при выборе даты.</p>`;
    target.querySelectorAll<HTMLButtonElement>("[data-date]").forEach(button=>button.addEventListener("click",()=>{
      selectedDashboardDate=button.dataset.date as DateKey; void renderDashboard();
    }));
    target.querySelector<HTMLInputElement>("#dashboard-date")?.addEventListener("change",event=>{
      const value=(event.currentTarget as HTMLInputElement).value;
      if(value){selectedDashboardDate=value as DateKey;void renderDashboard();}
    });
    target.querySelectorAll<HTMLButtonElement>("[data-action]").forEach(button=>button.addEventListener("click",()=>{void openQuickEntry(button.dataset.action??"");}));
  } catch(error) {
    target.innerHTML=`<section class="empty-state"><strong>Не удалось открыть локальные данные</strong><p>${error instanceof Error?error.message:"Неизвестная ошибка"}</p></section>`;
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[char] ?? char);
}

async function renderExpensesScreen(): Promise<void> {
  const target = app!.querySelector<HTMLElement>("#screen-content");
  if (!target) return;
  target.innerHTML = '<p class="muted">Загружаем записи…</p>';
  const [expenses, incomes, mileage, payouts, categories] = await Promise.all([
    getExpenseRecords(), getIncomeRecords(), getMileageRecords(), getPayoutRecords(), getExpenseCategories(),
  ]);
  const names = new Map(categories.map((item) => [item.id, item.name]));
  const rows = [...expenses].sort((a,b) => b.date.localeCompare(a.date));
  target.innerHTML = `
    <p class="eyebrow">УЧЁТ ДЕНЕГ</p><h1>Расходы и записи</h1>
    <div class="action-grid">
      <button data-action="expense"><b>−</b><span>Добавить расход</span></button>
      <button data-action="income"><b>↗</b><span>Доход / выплата</span></button>
      <button data-action="mileage"><b>⌁</b><span>Пробег</span></button>
    </div>
    <div class="section-heading"><h2>Расходы</h2><span class="muted">${rows.length} записей</span></div>
    <div class="record-list">${rows.length ? rows.map(item => `
      <article class="record-row record-row-edit"><div><strong>${escapeHtml(names.get(item.category) ?? item.category)}</strong><small>${escapeHtml(item.date)}${item.comment ? " · " + escapeHtml(item.comment) : ""}</small></div><b>−${formatBYN(item.amountMinor)}</b><div class="record-actions"><button data-edit="expense" data-id="${item.id}">Изменить</button><button data-delete="expense" data-id="${item.id}">Удалить</button></div></article>`).join("") : '<p class="empty-line">Расходов пока нет.</p>'}</div>
    <div class="section-heading"><h2>Доходы</h2><span class="muted">${incomes.length} записей</span></div>
    <div class="record-list">${incomes.length ? incomes.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(item => `
      <article class="record-row record-row-edit"><div><strong>${item.source === "yandex_pro" ? "Яндекс Про" : "Ручной доход"}</strong><small>${escapeHtml(item.date)}${item.comment ? " · " + escapeHtml(item.comment) : ""}</small></div><b>+${formatBYN(item.accruedIncomeMinor)}</b><div class="record-actions"><button data-edit="income" data-id="${item.id}">Изменить</button><button data-delete="income" data-id="${item.id}">Удалить</button></div></article>`).join("") : '<p class="empty-line">Доходов пока нет.</p>'}</div>
    <div class="section-heading"><h2>Выплаты</h2><span class="muted">${payouts.length} записей</span></div>
    <div class="record-list">${payouts.length ? payouts.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(item => `
      <article class="record-row record-row-edit"><div><strong>Выплата · ${item.method === "card" ? "карта" : item.method === "cash" ? "наличные" : "другое"}</strong><small>${escapeHtml(item.date)}${item.comment ? " · " + escapeHtml(item.comment) : ""}</small></div><b>−${formatBYN(item.amountMinor)}</b><div class="record-actions"><button data-edit="payout" data-id="${item.id}">Изменить</button><button data-delete="payout" data-id="${item.id}">Удалить</button></div></article>`).join("") : '<p class="empty-line">Выплат пока нет.</p>'}</div>
    <div class="section-heading"><h2>Пробег</h2><span class="muted">${mileage.length} дней</span></div>
    <div class="record-list">${mileage.length ? mileage.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(item => `
      <article class="record-row record-row-edit"><div><strong>${escapeHtml(item.date)}</strong><small>Пробег за день</small></div><b>${item.kilometers.toLocaleString("ru-RU")} км</b><div class="record-actions"><button data-edit="mileage" data-id="${item.date}">Изменить</button><button data-delete="mileage" data-id="${item.date}">Удалить</button></div></article>`).join("") : '<p class="empty-line">Пробег пока не внесён.</p>'}</div>
  `;
  target.querySelectorAll<HTMLButtonElement>("[data-action]").forEach(button => button.addEventListener("click",()=>void openQuickEntry(button.dataset.action ?? "")));
  target.querySelectorAll<HTMLButtonElement>("[data-edit]").forEach(button => button.addEventListener("click",()=>void openEditEntry(button.dataset.edit as "expense"|"income"|"mileage"|"payout",button.dataset.id ?? "")));
  target.querySelectorAll<HTMLButtonElement>("[data-delete]").forEach(button => button.addEventListener("click",()=>void deleteSavedEntry(button.dataset.delete as "expense"|"income"|"mileage"|"payout",button.dataset.id ?? "")));
}

async function deleteSavedEntry(type: "expense"|"income"|"mileage"|"payout", id: string): Promise<void> {
  const labels = { expense:"расход", income:"доход вместе с импортом отчёта", mileage:"пробег", payout:"выплату" };
  if (!window.confirm(`Удалить эту запись (${labels[type]})? Это действие нельзя отменить.`)) return;
  try {
    if (type === "expense") await deleteExpenseRecord(id);
    else if (type === "income") await deleteIncomeRecord(id);
    else if (type === "mileage") await deleteMileageRecord(id);
    else await deletePayoutRecord(id);
    await renderExpensesScreen();
  } catch (error) {
    window.alert(error instanceof Error ? error.message : "Не удалось удалить запись");
  }
}

function editAmount(value: number): string {
  return (value / 100).toFixed(2).replace(".", ",");
}

async function openEditEntry(type: "expense"|"income"|"mileage"|"payout", id: string): Promise<void> {
  const [expenses, incomes, mileage, payouts, categories] = await Promise.all([
    getExpenseRecords(), getIncomeRecords(), getMileageRecords(), getPayoutRecords(), getExpenseCategories(),
  ]);
  const expense = expenses.find(item => item.id === id);
  const income = incomes.find(item => item.id === id);
  const mileageItem = mileage.find(item => item.date === id);
  const payout = payouts.find(item => item.id === id);
  if ((type === "expense" && !expense) || (type === "income" && !income) || (type === "mileage" && !mileageItem) || (type === "payout" && !payout)) {
    window.alert("Запись уже не найдена. Обнови список.");
    return;
  }
  const dialog = document.createElement("dialog");
  dialog.className = "entry-dialog";
  const categoryOptions = categories.map(item => `<option value="${escapeHtml(item.id)}" ${expense?.category===item.id?"selected":""}>${escapeHtml(item.name)}</option>`).join("");
  let fields = "";
  let heading = "";
  if (type === "expense" && expense) {
    heading = "Изменить расход";
    fields = `<label>Дата<input name="date" type="date" value="${expense.date}" required></label><label>Сумма, BYN<input name="amount" inputmode="decimal" value="${editAmount(expense.amountMinor)}" required></label><label>Категория<select name="category">${categoryOptions}</select></label><label>Комментарий<input name="comment" maxlength="160" value="${escapeHtml(expense.comment ?? "")}"></label>`;
  } else if (type === "income" && income) {
    heading = income.source === "yandex_pro" ? "Исправить отчёт Яндекс Про" : "Изменить ручной доход";
    fields = income.source === "yandex_pro"
      ? `<label>Дата отчёта<input name="date" type="date" value="${income.date}" required></label><label>Доход после удержаний, BYN<input name="income" inputmode="decimal" value="${editAmount(income.accruedIncomeMinor)}" required></label><label>Наличными, BYN<input name="cash" inputmode="decimal" value="${editAmount(income.cashMinor)}" required></label><label>Картой, BYN<input name="card" inputmode="decimal" value="${editAmount(income.cardMinor)}" required></label><label>Комиссия сервиса, BYN<input name="service" inputmode="decimal" value="${editAmount(income.serviceCommissionMinor)}" required></label><label>Комиссия парка, BYN<input name="park" inputmode="decimal" value="${editAmount(income.parkCommissionMinor)}" required></label><label>Комментарий<input name="comment" maxlength="160" value="${escapeHtml(income.comment ?? "")}"></label><p class="dialog-hint">При изменении даты приложение обновит дату связанного импорта. Суммы карты и комиссии также обновят расчёт баланса карты.</p>`
      : `<label>Дата<input name="date" type="date" value="${income.date}" required></label><label>Доход, BYN<input name="income" inputmode="decimal" value="${editAmount(income.accruedIncomeMinor)}" required></label><label>Комментарий<input name="comment" maxlength="160" value="${escapeHtml(income.comment ?? "")}"></label>`;
  } else if (type === "mileage" && mileageItem) {
    heading = "Изменить пробег";
    fields = `<label>Дата<input name="date" type="date" value="${mileageItem.date}" required></label><label>Пробег за день, км<input name="kilometers" inputmode="decimal" value="${String(mileageItem.kilometers).replace(".",",")}" required></label>`;
  } else if (type === "payout" && payout) {
    heading = "Изменить выплату";
    fields = `<label>Дата<input name="date" type="date" value="${payout.date}" required></label><label>Сумма, BYN<input name="amount" inputmode="decimal" value="${editAmount(payout.amountMinor)}" required></label><label>Способ<select name="method"><option value="card" ${payout.method==="card"?"selected":""}>На карту</option><option value="cash" ${payout.method==="cash"?"selected":""}>Наличными</option><option value="other" ${payout.method==="other"?"selected":""}>Другое</option></select></label><label>Комментарий<input name="comment" maxlength="160" value="${escapeHtml(payout.comment ?? "")}"></label>`;
  }
  dialog.innerHTML = `<form class="entry-form"><div class="dialog-heading"><h2>${heading}</h2><button type="button" class="dialog-close" aria-label="Закрыть">×</button></div>${fields}<p class="dialog-error" role="alert"></p><div class="dialog-actions"><button type="button" class="secondary-button cancel-entry">Отмена</button><button type="submit" class="primary-button">Сохранить изменения</button></div></form>`;
  document.body.append(dialog);
  dialog.showModal();
  const close = () => { dialog.close(); dialog.remove(); };
  dialog.querySelector(".dialog-close")?.addEventListener("click", close);
  dialog.querySelector(".cancel-entry")?.addEventListener("click", close);
  dialog.querySelector("form")?.addEventListener("submit", event => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    const error = dialog.querySelector<HTMLElement>(".dialog-error");
    try {
      const date = String(data.get("date") ?? "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Укажи корректную дату.");
      if (type === "expense" && expense) {
        const amountMinor = moneyToMinor(String(data.get("amount") ?? ""));
        void updateExpenseRecord({ ...expense, date: date as DateKey, amountMinor, category: String(data.get("category") ?? "other"), comment: String(data.get("comment") ?? "").trim() }).then(async()=>{close();await renderExpensesScreen();}).catch(e=>{if(error)error.textContent=e instanceof Error?e.message:"Не удалось сохранить расход";});
      } else if (type === "income" && income) {
        const updated: DailyIncome = income.source === "yandex_pro" ? {
          ...income, date: date as DateKey,
          accruedIncomeMinor: moneyToMinor(String(data.get("income") ?? "")),
          cashMinor: moneyToMinor(String(data.get("cash") ?? "")),
          cardMinor: moneyToMinor(String(data.get("card") ?? "")),
          serviceCommissionMinor: moneyToMinor(String(data.get("service") ?? "")),
          parkCommissionMinor: moneyToMinor(String(data.get("park") ?? "")),
          passengerPaymentsMinor: moneyToMinor(String(data.get("cash") ?? "")) + moneyToMinor(String(data.get("card") ?? "")),
          comment: String(data.get("comment") ?? "").trim(),
        } : { ...income, date: date as DateKey, accruedIncomeMinor: moneyToMinor(String(data.get("income") ?? "")), passengerPaymentsMinor: moneyToMinor(String(data.get("income") ?? "")), comment: String(data.get("comment") ?? "").trim() };
        void updateIncomeRecord(updated, income.date).then(async()=>{close();if(selectedDashboardDate===income.date)selectedDashboardDate=updated.date;await renderExpensesScreen();}).catch(e=>{if(error)error.textContent=e instanceof Error?e.message:"Не удалось сохранить доход";});
      } else if (type === "mileage" && mileageItem) {
        const kilometers = Number(String(data.get("kilometers") ?? "").replace(",", "."));
        if (!Number.isFinite(kilometers) || kilometers <= 0) throw new Error("Пробег должен быть больше нуля.");
        void updateMileageRecord({ date: date as DateKey, kilometers }, mileageItem.date).then(async()=>{close();await renderExpensesScreen();}).catch(e=>{if(error)error.textContent=e instanceof Error?e.message:"Не удалось сохранить пробег";});
      } else if (type === "payout" && payout) {
        const updated: Payout = { ...payout, date: date as DateKey, amountMinor: moneyToMinor(String(data.get("amount") ?? "")), method: String(data.get("method") ?? "card") as Payout["method"], comment: String(data.get("comment") ?? "").trim() };
        void updatePayoutRecord(updated).then(async()=>{close();await renderExpensesScreen();}).catch(e=>{if(error)error.textContent=e instanceof Error?e.message:"Не удалось сохранить выплату";});
      }
    } catch (e) {
      if (error) error.textContent = e instanceof Error ? e.message : "Проверь введённые значения";
    }
  });
}


function shiftDate(date: Date, days: number): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  result.setDate(result.getDate() + days);
  return result;
}

function dateKeyOf(date: Date): DateKey {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}` as DateKey;
}

async function renderStatsScreen(range: "today" | "week" | "month" = "week"): Promise<void> {
  const target = app!.querySelector<HTMLElement>("#screen-content");
  if (!target) return;
  const now = new Date();
  const end = dateKeyOf(now);
  const start = range === "today" ? end : range === "month"
    ? dateKeyOf(new Date(now.getFullYear(), now.getMonth(), 1))
    : dateKeyOf(shiftDate(now, -((now.getDay()+6)%7)));
  const summary = await getFinanceSummary({from:start,to:end});
  target.innerHTML = `
    <p class="eyebrow">АНАЛИЗ РАБОТЫ</p><h1>Статистика</h1>
    <div class="period-tabs">
      <button data-period="today" class="${range==="today"?"selected":""}">Сегодня</button>
      <button data-period="week" class="${range==="week"?"selected":""}">Неделя</button>
      <button data-period="month" class="${range==="month"?"selected":""}">Месяц</button>
    </div>
    <p class="muted period-caption">${start} — ${end}</p>
    <section class="profit-card"><span class="muted">Чистая прибыль</span><strong class="profit-value">${formatBYN(summary.profitMinor)}</strong><span class="muted">Доход минус расходы и аренда</span></section>
    <div class="metrics-grid stats-grid">
      <article><span>Доход</span><strong>${formatBYN(summary.incomeMinor)}</strong></article>
      <article><span>Расходы</span><strong>${formatBYN(summary.expensesMinor)}</strong></article>
      <article><span>Пробег</span><strong>${summary.kilometers.toLocaleString("ru-RU")} км</strong></article>
      <article><span>Доход / км</span><strong>${summary.incomePerKm===null?"—":formatBYN(Math.round(summary.incomePerKm*100))}</strong></article>
      <article><span>Прибыль / км</span><strong>${summary.profitPerKm===null?"—":formatBYN(Math.round(summary.profitPerKm*100))}</strong></article>
      <article><span>Аренда</span><strong>${formatBYN(summary.rentMinor)}</strong></article>
      <article><span>Среднее за день</span><strong>${formatBYN(summary.averageProfitPerCalendarDayMinor)}</strong></article>
      <article><span>Среднее за смену</span><strong>${summary.averageProfitPerWorkingDayMinor===null?"—":formatBYN(summary.averageProfitPerWorkingDayMinor)}</strong></article>
    </div>
    <p class="notice">Среднее за календарный день учитывает выходные. Среднее за смену считается по дням с доходом.</p>
    <button class="primary-button export-csv" data-export="csv">Скачать отчёт CSV</button>
  `;
  target.querySelectorAll<HTMLButtonElement>("[data-period]").forEach(button=>button.addEventListener("click",()=>void renderStatsScreen(button.dataset.period as "today"|"week"|"month")));
  target.querySelector('[data-export="csv"]')?.addEventListener("click",()=>void downloadCsvReport(start,end));
}

async function renderSettingsScreen(): Promise<void> {
  const target = app!.querySelector<HTMLElement>("#screen-content");
  if (!target) return;
  const [settings, rentRules, cardBalance] = await Promise.all([getAppSettings(), getRentRules(), getCardBalance()]);
  const mode = settings?.parkCommissionMode ?? "included_in_report";
  const sortedRules = rentRules.slice().sort((a,b)=>b.effectiveFrom.localeCompare(a.effectiveFrom));
  target.innerHTML = `
    <p class="eyebrow">ПРИЛОЖЕНИЕ</p><h1>Настройки</h1>
    <section class="settings-card"><h2>Аренда автомобиля</h2>
      <p>Новое правило применяется только с указанной даты. Прошлые периоды не пересчитываются по новому тарифу.</p>
      <form id="rent-settings-form" class="settings-form">
        <label>Режим аренды<select name="mode">
          <option value="weekly">За неделю</option><option value="daily">За день</option><option value="monthly">За месяц</option><option value="percentage">Процент от заработка</option><option value="none">Без аренды</option>
        </select></label>
        <label>Сумма, BYN<input name="amount" inputmode="decimal" placeholder="Например, 390,00"></label>
        <label>Процент от заработка<input name="percent" inputmode="decimal" placeholder="Например, 10"></label>
        <label>Действует с даты<input name="effectiveFrom" type="date" value="${localDateKey()}" required></label>
        <button class="primary-button" type="submit">Сохранить новое правило аренды</button>
      </form>
      <div class="record-list rent-history">${sortedRules.length ? sortedRules.map(rule=>`
        <article class="record-row"><div><strong>${({daily:"За день",weekly:"За неделю",monthly:"За месяц",percentage:"Процент от заработка",none:"Без аренды"} as Record<string,string>)[rule.mode]}</strong><small>С ${rule.effectiveFrom}</small></div><b>${rule.mode==="percentage"?(rule.percentBps/100).toLocaleString("ru-RU")+"%":rule.mode==="none"?"0,00 BYN":formatBYN(rule.amountMinor)}</b></article>`).join("") : '<p class="empty-line">Правила аренды ещё не заданы.</p>'}</div>
    </section>
    <section class="settings-card"><h2>Комиссия таксопарка</h2>
      <p>Выбери, как учитывать комиссию. Если она уже удержана в отчёте Яндекс Про, оставь первый режим — повторного списания не будет.</p>
      <form id="commission-settings-form" class="settings-form">
        <label>Способ учёта<select name="mode">
          <option value="included_in_report" ${mode==="included_in_report"?"selected":""}>Уже учтена в отчёте</option>
          <option value="fixed" ${mode==="fixed"?"selected":""}>Фиксированная сумма за день</option>
          <option value="percent" ${mode==="percent"?"selected":""}>Процент от оплат пассажиров</option>
          <option value="percent_plus_fixed" ${mode==="percent_plus_fixed"?"selected":""}>Процент + фиксированная сумма</option>
        </select></label>
        <label>Фиксированная сумма за день, BYN<input name="fixed" inputmode="decimal" value="${((settings?.parkCommissionFixedMinor??0)/100).toFixed(2).replace(".",",")}"></label>
        <label>Процент от оплат пассажиров<input name="percent" inputmode="decimal" value="${((settings?.parkCommissionPercentBps??0)/100).toString().replace(".",",")}"></label>
        <button class="primary-button" type="submit">Сохранить комиссию</button>
      </form>
    </section>
    <section class="settings-card"><h2>Баланс карты</h2>
      <p>Укажи фактическую сумму на карте и дату, с которой начинаем учёт. Затем баланс меняется автоматически: поступления картой минус комиссия сервиса и комиссия парка.</p>
      <div class="profit-card"><span class="muted">Текущий расчётный баланс</span><strong class="profit-value">${formatBYN(cardBalance.balanceMinor)}</strong><span class="muted">Начальный остаток: ${formatBYN(cardBalance.initialBalanceMinor)} · с ${cardBalance.startDate}</span></div>
      <form id="card-balance-form" class="settings-form">
        <label>Сумма на карте на начало учёта, BYN<input name="initialBalance" inputmode="decimal" value="${(cardBalance.initialBalanceMinor/100).toFixed(2).replace(".",",")}" required></label>
        <label>Дата начала учёта<input name="startDate" type="date" value="${cardBalance.startDate}" required></label>
        <button class="primary-button" type="submit">Сохранить начальный баланс</button>
      </form>
      <h3>Списать с карты вручную</h3>
      <form id="card-withdrawal-form" class="settings-form">
        <label>Дата списания<input name="date" type="date" value="${localDateKey()}" required></label>
        <label>Сумма, BYN<input name="amount" inputmode="decimal" placeholder="Например, 390,00" required></label>
        <label>Назначение<input name="comment" maxlength="160" placeholder="Например, аренда автомобиля" required></label>
        <button class="primary-button" type="submit">Списать с баланса</button>
      </form>
      <div class="record-list">${cardBalance.withdrawals.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(item=>'<article class="record-row"><div><strong>'+item.comment+'</strong><small>'+item.date+'</small></div><b>−'+formatBYN(item.amountMinor)+'</b></article>').join("") || '<p class="empty-line">Ручных списаний пока нет.</p>'}</div>
    </section>
    <section class="settings-card"><h2>Резервная копия</h2><p>Сохраняйте копию всех доходов, расходов, пробега, выплат, категорий и правил аренды в файл JSON.</p><button class="primary-button" data-backup="export">Скачать резервную копию</button><label class="file-button">Восстановить из JSON<input type="file" accept="application/json,.json" data-backup="restore" hidden></label><p class="dialog-hint">Восстановление заменит текущие данные. Перед ним рекомендуется скачать свежую копию.</p></section>
    <section class="settings-card"><h2>Очистка данных</h2><p>Удалить все внесённые доходы, расходы, пробег, отчёты, выплаты, списания с карты, начальный баланс и правила аренды. Это действие нельзя отменить.</p><button class="secondary-button" type="button" data-clear-data>Очистить все данные</button></section>
    <section class="settings-card"><h2>Регион и валюта</h2><p>Беларусь · BYN</p><p class="dialog-hint">Данные хранятся локально на этом устройстве.</p></section>
  `;
  target.querySelector<HTMLButtonElement>("[data-clear-data]")?.addEventListener("click",()=>{
    if(!window.confirm("Удалить ВСЕ внесённые данные Taxi Profit? Это очистит доходы, расходы, пробег, скриншоты, баланс карты и настройки учёта.")) return;
    if(!window.confirm("Последнее подтверждение: данные будут удалены без возможности восстановления. Продолжить?")) return;
    void resetAllData().then(()=>{
      selectedDashboardDate=localDateKey() as DateKey;
      dashboardDateInitialized=true;
      window.alert("Все внесённые данные очищены.");
      void renderSettingsScreen();
    }).catch(error=>window.alert(error instanceof Error?error.message:"Не удалось очистить данные"));
  });
  target.querySelector<HTMLFormElement>("#card-balance-form")?.addEventListener("submit",event=>{
    event.preventDefault();
    const data=new FormData(event.currentTarget as HTMLFormElement);
    try {
      const amount=moneyToMinor(String(data.get("initialBalance")??""));
      const startDate=String(data.get("startDate")??"");
      void saveInitialCardBalance(amount,startDate).then(()=>{window.alert("Начальный баланс карты сохранён.");void renderSettingsScreen();}).catch(error=>window.alert(error instanceof Error?error.message:"Не удалось сохранить баланс"));
    } catch(error) { window.alert(error instanceof Error?error.message:"Проверьте сумму"); }
  });
  target.querySelector<HTMLFormElement>("#card-withdrawal-form")?.addEventListener("submit",event=>{
    event.preventDefault();
    const data=new FormData(event.currentTarget as HTMLFormElement);
    try {
      const amountMinor=moneyToMinor(String(data.get("amount")??""));
      const date=String(data.get("date")??"");
      const comment=String(data.get("comment")??"").trim();
      if(!comment) throw new Error("Укажите назначение списания");
      void addCardWithdrawal({date,amountMinor,comment}).then(()=>{window.alert("Списание с карты сохранено.");void renderSettingsScreen();}).catch(error=>window.alert(error instanceof Error?error.message:"Не удалось сохранить списание"));
    } catch(error) { window.alert(error instanceof Error?error.message:"Проверьте сумму"); }
  });
  target.querySelector('[data-backup="export"]')?.addEventListener("click",()=>void downloadBackup());
  target.querySelector<HTMLInputElement>('[data-backup="restore"]')?.addEventListener("change",event=>{
    const file=(event.currentTarget as HTMLInputElement).files?.[0];
    if(!file) return;
    void restoreBackupFile(file).then(()=>{window.alert("Резервная копия восстановлена.");void renderSettingsScreen();}).catch(error=>window.alert(error instanceof Error?error.message:"Не удалось восстановить копию"));
  });
  target.querySelector<HTMLFormElement>("#rent-settings-form")?.addEventListener("submit",event=>{
    event.preventDefault();
    const form=event.currentTarget as HTMLFormElement;
    const data=new FormData(form);
    try {
      const rentMode=String(data.get("mode")) as "daily"|"weekly"|"monthly"|"percentage"|"none";
      const amount=String(data.get("amount")??"0").trim();
      const percent=String(data.get("percent")??"0").trim().replace(",",".");
      const amountMinor=amount ? moneyToMinor(amount) : 0;
      const percentBps=percent ? Math.round(Number(percent)*100) : 0;
      if(!Number.isFinite(percentBps)||percentBps<0||percentBps>10000) throw new Error("Процент аренды должен быть от 0 до 100");
      void saveRentRule({id:crypto.randomUUID(),effectiveFrom:String(data.get("effectiveFrom")) as DateKey,mode:rentMode,amountMinor,percentBps})
        .then(()=>{window.alert("Новое правило аренды сохранено.");void renderSettingsScreen();})
        .catch(error=>window.alert(error instanceof Error?error.message:"Не удалось сохранить аренду"));
    } catch(error) { window.alert(error instanceof Error?error.message:"Проверьте значения аренды"); }
  });
  target.querySelector<HTMLFormElement>("#commission-settings-form")?.addEventListener("submit",event=>{
    event.preventDefault();
    const data=new FormData(event.currentTarget as HTMLFormElement);
    try {
      const fixed=moneyToMinor(String(data.get("fixed")??"0"));
      const percent=Number(String(data.get("percent")??"0").replace(",","."));
      const percentBps=Math.round(percent*100);
      if(!Number.isFinite(percentBps)||percentBps<0||percentBps>10000) throw new Error("Процент комиссии должен быть от 0 до 100");
      void saveAppSettings({
        key:"main",currency:"BYN",region:"BY",
        parkCommissionMode:String(data.get("mode")) as "included_in_report"|"fixed"|"percent"|"percent_plus_fixed",
        parkCommissionFixedMinor:fixed,parkCommissionPercentBps:percentBps,
      }).then(()=>window.alert("Настройки комиссии сохранены.")).catch(error=>window.alert(error instanceof Error?error.message:"Не удалось сохранить настройки"));
    } catch(error) { window.alert(error instanceof Error?error.message:"Проверьте настройки комиссии"); }
  });
}
function renderImportScreen(): void {
  const target = app!.querySelector<HTMLElement>("#screen-content");
  if (target) void mountImportScreen(target);
}

function moneyToMinor(value: string): number {
  const normalized = value.trim().replace(/[\s\u00a0]/g, "").replace(",", ".");
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
    throw new Error("Введите сумму в формате 12,34");
  }
  const amount = Number(normalized);
  if (!Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(Math.round(amount * 100))) {
    throw new Error("Введите корректную сумму");
  }
  return Math.round(amount * 100);
}

async function openQuickEntry(action: string): Promise<void> {
  const target = app!.querySelector<HTMLElement>("#screen-content");
  if (!target) return;
  if (action === "import") {
    renderImportScreen();
    app!.querySelectorAll(".nav-item").forEach(item => item.classList.remove("active"));
    app!.querySelector<HTMLButtonElement>('[data-section="import"]')?.classList.add("active");
    return;
  }

  const date = localDateKey();
  const categories = action === "expense" ? await getExpenseCategories() : [];
  const dialog = document.createElement("dialog");
  dialog.className = "entry-dialog";
  const title = action === "expense" ? "Добавить расход" : action === "mileage" ? "Добавить пробег" : "Доход или выплата";
  let fields = "";

  if (action === "expense") {
    fields = `
      <label>Дата<input name="date" type="date" value="${selectedDashboardDate}" max="${date}" required></label>
      <label>Сумма, BYN<input name="amount" inputmode="decimal" placeholder="Например, 25,50" required></label>
      <label>Категория<select name="category">${categories.map((item) => `<option value="${item.id}">${item.name}</option>`).join("")}</select></label>
      <label>Комментарий<input name="comment" maxlength="160" placeholder="Необязательно"></label>`;
  } else if (action === "mileage") {
    fields = `
      <label>Дата<input name="date" type="date" value="${selectedDashboardDate}" max="${date}" required></label>
      <label>Пробег за день, км · обязательное поле<input name="kilometers" inputmode="decimal" placeholder="Например, 185,5" required aria-required="true"></label><p class="dialog-hint">Для каждого рабочего дня необходимо указать фактический пробег. Без него прибыль за 1 км не рассчитывается.</p>`;
  } else {
    fields = `
      <label>Операция<select name="kind"><option value="income">Ручной доход</option><option value="payout">Выплата</option></select></label>
      <label>Дата<input name="date" type="date" value="${date}" required></label>
      <label>Сумма, BYN<input name="amount" inputmode="decimal" placeholder="Например, 50,00" required></label>
      <label>Способ выплаты<select name="method"><option value="card">На карту</option><option value="cash">Наличными</option><option value="other">Другое</option></select></label>
      <p class="dialog-hint">Выплата фиксируется отдельно и не увеличивает заработок повторно.</p>`;
  }

  dialog.innerHTML = `
    <form class="entry-form">
      <div class="dialog-heading"><h2>${title}</h2><button type="button" class="dialog-close" aria-label="Закрыть">×</button></div>
      ${fields}
      <p class="dialog-error" role="alert"></p>
      <div class="dialog-actions"><button type="button" class="secondary-button cancel-entry">Отмена</button><button type="submit" class="primary-button">Сохранить</button></div>
    </form>`;
  document.body.append(dialog);
  dialog.showModal();
  const close = () => { dialog.close(); dialog.remove(); };
  dialog.querySelector(".dialog-close")?.addEventListener("click", close);
  dialog.querySelector(".cancel-entry")?.addEventListener("click", close);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) close();
  });
  dialog.querySelector("form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    void (async () => {
      const form = event.currentTarget as HTMLFormElement;
      const data = new FormData(form);
      const error = dialog.querySelector<HTMLElement>(".dialog-error");
      try {
        const entryDate = String(data.get("date") ?? "");
        if (action === "expense") {
          await addExpense({
            date: entryDate as DateKey,
            amountMinor: moneyToMinor(String(data.get("amount") ?? "")),
            category: String(data.get("category") ?? "other"),
            comment: String(data.get("comment") ?? ""),
          });
        } else if (action === "mileage") {
          const km = Number(String(data.get("kilometers") ?? "").replace(",", "."));
          if (!Number.isFinite(km) || km <= 0) throw new Error("Пробег за рабочий день должен быть больше нуля");
          await saveDailyMileage(entryDate, km);
        } else {
          const amountMinor = moneyToMinor(String(data.get("amount") ?? ""));
          if (data.get("kind") === "payout") {
            await addPayout({
              date: entryDate as DateKey,
              amountMinor,
              method: String(data.get("method") ?? "card") as "card" | "cash" | "other",
            });
          } else {
            await addManualIncome({
              date: entryDate as DateKey,
              accruedIncomeMinor: amountMinor,
              cashMinor: 0,
              cardMinor: 0,
              serviceCommissionMinor: 0,
              parkCommissionMinor: 0,
              passengerPaymentsMinor: amountMinor,
            });
          }
        }
        close();
        await renderDashboard();
      } catch (cause) {
        if (error) error.textContent = cause instanceof Error ? cause.message : "Не удалось сохранить запись";
      }
    })();
  });
}

window.addEventListener("taxi-profit:report-saved", event => {
  const detail=(event as CustomEvent<{date:string}>).detail;
  if(detail?.date) selectedDashboardDate=detail.date as DateKey;
  app!.querySelector<HTMLButtonElement>('[data-section="home"]')?.click();
});

renderShell('<p class="muted">Запуск Taxi Profit…</p>');
void renderDashboard();

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}service-worker.js`);
  });
}
