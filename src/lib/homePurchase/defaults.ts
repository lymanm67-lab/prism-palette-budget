// Starting values for Lyman's household (editable in Housing Guardrails). Unknown = null.
export const DEFAULT_GUARDRAILS = {
  grossMonthly: 5911.67, grossAnnual: 70940.04, netMonthly: 4363.52, rent: 1100,
  preferredMortgage: 1500, ceilingMortgage: 1750,
  preapproval: 215000, lender: 'Neighbors Bank', preapprovalDate: '2026-12-04', preapprovalExpires: '2027-12-04',
  quotedRate: 7, consumerScores: '711, 703, 685', lenderEquifax: 688, qualifyingScore: 703, targetScore: 740,
  studentLoan: 390, otherMonthlyDebt: 390, raisePct: 3, raiseMonth: 'July',
  fundPreferred: 30000, fundMinimum: 25000, fundCurrent: null as number | null,
  emergencyTarget: 10000, repairReserve: 5000, targetClosing: '2027-10-31',
  downPct: 3.5, termYears: 30, upfrontMiPct: 1.75, annualMiPct: 0.55, monthlyInsurance: 125, taxRatePct: 1.6,
  scoreThreshold: 85,
};
export type Guardrails = typeof DEFAULT_GUARDRAILS;

export interface Criterion { key: string; label: string; mandatory: boolean; enabled: boolean; value: string }
export const DEFAULT_CRITERIA: Criterion[] = [
  { key: 'maxPrice', label: 'Maximum listing price ($)', mandatory: true, enabled: true, value: '199999' },
  { key: 'negotiated', label: 'Preferred negotiated price', mandatory: false, enabled: true, value: '$150,000–$185,000' },
  { key: 'type', label: 'Property type', mandatory: true, enabled: true, value: 'Single-family residence' },
  { key: 'minSqft', label: 'Minimum living space (sq ft)', mandatory: false, enabled: true, value: '1700' },
  { key: 'idealSqft', label: 'Ideal living space', mandatory: false, enabled: true, value: '2,500–3,500 sq ft' },
  { key: 'beds', label: 'Bedrooms', mandatory: false, enabled: true, value: '4+' },
  { key: 'baths', label: 'Bathrooms', mandatory: false, enabled: true, value: '2+' },
  { key: 'parking', label: 'Covered parking for 2+ vehicles', mandatory: true, enabled: true, value: '2' },
  { key: 'garage3', label: 'Preferred garage capacity', mandatory: false, enabled: true, value: '3 vehicles' },
  { key: 'yard', label: 'Substantial usable yard for expansion', mandatory: true, enabled: true, value: 'Required' },
  { key: 'lot', label: 'Preferred lot size (acres)', mandatory: false, enabled: true, value: '0.25+ (ideal 0.50–1.00+)' },
  { key: 'basement', label: 'Basement or split-level', mandatory: false, enabled: true, value: 'Preferred' },
  { key: 'office', label: 'Office / workshop / podcast studio potential', mandatory: false, enabled: true, value: 'Preferred' },
  { key: 'moveIn', label: 'Move-in-ready condition', mandatory: false, enabled: true, value: 'Preferred' },
  { key: 'tax', label: 'Annual property taxes below ($)', mandatory: false, enabled: true, value: '2000' },
  { key: 'hoa', label: 'No HOA', mandatory: false, enabled: true, value: 'Preferred' },
  { key: 'expansion', label: 'Expansion feasibility required', mandatory: true, enabled: false, value: 'If expansion is a goal' },
];

export const PIPELINE = ['Discovered', 'Researching', 'Shortlisted', 'Tour scheduled', 'Viewed', 'Financial analysis', 'Offer preparation', 'Offer submitted', 'Counteroffer received', 'Under contract', 'Inspection', 'Appraisal', 'Final underwriting', 'Closing scheduled', 'Purchased', 'Rejected', 'Archived'];

export const REJECT_REASONS = ['Exceeds mortgage ceiling', 'Insufficient garage capacity', 'Insufficient yard space', 'Excessive repairs', 'Unacceptable location', 'Overpriced', 'Insurance concerns', 'Structural concerns', 'Expansion restrictions', 'Seller unwilling to negotiate'];

export const DEFAULT_COSTS: { name: string; timing: 'before' | 'closing' | 'post' | 'reserve'; credit?: boolean }[] = [
  ...['Earnest money deposit', 'General home inspection', 'Structural engineer inspection', 'Sewer scope', 'Radon testing', 'Pest inspection', 'Appraisal', 'Boundary survey'].map((name) => ({ name, timing: 'before' as const })),
  ...['Down payment', 'Loan origination', 'Underwriting', 'Processing fees', 'Discount points', 'Title search', 'Title insurance', 'Settlement fees', 'Attorney fees', 'Recording fees', 'Prepaid homeowners insurance', 'Prepaid mortgage interest', 'Property tax escrow', 'Insurance escrow', 'Buyer agent compensation'].map((name) => ({ name, timing: 'closing' as const })),
  ...['Seller credits', 'Lender credits', 'Down payment assistance'].map((name) => ({ name, timing: 'closing' as const, credit: true })),
  ...['Moving expenses', 'Utility deposits', 'Lock replacement', 'Immediate repairs', 'Furnishings'].map((name) => ({ name, timing: 'post' as const })),
  ...['Emergency reserve', 'Home maintenance reserve'].map((name) => ({ name, timing: 'reserve' as const })),
];

export const CLOSING_STEPS = ['Offer acceptance', 'Earnest money due', 'Inspection period', 'Inspection response deadline', 'Financing application', 'Appraisal ordered', 'Appraisal completed', 'Title review', 'Insurance confirmed', 'Repairs completed', 'Final underwriting', 'Closing Disclosure received', 'Final walkthrough', 'Funds verified', 'Closing appointment', 'Possession date', 'Utility activation'];

export const EDUCATION_SESSIONS = [
  { title: 'Session 1: Financial goals', points: ['Write your 1-, 5- and 10-year housing goals', 'Confirm your $1,500 preferred and $1,750 ceiling payment', 'List what the home must do for your family and business'] },
  { title: 'Session 2: Money management', points: ['Track four weeks of actual spending (from your Budget vs Actual page)', 'Compare actual spending to planned budget', 'Set your home purchasing fund monthly deposit'] },
  { title: 'Session 3: Credit and mortgage shopping', points: ['Pull tri-merge mortgage scores — lenders use the middle score', 'Request Loan Estimates from at least three lenders on the same day', 'Compare APR, points and lender credits, not just rate'] },
  { title: 'Session 4: Mortgage process', points: ['Preapproval is not final approval; the rate is not locked until you lock it', 'Know your inspection, financing and appraisal contingency dates', 'Review the Closing Disclosure 3 days before closing'] },
];
