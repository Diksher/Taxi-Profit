import type { DailyIncome } from "../core/finance";
import { confirmImportedReport, getAll, type ImportRecord } from "../database/db";
import { checkReportDuplicate } from "./duplicate-check";
import { preprocessImage, sha256File, sha256Text } from "./image-processing";
import { recognizeRussianText, type OcrProgress } from "./ocr";
import { makeReportFingerprint, parseYandexReport, type ParsedYandexReport } from "./parser";
import type { CropRegion } from "./crop-selector";

interface PreparedImport {
  file: File;
  parsed: ParsedYandexReport;
  sha256: string;
  fingerprint: string;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

function amountInput(value: number | null): string {
  return value === null ? "" : (value / 100).toFixed(2).replace(".", ",");
}

function amountToMinor(value: string, label: string): number {
  const normalized = value.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
    throw new Error(`Проверь поле «${label}»: введи сумму, например 12,34. Если суммы нет — укажи 0.`);
  }
  return Math.round(Number(normalized) * 100);
}

function renderProgress(target: HTMLElement, file: File, index: number, total: number, status: string, progress = 0): void {
  target.innerHTML = `
    <p class="eyebrow">ЛОКАЛЬНОЕ РАСПОЗНАВАНИЕ</p><h1>Обработка скриншота</h1>
    <section class="settings-card"><strong>${escapeHtml(file.name)}</strong>
      <p>${index + 1} из ${total} · ${escapeHtml(status)}</p>
      <div class="progress-track"><div class="progress-fill" style="width:${Math.max(0,Math.min(100,progress*100))}%"></div></div>
      <p class="dialog-hint">Изображение обрабатывается на устройстве. Данные не отправляются в платный OCR-сервис.</p>
    </section>`;
}

async function prepareImport(file: File, target: HTMLElement, index: number, total: number, crop: CropRegion): Promise<PreparedImport> {
  const allowed = ["image/jpeg", "image/png", "image/webp"];
  if (!allowed.includes(file.type)) throw new Error("Поддерживаются только JPG, JPEG, PNG и WEBP.");
  if (file.size > 20 * 1024 * 1024) throw new Error("Размер изображения не должен превышать 20 МБ.");

  renderProgress(target, file, index, total, "Подготавливаем изображение", 0.05);
  const [sha256, processed] = await Promise.all([sha256File(file), preprocessImage(file, crop)]);
  const result = await recognizeRussianText(processed, (progress: OcrProgress) => {
    renderProgress(target, file, index, total, progress.status, progress.progress);
  });
  const parsed = parseYandexReport(result.text, result.confidence);
  const fingerprint = await sha256Text(makeReportFingerprint(parsed));
  return { file, parsed, sha256, fingerprint };
}

function renderReview(
  target: HTMLElement,
  prepared: PreparedImport,
  onFinished: (savedDate?: string) => void,
): void {
  const { file, parsed, sha256, fingerprint } = prepared;
  target.innerHTML = `
    <p class="eyebrow">ПРОВЕРКА ПЕРЕД СОХРАНЕНИЕМ</p><h1>Проверь распознанные данные</h1>
    <section class="settings-card review-file"><strong>${escapeHtml(file.name)}</strong><span>Уверенность OCR: ${Math.round(parsed.confidence)}%</span><p class="dialog-hint">${parsed.confidence < 65 ? "Низкая уверенность распознавания: внимательно проверь все выделенные поля." : "Поля, которые OCR не распознал, оставлены пустыми. Заполни их вручную; если значения нет, явно укажи 0."}</p></section>
    <form id="ocr-review-form" class="settings-form">
      <label class="review-field ${parsed.date===null||parsed.confidence<65?"needs-check":""}">Дата отчёта<input name="date" type="date" value="${parsed.date ?? ""}" required></label>
      <label class="review-field ${parsed.accruedIncomeMinor===null||parsed.confidence<65?"needs-check":""}">Начисленный доход после удержаний, BYN<input name="income" inputmode="decimal" value="${amountInput(parsed.accruedIncomeMinor)}" placeholder="Например, 74,06" required></label>
      <label class="review-field ${parsed.cashMinor===null||parsed.confidence<65?"needs-check":""}">Наличными, BYN<input name="cash" inputmode="decimal" value="${amountInput(parsed.cashMinor)}" placeholder="Если нет — 0" required></label>
      <label class="review-field ${parsed.cardMinor===null||parsed.confidence<65?"needs-check":""}">Картой${parsed.commissionDiscountMinor>0?" (включая скидку на комиссию)":""}, BYN<input name="card" inputmode="decimal" value="${amountInput(parsed.cardMinor)}" placeholder="Если нет — 0" required></label>
      <label class="review-field ${parsed.serviceCommissionMinor===null||parsed.confidence<65?"needs-check":""}">Комиссия сервиса, BYN<input name="serviceCommission" inputmode="decimal" value="${amountInput(parsed.serviceCommissionMinor)}" placeholder="Если нет — 0" required></label>
      <label class="review-field ${parsed.parkCommissionMinor===null||parsed.confidence<65?"needs-check":""}">Комиссия парка, BYN<input name="parkCommission" inputmode="decimal" value="${amountInput(parsed.parkCommissionMinor)}" placeholder="Если нет — 0" required></label>
      <label>НДС, BYN — если указан<input name="vat" inputmode="decimal" value="${amountInput(parsed.vatMinor)}" placeholder="Необязательно"></label>
      <label>Комментарий<input name="comment" maxlength="160" placeholder="Необязательно"></label>
      <details class="ocr-raw"><summary>Показать исходный текст OCR</summary><textarea readonly rows="8"></textarea></details>
      <p class="dialog-error" role="alert"></p>
      <div class="dialog-actions"><button type="button" class="secondary-button" data-skip>Пропустить</button><button type="submit" class="primary-button">Подтвердить и сохранить</button></div>
    </form>`;
  const raw = target.querySelector<HTMLTextAreaElement>(".ocr-raw textarea");
  if (raw) raw.value = parsed.rawText;
  target.querySelector("[data-skip]")?.addEventListener("click", () => onFinished());
  target.querySelector<HTMLFormElement>("#ocr-review-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    const error = target.querySelector<HTMLElement>(".dialog-error");
    const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (submit) submit.disabled = true;

    void (async () => {
      try {
        const date = String(data.get("date"));
        const incomeMinor = amountToMinor(String(data.get("income") ?? ""), "Доход");
        const cashMinor = amountToMinor(String(data.get("cash") ?? ""), "Наличные");
        const cardMinor = amountToMinor(String(data.get("card") ?? ""), "Карта");
        const serviceCommissionMinor = amountToMinor(String(data.get("serviceCommission") ?? ""), "Комиссия сервиса");
        const parkCommissionMinor = amountToMinor(String(data.get("parkCommission") ?? ""), "Комиссия парка");
        const vatValue = String(data.get("vat") ?? "").trim();
        const vatMinor = vatValue ? amountToMinor(vatValue, "НДС") : undefined;
        const income: DailyIncome = {
          id: crypto.randomUUID(),
          date: date as DailyIncome["date"],
          source: "yandex_pro",
          accruedIncomeMinor: incomeMinor,
          cashMinor,
          cardMinor,
          serviceCommissionMinor,
          parkCommissionMinor,
          passengerPaymentsMinor: cashMinor + cardMinor,
          vatMinor,
          comment: String(data.get("comment") ?? ""),
          confirmed: true,
        };
        const importRecord: ImportRecord = {
          id: crypto.randomUUID(),
          date,
          source: "yandex_pro",
          sha256,
          fingerprint,
          status: "confirmed",
          createdAt: new Date().toISOString(),
          incomeId: income.id,
          note: String(data.get("comment") ?? ""),
        };
        await confirmImportedReport(income, importRecord);
        onFinished(date);
      } catch (cause) {
        if (error) error.textContent = cause instanceof Error ? cause.message : "Не удалось сохранить отчёт";
        if (submit) submit.disabled = false;
      }
    })();
  });
}

async function showHistory(target: HTMLElement): Promise<void> {
  const imports = (await getAll<ImportRecord>("imports")).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  const history = target.querySelector<HTMLElement>("#import-history");
  if (!history) return;
  history.innerHTML = imports.length ? imports.map((item) => `
    <article class="record-row"><div><strong>Яндекс Про · ${escapeHtml(item.date)}</strong><small>${new Date(item.createdAt).toLocaleString("ru-RU")}</small></div><b>Сохранён</b></article>`).join("") : '<p class="empty-line">Подтверждённых импортов пока нет.</p>';
}

export async function mountImportScreen(target: HTMLElement): Promise<void> {
  target.innerHTML = `
    <p class="eyebrow">ОТЧЁТЫ ЯНДЕКС ПРО</p><h1>Импорт скриншотов</h1>
    <section class="settings-card"><h2>Загрузка дневных отчётов</h2><p>Выбери один или несколько скриншотов. Каждый файл будет распознан отдельно, а перед сохранением ты сможешь проверить и исправить все суммы.</p>
      <label class="file-button">Выбрать скриншоты<input id="yandex-files" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" multiple hidden></label>
      <p class="dialog-hint">Распознавание выполняется локально. Для первого запуска приложению потребуется загрузить файлы OCR-модуля при установке приложения; затем они будут доступны офлайн.</p>
    </section>
    <section class="settings-card"><h2>История импортов</h2><div id="import-history"><p class="empty-line">Загружаем историю…</p></div></section>`;
  await showHistory(target);
  target.querySelector<HTMLInputElement>("#yandex-files")?.addEventListener("change", (event) => {
    const input = event.currentTarget as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (files.length) void processBatch(files, target);
  });
}

async function processBatch(files: File[], target: HTMLElement): Promise<void> {
  let lastSavedDate: string | undefined;
  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    try {
      const crop: CropRegion = { x: 0, y: 0, width: 1, height: 1 };
      const prepared = await prepareImport(file, target, index, files.length, crop);
      const duplicate = await checkReportDuplicate(prepared.parsed.date, prepared.sha256, prepared.fingerprint);
      if (duplicate.duplicate) {
        target.innerHTML = `
          <p class="eyebrow">ПРОВЕРКА ДУБЛИКАТОВ</p><h1>Отчёт не добавлен</h1>
          <section class="settings-card"><strong>${escapeHtml(file.name)}</strong><p>${escapeHtml(duplicate.reason ?? "Обнаружен дубликат.")}</p><p class="dialog-hint">Этот файл не изменил доходы и историю.</p><button class="primary-button" data-next>Продолжить</button></section>`;
        await new Promise<void>((resolve) => target.querySelector("[data-next]")?.addEventListener("click", () => resolve(), { once: true }));
        continue;
      }
      const savedDate = await new Promise<string | undefined>((resolve) => renderReview(target, prepared, resolve));
      if (savedDate) lastSavedDate = savedDate;
      await showHistory(target);
    } catch (error) {
      target.innerHTML = `
        <p class="eyebrow">ОШИБКА ИМПОРТА</p><h1>Не удалось обработать файл</h1>
        <section class="settings-card"><strong>${escapeHtml(file.name)}</strong><p>${escapeHtml(error instanceof Error ? error.message : "Неизвестная ошибка")}</p><button class="primary-button" data-next>Продолжить без этого файла</button></section>`;
      await new Promise<void>((resolve) => target.querySelector("[data-next]")?.addEventListener("click", () => resolve(), { once: true }));
    }
  }
  await mountImportScreen(target);
  if (lastSavedDate) window.dispatchEvent(new CustomEvent("taxi-profit:report-saved", { detail: { date: lastSavedDate } }));
}