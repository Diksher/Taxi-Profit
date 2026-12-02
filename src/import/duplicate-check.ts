import { getAll } from "../database/db";
import type { DailyIncome } from "../core/finance";
import type { ImportRecord } from "../database/db";

export interface DuplicateCheck {
  duplicate: boolean;
  reason?: string;
}

export async function checkReportDuplicate(
  date: string | null,
  sha256: string,
  fingerprint: string,
): Promise<DuplicateCheck> {
  const [imports, incomes] = await Promise.all([
    getAll<ImportRecord>("imports"),
    getAll<DailyIncome>("incomes"),
  ]);
  if (imports.some((item) => item.sha256 === sha256)) {
    return { duplicate: true, reason: "Этот файл уже загружался ранее." };
  }
  if (imports.some((item) => item.fingerprint === fingerprint)) {
    return { duplicate: true, reason: "Такой же дневной отчёт уже импортировался." };
  }
  if (date && incomes.some((item) => item.source === "yandex_pro" && item.date === date)) {
    return { duplicate: true, reason: "Отчёт Яндекс Про за эту дату уже сохранён." };
  }
  return { duplicate: false };
}