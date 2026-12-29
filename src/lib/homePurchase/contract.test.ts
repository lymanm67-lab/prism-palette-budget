import { describe, it, expect } from 'vitest';
import { contractHome, contractSummary, repairIsOpen } from './contract';
import type { Property } from '@/lib/realEstate/engine';

const home = { id: 'h', status: 'Pending Closing', purchasePrice: 217000, marketValue: 233000, originalBalance: 213000, currentBalance: 213000, rate: 6.6, termYears: 30, annualTax: 3635, monthlyInsurance: 228.75, monthlyMI: 95.7, monthlyHoa: 0 } as Property;
const base = { ceiling: 1750, grossMonthly: 5911.67, otherMonthlyDebt: 854, cashToClose: 10755.36, cashAvailable: null, openRepairs: 5, rateLocked: false };

describe('home under contract', () => {
  it('only a pending-closing home counts as under contract', () => {
    expect(contractHome([{ ...home, status: 'Owned' } as Property])).toBeNull();
    expect(contractHome([home])?.id).toBe('h');
    expect(contractHome(undefined)).toBeNull();
  });
  it('uses the confirmed loan and insurance, and measures the ceiling before property tax', () => {
    const s = contractSummary(home, base);
    expect(s.payment).toBe(1987.71);
    expect(s.cappedPayment).toBe(1684.79);
    expect(s.overCeiling).toBe(0);
    expect(contractSummary(home, { ...base, ceiling: 1600 }).overCeiling).toBe(84.79);
    expect(s.equity).toBe(20000);
    expect(s.backEnd).toBe(48.1);
  });
  it('keeps the cash gap unknown until available cash is entered', () => {
    expect(contractSummary(home, base).cashGap).toBeNull();
    expect(contractSummary(home, { ...base, cashAvailable: 6000 }).cashGap).toBe(4755.36);
    expect(contractSummary(home, { ...base, cashAvailable: 12000 }).cashGap).toBe(0);
  });
  it('a repair stays open until it is completed or verified', () => {
    expect([{ status: 'Open' }, { status: 'Agreed' }, {}, { status: 'Completed' }, { status: 'Verified' }].filter(repairIsOpen)).toHaveLength(3);
  });
});
