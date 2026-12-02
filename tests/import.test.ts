import { describe, expect, it } from "vitest";
import { makeReportFingerprint, parseYandexReport } from "../src/import/parser";

describe("Yandex Pro screenshot parser", () => {
  it("extracts numeric date, card and cash capsules and both commissions", () => {
    const text = "30 ноября\nКартой · 17,4 BYN Наличными · 92,4 BYN\nКомиссия сервиса\n-15,54 BYN\nКомиссия партнёра\n-20,20 BYN\n30 ноября Заказ завершён";
    const parsed = parseYandexReport(text, 91);
    const year = new Date().getFullYear();
    expect(parsed.date).toBe(year + "-11-30");
    expect(parsed.accruedIncomeMinor).toBe(7406);
    expect(parsed.cashMinor).toBe(9240);
    expect(parsed.cardMinor).toBe(1740);
    expect(parsed.serviceCommissionMinor).toBe(1554);
    expect(parsed.parkCommissionMinor).toBe(2020);
    expect(parsed.vatMinor).toBeNull();
    expect(makeReportFingerprint(parsed)).toContain(year + "-11-30");
  });

  it("handles the exact OCR output with plural partner commission and OCR currency substitutions", () => {
    const text = "30 ноября ‹ 7 заказов (1)\n74,06 ВУМ\n66,94 74,06\n) 27 28 29 30 1 2\nЯ Ноя Ноя Ноя Ноя Дек Дек\nКартой , 17,4 ВУМ Наличными 92,4 ВУМ№\nКомиссия сервиса * 15,54 ВУМ\nКомиссии партнёра ' -20,2 ВУМ№";
    const parsed = parseYandexReport(text, 91);
    const year = new Date().getFullYear();
    expect(parsed.date).toBe(year + "-11-30");
    expect(parsed.cardMinor).toBe(1740);
    expect(parsed.cashMinor).toBe(9240);
    expect(parsed.serviceCommissionMinor).toBe(1554);
    expect(parsed.parkCommissionMinor).toBe(2020);
  });

  it("does not swap amounts when card and cash labels share one line", () => {
    const parsed = parseYandexReport("Картой · 17,4 BYN Наличными · 92,4 BYN", 80);
    expect(parsed.cardMinor).toBe(1740);
    expect(parsed.cashMinor).toBe(9240);
  });

  it("does not borrow a neighbouring amount when a capsule value is missing", () => {
    const parsed = parseYandexReport("Картой · Наличными · 92,4 BYN", 80);
    expect(parsed.cardMinor).toBeNull();
    expect(parsed.cashMinor).toBe(9240);
  });

  it("reads commission values when each amount is on the next line", () => {
    const parsed = parseYandexReport("Комиссия сервиса\n-15,54 BYN\nКомиссия партнёра\n-20,20 BYN", 80);
    expect(parsed.serviceCommissionMinor).toBe(1554);
    expect(parsed.parkCommissionMinor).toBe(2020);
  });

  it("supports numeric dates and amounts on separate lines", () => {
    const parsed = parseYandexReport("30.11.2026\nКартой\n17,40 BYN\nНаличными\n92,40 BYN", 80);
    expect(parsed.date).toBe("2026-11-30");
    expect(parsed.cardMinor).toBe(1740);
    expect(parsed.cashMinor).toBe(9240);
  });

  it("leaves unrecognized values empty instead of replacing them with zero", () => {
    const parsed = parseYandexReport("Доход\n—", 30);
    expect(parsed.date).toBeNull();
    expect(parsed.accruedIncomeMinor).toBeNull();
    expect(parsed.cashMinor).toBeNull();
    expect(parsed.cardMinor).toBeNull();
  });

  it("adds additional services to the service commission and normalizes OCR zero", () => {
    const text = "28 ноября - 10 заказов\n66,94 BYN\nКартой · 49,7 BYN Наличными · 50,8 BYN\nКомиссия сервиса · 14,35 BYN\nДоп. услуги · -О,88 BYN\nКомиссии партнёра · -18,33 BYN";
    const parsed = parseYandexReport(text, 91);
    expect(parsed.date).toBe(new Date().getFullYear() + "-11-28");
    expect(parsed.cardMinor).toBe(4970);
    expect(parsed.cashMinor).toBe(5080);
    expect(parsed.serviceCommissionMinor).toBe(1523);
    expect(parsed.parkCommissionMinor).toBe(1833);
    expect(parsed.accruedIncomeMinor).toBe(6694);
  });

  it("uses additional services as service commission when the main commission line is absent", () => {
    const parsed = parseYandexReport("Доп. услуги · -0,88 BYN", 80);
    expect(parsed.serviceCommissionMinor).toBe(88);
  });

  it("adds commission discount to card receipts without charging commission on the discount", () => {
    const text = "25 ноября - 14 заказов\n309,23 BYN\nКартой · 82,1 BYN Наличными · 33,7 BYN\nСкидка на комиссию · 232,1 BYN\nКомиссия сервиса · -16,98 BYN\nКомиссии партнёра · -21,69 BYN";
    const parsed = parseYandexReport(text, 95);
    expect(parsed.date).toBe(new Date().getFullYear() + "-11-25");
    expect(parsed.commissionDiscountMinor).toBe(23210);
    expect(parsed.cardMinor).toBe(31420);
    expect(parsed.cashMinor).toBe(3370);
    expect(parsed.serviceCommissionMinor).toBe(1698);
    expect(parsed.parkCommissionMinor).toBe(2169);
    expect(parsed.accruedIncomeMinor).toBe(30923);
  });

});