import { describe, it, expect } from 'vitest';
import { redactForReport, hermesRows, toCsv } from './reports';

describe('report redaction', () => {
  it('shareable reports drop offer limits and personal finances', () => {
    const r = redactForReport({ address: '1 Main', askingPrice: 180000, offerPrice: 170000, grossMonthly: 7000, notes: 'private' }, 'shareable');
    expect(r).toEqual({ address: '1 Main', askingPrice: 180000 });
  });
  it('confidential reports keep everything', () => {
    expect(redactForReport({ offerPrice: 1 }, 'confidential')).toEqual({ offerPrice: 1 });
  });
  it('Hermes export keeps only listing fields and escapes commas', () => {
    const rows = hermesRows([{ address: '1 Main St, Akron', offerPrice: 5, askingPrice: 1 }]);
    expect(rows[0]).not.toHaveProperty('offerPrice');
    expect(toCsv(rows).split('\n')[1].startsWith('"1 Main St, Akron"')).toBe(true);
  });
});
