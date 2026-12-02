import "./styles.css";
import { formatBYN, type DateKey } from "./core/finance";
import { addExpense, addManualIncome, addPayout, getExpenseCategories, getFinanceSummary, localDateKey, saveDailyMileage } from "./app/data";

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
      else {
        const target = app!.querySelector<HTMLElement>("#screen-content");
        if (target) target.innerHTML = `
          <p class="eyebrow">TAXI PROFIT</p>
          <h1>${section?.label ?? ""}</h1>
          <section class="empty-state"><strong>Раздел в разработке</strong><p>Локальное хранилище уже подготовлено. Следующим шагом подключим сюда рабочие формы и списки.</p></section>`;
      }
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
\nrenderShell('<p class="muted">Запуск Taxi Profit…</p>');
void renderDashboard();

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/service-worker.js");
  });
}
