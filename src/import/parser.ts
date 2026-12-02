import type { DateKey } from "../core/finance";

export interface ParsedYandexReport {
  date: DateKey | null;
  accruedIncomeMinor: number | null;
  cashMinor: number | null;
  cardMinor: number | null;
  serviceCommissionMinor: number | null;
  parkCommissionMinor: number | null;
  vatMinor: number | null;
  confidence: number;
  rawText: string;
}

const MONTHS: Record<string, number> = {
  января: 1, февраля: 2, марта: 3, апреля: 4, мая: 5, июня: 6,
  июля: 7, августа: 8, сентября: 9, октября: 10, ноября: 11, декабря: 12,
};

const MONTH_PATTERN = Object.keys(MONTHS).join("|");
const MONEY_PATTERN = String.raw`([−–-]?\\s*\\d+(?:[ \\u00a0]\\d{3})*(?:[.,]\\d{1,2})?)`;
const LABEL_BOUNDARY = String.raw`(?=\\s*(?:[·•|:]|$))`;

function toDateKey(year: number, month: number, day: number): DateKey | null {
  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  if (parsedDate.getUTCFullYear() !== year || parsedDate.getUTCMonth() !== month - 1 || parsedDate.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` as DateKey;
}

function parseDate(text: string): DateKey | null {
  // Prefer the Russian day + month label used in the Yandex Pro summary.
  // The same date can also appear again in the order list lower on the screen.
  const normalized = text.toLowerCase().replace(/ё/g, "е");
  const russian = normalized.match(new RegExp(String.raw`(?:^|[^\\d])(\\d{1,2})\\s+(${MONTH_PATTERN})(?:\\s+(20\\d{2}))?\\b`, "i"));
  if (russian) {
    const day = Number(russian[1]);
    const month = MONTHS[russian[2]];
    const year = Number(russian[3] ?? new Date().getFullYear());
    const date = toDateKey(year, month, day);
    if (date) return date;
  }

  const numeric = text.match(/\\b(\\d{1,2})[.\\-/](\\d{1,2})[.\\-/](20\\d{2})\\b/);
  if (numeric) return toDateKey(Number(numeric[3]), Number(numeric[2]), Number(numeric[1]));
  return null;
}

function parseAmount(value: string): number | null {
  const normalized = value.replace(/[−–]/g, "-").replace(/[ \\u00a0]/g, "").replace(",", ".");
  const amount = Number(normalized.replace(/^-/, ""));
  return Number.isFinite(amount) ? Math.round(amount * 100) : null;
}

/**
 * Find the amount belonging to a label, not merely the first/last number
 * on its OCR line. This handles two Yandex summary capsules being joined:
 * "Картой · 17,4 BYN Наличными · 92,4 BYN".
 */
function moneyAfterLabel(rawText: string, label: RegExp): number | null {
  const normalized = rawText.replace(/\\r/g, "").replace(/[\\t]+/g, " ");
  const match = label.exec(normalized);
  if (!match || match.index === undefined) return null;

  const start = match.index + match[0].length;
  const tail = normalized.slice(start, start + 100);
  // Stop before the next known amount label so a missing value cannot steal
  // the amount belonging to the neighbouring capsule.
  const nextLabel = tail.search(/(?:картой|по карте|безнал(?:ичн\w*)?|наличн\w*|комиссия\\s+(?:сервиса|парка|партн[её]ра))/i);
  const segment = nextLabel >= 0 ? tail.slice(0, nextLabel) : tail;
  const amount = segment.match(new RegExp(MONEY_PATTERN));
  return amount ? parseAmount(amount[1]) : null;
}

function moneyFromLabeledLines(lines: string[], label: RegExp): number | null {
  // Fallback for OCR that puts the label and amount on separate lines.
  for (let i = 0; i < lines.length; i++) {
    if (!label.test(lines[i])) continue;
    const inline = lines[i].slice(lines[i].search(label) + lines[i].match(label)![0].length);
    const sameLine = inline.match(new RegExp(MONEY_PATTERN));
    if (sameLine) return parseAmount(sameLine[1]);

    const next = lines[i + 1] ?? "";
    if (/^(?:картой|по карте|безнал|наличн|комиссия)/i.test(next)) return null;
    const following = next.match(new RegExp(MONEY_PATTERN));
    if (following) return parseAmount(following[1]);
  }
  return null;
}

function moneyFor(rawText: string, lines: string[], label: RegExp): number | null {
  return moneyAfterLabel(rawText, label) ?? moneyFromLabeledLines(lines, label);
}

export function parseYandexReport(rawText: string, confidence: number): ParsedYandexReport {
  const lines = rawText.split(/\\r?\\n/).map((line) => line.trim()).filter(Boolean);
  return {
    date: parseDate(rawText),
    // Yandex Pro already displays income after deductions; income is calculated
    // by the app from card and cash amounts, so do not OCR it here.
    accruedIncomeMinor: null,
    cashMinor: moneyFor(rawText, lines, /наличн(?:ыми|ые|ым)?/i),
    cardMinor: moneyFor(rawText, lines, /(?:картой|по\\s+карте|безнал(?:ичн\\w*)?)/i),
    serviceCommissionMinor: moneyFor(rawText, lines, /комиссия\\s+сервиса/i),
    parkCommissionMinor: moneyFor(rawText, lines, /комиссия\\s+(?:партн[её]ра|парка)|комиссия\\s+парт/i),
    vatMinor: null,
    confidence,
    rawText,
  };
}

export function makeReportFingerprint(report: ParsedYandexReport): string {
  return [
    "yandex_pro", report.date ?? "no-date",
    report.accruedIncomeMinor ?? "?", report.cashMinor ?? "?",
    report.cardMinor ?? "?", report.serviceCommissionMinor ?? "?",
    report.parkCommissionMinor ?? "?", report.vatMinor ?? "?",
  ].join("|");
}
