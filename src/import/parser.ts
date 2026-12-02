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

function parseDate(text: string): DateKey | null {
  const numeric = text.match(/\b(\d{1,2})[.\-/](\d{1,2})[.\-/](20\d{2})\b/);
  if (numeric) {
    const day = Number(numeric[1]);
    const month = Number(numeric[2]);
    const year = Number(numeric[3]);
    const parsedDate = new Date(Date.UTC(year, month - 1, day));
    if (parsedDate.getUTCFullYear() === year && parsedDate.getUTCMonth() === month - 1 && parsedDate.getUTCDate() === day) {
      return `${year}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}` as DateKey;
    }
  }
  const russian = text.toLowerCase().match(/\b(\d{1,2})\s+(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)(?:\s+(20\d{2}))?\b/);
  if (russian) {
    const year = Number(russian[3] ?? new Date().getFullYear());
    const month = MONTHS[russian[2]];
    const day = Number(russian[1]);
    const parsedDate = new Date(Date.UTC(year, month - 1, day));
    if (parsedDate.getUTCFullYear() === year && parsedDate.getUTCMonth() === month - 1 && parsedDate.getUTCDate() === day) return `${year}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}` as DateKey;
  }
  return null;
}

function moneyFromLine(lines: string[], label: RegExp): number | null {
  const index = lines.findIndex((line) => label.test(line));
  if (index < 0) return null;
  const candidates = [lines[index], lines[index + 1] ?? ""];
  for (const candidate of candidates) {
    const matches = Array.from(candidate.matchAll(/[−–-]?\\s*(\\d+(?:[ \\u00a0]\\d{3})*(?:[.,]\\d{1,2})?)/g));
    const match = matches[matches.length - 1];
    if (!match) continue;
    const value = Number(match[1].replace(/[ \\u00a0]/g, "").replace(",", "."));
    if (Number.isFinite(value)) return Math.round(Math.abs(value) * 100);
  }
  return null;
}
export function parseYandexReport(rawText: string, confidence: number): ParsedYandexReport {
  const lines = rawText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return {
    date: parseDate(rawText),
    accruedIncomeMinor: moneyFromLine(lines, /^доход(?:\s|$)/i),
    cashMinor: moneyFromLine(lines, /наличн/i),
    cardMinor: moneyFromLine(lines, /картой|по карте|безнал/i),
    serviceCommissionMinor: moneyFromLine(lines, /комиссия\s+сервиса/i),
    parkCommissionMinor: moneyFromLine(lines, /комиссия\s+(?:партн[её]ра|парка)|комиссия парт/i),
    vatMinor: moneyFromLine(lines, /ндс|налог на добавленную стоимость/i),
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