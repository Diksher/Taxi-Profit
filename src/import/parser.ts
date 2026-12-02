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
const MONEY_PATTERN = "([−–-]?\\s*\\d+(?:[ \\u00a0]\\d{3})*(?:[.,]\\d{1,2})?)";

const LABELS = [
  /(?:картой|по\\s+карте|безнал(?:ичн\\w*)?)/i,
  /наличн(?:ыми|ые|ым)?/i,
  /комиссия\\s+сервиса/i,
  /комиссия\\s+(?:партн[её]ра|парка)|комиссия\\s+парт/i,
];

function toDateKey(year: number, month: number, day: number): DateKey | null {
  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  if (parsedDate.getUTCFullYear() !== year || parsedDate.getUTCMonth() !== month - 1 || parsedDate.getUTCDate() !== day) return null;
  return (String(year) + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0")) as DateKey;
}

function parseDate(text: string): DateKey | null {
  const normalized = text.toLowerCase().replace(/ё/g, "е");
  // Do not use \\b after a Cyrillic month: JavaScript word boundaries are ASCII-oriented.
  const russian = normalized.match(new RegExp("(^|[^0-9])(\\\\d{1,2})\\\\s+(" + MONTH_PATTERN + ")(?=$|[^а-я])(?:\\\\s+(20\\\\d{2}))?", "i"));
  if (russian) {
    const day = Number(russian[2]);
    const month = MONTHS[russian[3]];
    const year = Number(russian[4] ?? new Date().getFullYear());
    const date = toDateKey(year, month, day);
    if (date) return date;
  }
  const numeric = text.match(/\\b(\\d{1,2})[.\\/-](\\d{1,2})[.\\/-](20\\d{2})\\b/);
  if (numeric) return toDateKey(Number(numeric[3]), Number(numeric[2]), Number(numeric[1]));
  return null;
}

function parseAmount(value: string): number | null {
  const normalized = value.replace(/[−–]/g, "-").replace(/[ \\u00a0]/g, "").replace(",", ".");
  const amount = Number(normalized.replace(/^-/, ""));
  return Number.isFinite(amount) ? Math.round(amount * 100) : null;
}

function moneyFor(rawText: string, label: RegExp): number | null {
  // Find the requested label, then inspect only the text before the next known label.
  // This prevents a missing value from borrowing the neighbouring capsule's amount.
  const normalized = rawText.replace(/\\r/g, "").replace(/[\\t]+/g, " ");
  const match = label.exec(normalized);
  if (!match || match.index === undefined) return null;

  const start = match.index + match[0].length;
  const tail = normalized.slice(start, start + 140);
  let boundary = tail.length;

  for (const otherLabel of LABELS) {
    const next = otherLabel.exec(tail);
    if (next && next.index < boundary) boundary = next.index;
  }

  const segment = tail.slice(0, boundary);
  const amount = segment.match(new RegExp(MONEY_PATTERN));
  return amount ? parseAmount(amount[1]) : null;
}

export function parseYandexReport(rawText: string, confidence: number): ParsedYandexReport {
  return {
    date: parseDate(rawText),
    accruedIncomeMinor: null,
    cashMinor: moneyFor(rawText, /наличн(?:ыми|ые|ым)?/i),
    cardMinor: moneyFor(rawText, /(?:картой|по\\s+карте|безнал(?:ичн\\w*)?)/i),
    serviceCommissionMinor: moneyFor(rawText, /комиссия\\s+сервиса/i),
    parkCommissionMinor: moneyFor(rawText, /комиссия\\s+(?:партн[её]ра|парка)|комиссия\\s+парт/i),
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
