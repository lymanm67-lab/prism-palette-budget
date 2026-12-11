import { describe, it, expect } from 'vitest';
import { newProject, markVerified, applyEdit, unknownFacts, feasibilitySummary, PROJECT_TYPES } from './feasibility';

describe('renovation feasibility', () => {
  it('offers the five project types and starts each as Needs Verification', () => {
    expect([...PROJECT_TYPES]).toEqual(['Enclosed porch', 'Garage expansion', 'Pergola', 'Hot tub', 'Outdoor kitchen']);
    expect(newProject('a', 'Pergola').status).toBe('NEEDS_VERIFICATION');
  });
  it('refuses to mark verified without a note or document', () => {
    const r = markVerified({ ...newProject('a', 'Hot tub'), verificationNote: '   ' }, '2026-12-11');
    expect(r.error).toBeTruthy();
    expect(r.project.status).toBe('NEEDS_VERIFICATION');
  });
  it('marks verified with a note or a document and keeps an entered date', () => {
    const note = markVerified({ ...newProject('a', 'Pergola'), verificationNote: 'Zoning desk: allowed, 5 ft side setback' }, '2026-12-11');
    expect(note.error).toBeNull();
    expect(note.project).toMatchObject({ status: 'VERIFIED_LOCAL_OFFICE', verifiedOn: '2026-12-11' });
    const doc = markVerified({ ...newProject('b', 'Garage expansion'), document: { path: 'h/x.pdf', name: 'x.pdf' }, verifiedOn: '2026-12-01' }, '2026-12-11');
    expect(doc.project).toMatchObject({ status: 'VERIFIED_LOCAL_OFFICE', verifiedOn: '2026-12-01' });
  });
  it('returns to Needs Verification when the evidence is removed', () => {
    const v = markVerified({ ...newProject('a', 'Pergola'), verificationNote: 'ok' }, '2026-12-11').project;
    expect(applyEdit(v, { easements: 'Utility easement at rear' }).status).toBe('VERIFIED_LOCAL_OFFICE');
    expect(applyEdit(v, { verificationNote: '' }).status).toBe('NEEDS_VERIFICATION');
  });
  it('lists unrecorded facts and counts by status', () => {
    expect(unknownFacts(newProject('a', 'Pergola'))).toEqual(['lot dimensions', 'setbacks', 'easements', 'permit questions', 'source link']);
    expect(unknownFacts({ ...newProject('a', 'Pergola'), lotWidthFt: 60, lotDepthFt: 140, setbackRearFt: 10, easements: 'None recorded', permitQuestions: 'Is a permit needed?', sourceUrl: 'https://x' })).toEqual([]);
    const v = markVerified({ ...newProject('b', 'Hot tub'), verificationNote: 'ok' }, '2026-12-11').project;
    expect(feasibilitySummary([newProject('a', 'Pergola'), v])).toEqual({ total: 2, verified: 1, needsVerification: 1 });
  });
});
