import { describe, expect, it } from "vitest";
import { calculateRentMinor, calculateSummary, type DateKey, type FinanceSettings } from "../src/core/finance";

const period = { from: "2026-11-30" as DateKey, to: "2026-11-30" as DateKey };
const settings: FinanceSettings = {
  rentRules: [],
  parkCommissionMode: "included_in_report",
  parkCommissionFixedMinor: 0,
  parkCommissionPercentBps: 0,
};

describe("Taxi Profit financial core", () => {
  it("uses accrued Yandex income and does not add cash/card again", () => {
    const result = calculateSummary({
      period,
      incomes: [{
        id: "day-1", date: period.from, source: "yandex_pro",
        accruedIncomeMinor: 7406, cashMinor: 9240, cardMinor: 1740,
        serviceCommissionMinor: 1554, parkCommissionMinor: 2020,
        passengerPaymentsMinor: 10980, confirmed: true,
      }],
      expenses: [],
      mileage: [],
      payouts: [],
      settings,
    });
    expect(result.incomeMinor).toBe(7406);
    expect(result.profitMinor).toBe(7406);
  });

  it("excludes park commission expense when it is already included in the report", () => {
    const result = calculateSummary({
      period,
      incomes: [{
        id: "day-1", date: period.from, source: "yandex_pro",
        accruedIncomeMinor: 7406, cashMinor: 9240, cardMinor: 1740,
        serviceCommissionMinor: 1554, parkCommissionMinor: 2020,
        passengerPaymentsMinor: 10980, confirmed: true,
      }],
      expenses: [{ id: "e1", date: period.from, amountMinor: 2020, category: "park_commission" }],
      mileage: [],
      payouts: [],
      settings,
    });
    expect(result.profitMinor).toBe(7406);
  });

  it("allocates weekly rent across calendar days, including days off", () => {
    const rent = calculateRentMinor(
      { from: "2026-11-30", to: "2026-12-06" },
      [{ id: "r1", effectiveFrom: "2026-11-01", mode: "weekly", amountMinor: 39000, percentBps: 0 }],
    );
    expect(rent).toBe(39000);
  });

  it("does not recalculate past dates when a new rent rule starts", () => {
    const rent = calculateRentMinor(
      { from: "2026-11-29", to: "2026-12-02" },
      [
        { id: "old", effectiveFrom: "2026-11-01", mode: "weekly", amountMinor: 35000, percentBps: 0 },
        { id: "new", effectiveFrom: "2026-12-01", mode: "weekly", amountMinor: 42000, percentBps: 0 },
      ],
    );
    expect(rent).toBe(Math.round(35000 / 7 + 35000 / 7 + 42000 / 7 + 42000 / 7));
  });

  it("calculates park commission only when it is not included in the report", () => {
    const report = {
      id: "day-commission", date: period.from, source: "yandex_pro" as const,
      accruedIncomeMinor: 10000, cashMinor: 5000, cardMinor: 6000,
      serviceCommissionMinor: 500, parkCommissionMinor: 0,
      passengerPaymentsMinor: 11000, confirmed: true,
    };
    const result = calculateSummary({
      period, incomes: [report], expenses: [], mileage: [], payouts: [],
      settings: { ...settings, parkCommissionMode: "percent_plus_fixed", parkCommissionFixedMinor: 300, parkCommissionPercentBps: 1000 },
    });
    expect(result.expensesMinor).toBe(1400);
    expect(result.profitMinor).toBe(8600);
  });

  it("does not charge a park commission twice when the report already includes it", () => {
    const report = {
      id: "day-included", date: period.from, source: "yandex_pro" as const,
      accruedIncomeMinor: 7406, cashMinor: 9240, cardMinor: 1740,
      serviceCommissionMinor: 1554, parkCommissionMinor: 2020,
      passengerPaymentsMinor: 10980, confirmed: true,
    };
    const result = calculateSummary({
      period, incomes: [report], expenses: [], mileage: [], payouts: [],
      settings: { ...settings, parkCommissionMode: "included_in_report", parkCommissionFixedMinor: 2020, parkCommissionPercentBps: 1000 },
    });
    expect(result.profitMinor).toBe(7406);
  });

  it("does not double count a manual rent expense when a rent rule is active", () => {
    const result = calculateSummary({
      period,
      incomes: [],
      expenses: [{ id: "rent-manual", date: period.from, amountMinor: 39000, category: "rent" }],
      mileage: [],
      payouts: [],
      settings: {
        ...settings,
        rentRules: [{ id: "rent-rule", effectiveFrom: "2026-11-01", mode: "weekly", amountMinor: 39000, percentBps: 0 }],
      },
    });
    expect(result.rentMinor).toBe(Math.round(39000 / 7));
    expect(result.expensesMinor).toBe(Math.round(39000 / 7));
  });

  it("returns null per-kilometre values when mileage is zero", () => {
    const result = calculateSummary({
      period,
      incomes: [],
      expenses: [],
      mileage: [],
      payouts: [],
      settings,
    });
    expect(result.incomePerKm).toBeNull();
    expect(result.profitPerKm).toBeNull();
  });

  it("does not count a payout as new income", () => {
    const result = calculateSummary({
      period,
      incomes: [{
        id: "day-1", date: period.from, source: "manual",
        accruedIncomeMinor: 10000, cashMinor: 0, cardMinor: 10000,
        serviceCommissionMinor: 0, parkCommissionMinor: 0,
        passengerPaymentsMinor: 10000, confirmed: true,
      }],
      expenses: [],
      mileage: [],
      payouts: [{ id: "p1", date: period.from, amountMinor: 5000, method: "card" }],
      settings,
    });
    expect(result.incomeMinor).toBe(10000);
    expect(result.payoutsMinor).toBe(5000);
    expect(result.expectedBalanceMinor).toBe(5000);
    expect(result.profitMinor).toBe(10000);
  });
});