import { describe, expect, it } from "vitest";
import { makeReportFingerprint, parseYandexReport } from "../src/import/parser";

describe("Yandex Pro screenshot parser", () => {
  it("extracts date, accrued income, passenger payments and commissions", () => {
    const text = `30.11.2026
Доход
74,06 BYN
Наличными
92,40 BYN
Картой
17,40 BYN
Комиссия сервиса
-15,54 BYN
Комиссия партнёра
-20,20 BYN`;
    const parsed = parseYandexReport(text, 91);
    expect(parsed.date).toBe("2026-11-30");
    expect(parsed.accruedIncomeMinor).toBe(7406);
    expect(parsed.cashMinor).toBe(9240);
    expect(parsed.cardMinor).toBe(1740);
    expect(parsed.serviceCommissionMinor).toBe(1554);
    expect(parsed.parkCommissionMinor).toBe(2020);
    expect(parsed.vatMinor).toBeNull();
    expect(makeReportFingerprint(parsed)).toContain("2026-11-30");
  });

  it("does not mistake the date for the amount when both share one line", () => {
    const parsed = parseYandexReport("Доход за 30.11.2026: 74,06 BYN", 80);
    expect(parsed.date).toBe("2026-11-30");
    expect(parsed.accruedIncomeMinor).toBe(7406);
  });

  it("leaves unrecognized values empty instead of replacing them with zero", () => {
    const parsed = parseYandexReport("Доход\n—", 30);
    expect(parsed.date).toBeNull();
    expect(parsed.accruedIncomeMinor).toBeNull();
    expect(parsed.cashMinor).toBeNull();
    expect(parsed.cardMinor).toBeNull();
  });
});