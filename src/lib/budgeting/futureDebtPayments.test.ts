import { describe, expect, it } from 'vitest';
import { BETRLINK_BUSINESS_PCT, betrlinkSplit, futureDebtPayments, gitmeidFeePayment } from './futureDebtPayments';

describe('confirmed Gitmeid fee schedule', () => {
  it('charges $375 through January 2027', () => {
    expect(['2026-12', '2027-01-01', '2027-01-31'].map(gitmeidFeePayment)).toEqual([375, 375, 375]);
  });
  it('charges $573 February through May 2027 inclusive', () => {
    expect(['2027-02', '2027-03', '2027-04', '2027-05-31'].map(gitmeidFeePayment)).toEqual([573, 573, 573, 573]);
  });
  it('charges $0 after May 2027', () => {
    expect(['2027-06', '2027-07', '2028-01'].map(gitmeidFeePayment)).toEqual([0, 0, 0]);
  });
});

describe('confirmed January–April debt payments', () => {
  const months = ['2027-01-01', '2027-02-01', '2027-03-01', '2027-04-01'];
  it('removes paid-off Vacation Loan 2306', () => {
    expect(months.map(m => futureDebtPayments(m)?.vacation2306)).toEqual([0, 0, 0, 0]);
  });
  it('removes the fully repaid $1,000 sister loan', () => {
    expect(months.map(m => futureDebtPayments(m)?.sister)).toEqual([0, 0, 0, 0]);
  });
  it('starts $390 student loan payments in January', () => {
    expect(months.map(m => futureDebtPayments(m)?.student)).toEqual([390, 390, 390, 390]);
    expect(futureDebtPayments('2026-12-01')).toBeNull();
  });
  it('preserves the 63% personal and 37% business split on the revised fees', () => {
    for (const [index, month] of months.entries()) {
      const payments = futureDebtPayments(month);
      expect(payments?.betrLinkPersonal).toBe(index === 0 ? 236.25 : 360.99);
      expect(payments?.betrLinkBusiness).toBe(index === 0 ? 138.75 : 212.01);
      expect(Math.round(((payments?.betrLinkPersonal || 0) + (payments?.betrLinkBusiness || 0)) * 100)).toBe(index === 0 ? 37500 : 57300);
    }
    expect(futureDebtPayments('2027-05-01')).toBeNull();
  });
  it('keeps the shared BetrLink split at 63% personal / 37% business', () => {
    expect(BETRLINK_BUSINESS_PCT).toBe(37);
    expect(betrlinkSplit(375)).toEqual({ personal: 236.25, business: 138.75 });
    expect(betrlinkSplit(573)).toEqual({ personal: 360.99, business: 212.01 });
  });
  it('applies Loan 3004 extra payments ($878.77 Jan/Mar, $750 Feb) with March payoff', () => {
    expect(months.map(m => futureDebtPayments(m)?.vacation3004)).toEqual([1107.24, 978.47, 551.73, 0]);
  });
});