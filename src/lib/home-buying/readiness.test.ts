import { describe, expect, it } from 'vitest';
import { mortgageDebtPayments, mortgageReadiness } from './readiness';

const fha = { price: 215000, downPct: 3.5, ratePct: 7, termYears: 30,
  upfrontMiPct: 1.75, annualMiPct: 0.55, annualTax: 3440,
  monthlyInsurance: 125, grossMonthlyIncome: 5911.67 };

describe('FHA home-buying readiness', () => {
  it('targets $7,525 for 3.5% down on $215,000', () => {
    const r = mortgageReadiness(7525, fha, 0);
    expect(r.downTarget).toBe(7525);
    expect(r.downPct).toBe(100);
    expect(mortgageReadiness(3762.5, fha, 0).downPct).toBe(50);
  });
  it('uses housing plus contractual debt divided by gross income, not net pay or living expenses', () => {
    const r = mortgageReadiness(0, fha, 773.9);
    expect(r.dti).toBe(Math.round((r.housing + 773.9) / 5911.67 * 10000) / 100);
    expect(r.dti).toBe(45.42);
    expect(r.dtiPct).toBeCloseTo(82.7142857, 5);
    expect(mortgageReadiness(0, fha, 390).dtiPct).toBe(100);
    expect(mortgageReadiness(0, { ...fha, grossMonthlyIncome: 0 }, 773.9).dti).toBeNull();
  });
  it('excludes paid-off debts and counts each remaining vacation loan once', () => {
    const rows = [
      { name: 'Capital One', balance: 0, minimum_payment: 164.5 },
      { name: 'Vacation Loan 2306', balance: 464.41, minimum_payment: 155.43 },
      { name: 'Upgrade Vacation Loan 2306', balance: 464.41, minimum_payment: 155.43 },
      { name: 'Vacation Loan 3004', balance: 2734.53, minimum_payment: 228.47 },
      { name: 'Upgrade Vacation Loan 3004', balance: 2734.53, minimum_payment: 228.47 },
    ];
    expect(mortgageDebtPayments(rows, '2026-12')).toBeCloseTo(383.9, 2);
  });
  it('includes the recorded student payment even during deferment', () => {
    expect(mortgageDebtPayments([{ name: 'Nelnet Student Loan', balance: 108000,
      minimum_payment: 390, deferred_until: '2027-01-01' }], '2026-12')).toBe(390);
  });
  it('uses the FHA 0.5% fallback when a student loan has no positive payment', () => {
    expect(mortgageDebtPayments([{ name: 'Nelnet', balance: 108000, minimum_payment: 0 }], '2026-12')).toBe(540);
  });
  it('uses the confirmed fees without reopening paid-off creditor debts', () => {
    const rows = [{ name: 'BetrLink Settlement', balance: 1255, minimum_payment: 583 }];
    expect(mortgageDebtPayments(rows, '2027-01')).toBe(375);
    expect(mortgageDebtPayments(rows, '2027-02')).toBe(573);
    expect(mortgageDebtPayments(rows, '2027-05')).toBe(573);
    expect(mortgageDebtPayments(rows, '2027-06')).toBe(0);
  });
  it('keeps outstanding SBA obligations unless lender exclusion is documented', () => {
    expect(mortgageDebtPayments([{ name: 'SBA Loan', balance: 50000, minimum_payment: 296 }], '2026-12')).toBe(296);
  });
});