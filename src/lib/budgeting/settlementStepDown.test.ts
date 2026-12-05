import { describe, expect, it } from 'vitest';
import { buildSettlementPlan } from './settlementStepDown';

describe('Gitmeid fees in cash-flow projections', () => {
  it('uses $375 through January and $573 February–May, then $0', () => {
    const plan = buildSettlementPlan('2026-12');
    expect(plan.months.filter(m => m.month >= '2026-12').map(m => m.regularPayment)).toEqual([375, 375, 573, 573, 573, 573, 0]);
  });
  it('does not add an extra fee reserve on top of monthly program fees', () => {
    const plan = buildSettlementPlan('2027-02');
    expect(plan.reserveTarget).toBe(0);
    expect(plan.current.reserveContribution).toBe(0);
    expect(plan.current.feesDue).toBe(0);
    expect(plan.current.netRedirectable).toBe(-75);
  });
  it('keeps fees active through May and completes them in June', () => {
    expect(buildSettlementPlan('2027-05').current.settlementFullyComplete).toBe(false);
    expect(buildSettlementPlan('2027-06').current.settlementFullyComplete).toBe(true);
    expect(buildSettlementPlan('2027-06').current.regularPayment).toBe(0);
  });
});