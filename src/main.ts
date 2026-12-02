import "./styles.css";
import { formatBYN, type DateKey } from "./core/finance";
import { addExpense, addManualIncome, addPayout, getExpenseCategories, getExpenseRecords, getFinanceSummary, getIncomeRecords, getMileageRecords, localDateKey, saveDailyMileage } from "./app/data";
import { downloadBackup, restoreBackupFile } from "./database/backup";
import { downloadCsvReport } from "./database/csv";

const today = localDateKey() as DateKey;
const sections = [
  { id: "home", label: "Главная", icon: "⌂" },
  { id: "import", label: "Импорт", icon: "▧" },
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
      else if (section?.id === "import") renderImportScreen();
    });
  });
}

async function renderDashboard(): Promise<void> {
  const target = app!.querySelector<HTMLElement>("#screen-content");
  if (!target) return;
  target.innerHTML = '<p class="muted">Загружаем данные с устройства…</p>';

  try {
    const summary = await getFinanceSummary({ from: today, to: today });
    target.innerHTML = `
      <p class="eyebrow">ФИНАНСЫ ЗА СЕГОДНЯ</p>
      <h1>Чистая прибыль</h1>
      <section class="profit-card">
        <span class="muted">Сегодня</span>
        <strong class="profit-value">${formatBYN(summary.profitMinor)}</strong>
        <span class="muted">После аренды и всех расходов</span>
      </section>
      <div class="section-heading"><h2>Быстрые действия</h2></div>
      <div class="action-grid">
        <button data-action="import"><b>＋</b><span>Скриншот</span></button>
        <button data-action="expense"><b>−</b><span>Расход</span></button>
        <button data-action="income"><b>↗</b><span>Доход / выплата</span></button>
        <button data-action="mileage"><b>⌁</b><span>Пробег</span></button>
      </div>
      <div class="section-heading"><h2>Показатели</h2><span class="muted">BYN</span></div>
      <div class="metrics-grid">
        <article><span>Начисленный доход</span><strong>${formatBYN(summary.incomeMinor)}</strong></article>
        <article><span>Расходы с арендой</span><strong>${formatBYN(summary.expensesMinor)}</strong></article>
        <article><span>Пробег</span><strong>${summary.kilometers.toLocaleString("ru-RU")} км</strong></article>
        <article><span>Прибыль на 1 км</span><strong>${summary.profitPerKm === null ? "—" : formatBYN(Math.round(summary.profitPerKm * 100))}</strong></article>
      </div>
      <p class="notice">Данные хранятся на этом устройстве. Пока записей нет — показатели равны нулю.</p>
    `;
    target.querySelectorAll<HTMLButtonElement>("[data-action]").forEach((button) => {
      button.addEventListener("click", () => { void openQuickEntry(button.dataset.action ?? ""); });
    });
  } catch (error) {
    target.innerHTML = `<section class="empty-state"><strong>Не удалось открыть локальные данные</strong><p>${error instanceof Error ? error.message : "Неизвестная ошибка"}</p></section>`;
  }
}



async function renderExpensesScreen(): Promise<void> {
  const target = app!.querySelector<HTMLElement>("#screen-content");
  if (!target) return;
  target.innerHTML = '<p class="muted">Загружаем расходы…</p>';
  const [expenses, incomes, mileage, categories] = await Promise.all([
    getExpenseRecords(), getIncomeRecords(), getMileageRecords(), getExpenseCategories(),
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
      <article class="record-row"><div><strong>${names.get(item.category) ?? item.category}</strong><small>${item.date}${item.comment ? " · " + item.comment : ""}</small></div><b>−${formatBYN(item.amountMinor)}</b></article>`).join("") : '<p class="empty-line">Расходов пока нет.</p>'}</div>
    <div class="section-heading"><h2>Доходы</h2><span class="muted">${incomes.length} записей</span></div>
    <div class="record-list">${incomes.length ? incomes.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(item => `
      <article class="record-row"><div><strong>${item.source === "yandex_pro" ? "Яндекс Про" : "Ручной доход"}</strong><small>${item.date}</small></div><b>+${formatBYN(item.accruedIncomeMinor)}</b></article>`).join("") : '<p class="empty-line">Доходов пока нет.</p>'}</div>
    <div class="section-heading"><h2>Пробег</h2><span class="muted">${mileage.length} дней</span></div>
    <div class="record-list">${mileage.length ? mileage.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(item => `
      <article class="record-row"><div><strong>${item.date}</strong><small>Пробег за день</small></div><b>${item.kilometers.toLocaleString("ru-RU")} км</b></article>`).join("") : '<p class="empty-line">Пробег пока не внесён.</p>'}</div>
  `;
  target.querySelectorAll<HTMLButtonElement>("[data-action]").forEach(button => button.addEventListener("click",()=>void openQuickEntry(button.dataset.action ?? "")));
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

function renderSettingsScreen(): void {
  const target = app!.querySelector<HTMLElement>("#screen-content");
  if (!target) return;
  target.innerHTML = `
    <p class="eyebrow">ПРИЛОЖЕНИЕ</p><h1>Настройки и данные</h1>
    <section class="settings-card"><h2>Резервная копия</h2><p>Сохраняйте копию всех доходов, расходов, пробега, выплат, категорий и правил аренды в файл JSON.</p><button class="primary-button" data-backup="export">Скачать резервную копию</button><label class="file-button">Восстановить из JSON<input type="file" accept="application/json,.json" data-backup="restore" hidden></label><p class="dialog-hint">Восстановление заменит текущие данные. Перед ним рекомендуется скачать свежую копию.</p></section>
    <section class="settings-card"><h2>Хранение</h2><p>Данные хранятся локально на устройстве в IndexedDB. Удаление данных браузера может удалить и эту базу — регулярно делайте резервные копии.</p></section>
    <section class="settings-card"><h2>Регион и валюта</h2><p>Беларусь · BYN</p><p class="dialog-hint">Редактирование аренды и комиссии подключим в следующем блоке настроек.</p></section>
  `;
  target.querySelector('[data-backup="export"]')?.addEventListener("click",()=>void downloadBackup());
  target.querySelector<HTMLInputElement>('[data-backup="restore"]')?.addEventListener("change",event=>{
    const file=(event.currentTarget as HTMLInputElement).files?.[0];
    if(!file) return;
    void restoreBackupFile(file).then(()=>{window.alert("Резервная копия восстановлена.");renderSettingsScreen();}).catch(error=>window.alert(error instanceof Error?error.message:"Не удалось восстановить копию"));
  });
}

function renderImportScreen(): void {
  const target = app!.querySelector<HTMLElement>("#screen-content");
  if (!target) return;
  target.innerHTML = `
    <p class="eyebrow">ЯНДЕКС ПРО</p><h1>Импорт отчёта</h1>
    <section class="settings-card"><h2>Загрузка скриншотов</h2><p>На следующем этапе подключим локальное распознавание текста. Скриншот будет обработан на устройстве, а данные попадут в историю только после твоего подтверждения.</p><p class="dialog-hint">Поддерживаемые форматы: JPG, JPEG, PNG, WEBP. Один дневной отчёт на дату.</p><label class="file-button">Выбрать скриншот<input type="file" accept="image/jpeg,image/png,image/webp" disabled></label></section>
    <section class="settings-card"><h2>История импортов</h2><p>Пока импортов нет.</p></section>
  `;
}

function moneyToMinor(value: string): number {
  const normalized = value.trim().replace(/\\s/g, "").replace(",", ".");
  if (!/^\\d+(?:\\.\\d{1,2})?$/.test(normalized)) throw new Error("Введите сумму в формате 12,34");
  return Math.round(Number(normalized) * 100);
}

async function openQuickEntry(action: string): Promise<void> {
  const target = app!.querySelector<HTMLElement>("#screen-content");
  if (!target) return;
  if (action === "import") {
    window.alert("Импорт скриншотов подключим следующим этапом. Сейчас можно проверить финансовый учёт.");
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
      <label>Дата<input name="date" type="date" value="${date}" required></label>
      <label>Сумма, BYN<input name="amount" inputmode="decimal" placeholder="Например, 25,50" required></label>
      <label>Категория<select name="category">${categories.map((item) => `<option value="${item.id}">${item.name}</option>`).join("")}</select></label>
      <label>Комментарий<input name="comment" maxlength="160" placeholder="Необязательно"></label>`;
  } else if (action === "mileage") {
    fields = `
      <label>Дата<input name="date" type="date" value="${date}" required></label>
      <label>Пробег за день, км<input name="kilometers" inputmode="decimal" placeholder="Например, 185,5" required></label>`;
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
          if (!Number.isFinite(km) || km < 0) throw new Error("Введите корректный пробег");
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

renderShell('<p class="muted">Запуск Taxi Profit…</p>');
void renderDashboard();

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/service-worker.js");
  });
}
