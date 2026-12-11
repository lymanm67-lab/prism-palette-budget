// Renovation feasibility: whether a project is allowed on the lot. Deliberately holds no cost or resale-value fields.
export const PROJECT_TYPES = ['Enclosed porch', 'Garage expansion', 'Pergola', 'Hot tub', 'Outdoor kitchen'] as const;
export type FeasibilityStatus = 'NEEDS_VERIFICATION' | 'VERIFIED_LOCAL_OFFICE';
export const STATUS_LABEL: Record<FeasibilityStatus, string> = { NEEDS_VERIFICATION: 'Needs Verification', VERIFIED_LOCAL_OFFICE: 'Verified With Local Office' };

export interface FeasibilityProject {
  id: string; type: string; status: FeasibilityStatus;
  lotWidthFt?: number | null; lotDepthFt?: number | null;
  setbackFrontFt?: number | null; setbackSideFt?: number | null; setbackRearFt?: number | null; setbackNotes?: string | null;
  easements?: string | null; permitQuestions?: string | null; sourceUrl?: string | null;
  verifiedOn?: string | null; verificationNote?: string | null;
  document?: { path: string; name: string } | null;
}

export const newProject = (id: string, type: string): FeasibilityProject => ({ id, type, status: 'NEEDS_VERIFICATION' });

/** A verification needs evidence: a written note or an attached document. */
export const hasSupport = (p: FeasibilityProject) => !!p.document?.path || !!p.verificationNote?.trim();

/** Marks a project verified only when evidence exists; fills the verification date with today only when it is blank. */
export function markVerified(p: FeasibilityProject, today: string): { project: FeasibilityProject; error: string | null } {
  if (!hasSupport(p)) return { project: p, error: 'Add a note or attach the supporting document before marking this verified.' };
  return { project: { ...p, status: 'VERIFIED_LOCAL_OFFICE', verifiedOn: p.verifiedOn || today }, error: null };
}

/** Applies an edit; a verified project that loses its evidence goes back to Needs Verification. */
export function applyEdit(p: FeasibilityProject, patch: Partial<FeasibilityProject>): FeasibilityProject {
  const next = { ...p, ...patch };
  return next.status === 'VERIFIED_LOCAL_OFFICE' && !hasSupport(next) ? { ...next, status: 'NEEDS_VERIFICATION' } : next;
}

const blank = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && !v.trim());
/** Facts still not recorded for a project. */
export function unknownFacts(p: FeasibilityProject): string[] {
  const out: string[] = [];
  if (blank(p.lotWidthFt) || blank(p.lotDepthFt)) out.push('lot dimensions');
  if (blank(p.setbackFrontFt) && blank(p.setbackSideFt) && blank(p.setbackRearFt) && blank(p.setbackNotes)) out.push('setbacks');
  if (blank(p.easements)) out.push('easements');
  if (blank(p.permitQuestions)) out.push('permit questions');
  if (blank(p.sourceUrl)) out.push('source link');
  return out;
}

export function feasibilitySummary(list: FeasibilityProject[]) {
  const verified = list.filter((p) => p.status === 'VERIFIED_LOCAL_OFFICE').length;
  return { total: list.length, verified, needsVerification: list.length - verified };
}
