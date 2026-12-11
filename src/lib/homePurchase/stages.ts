// Home Purchase journey: four stages, each owning a short list of sections (route keys unchanged).
export type StageKey = 'prepare' | 'find' | 'evaluate' | 'buy';
export const STAGES: { key: StageKey; label: string; intro: string; sections: [string, string][] }[] = [
  { key: 'prepare', label: 'Prepare', intro: 'Know your numbers before you shop.', sections: [['command', 'Command Center'], ['guardrails', 'Guardrails'], ['readiness', 'Readiness'], ['mortgage', 'Mortgage Lab'], ['lenders', 'Lenders'], ['cash', 'Cash-to-Close'], ['education', 'Education']] },
  { key: 'find', label: 'Find & Compare', intro: 'Search your zones and line homes up side by side.', sections: [['finder', 'Home Finder'], ['zones', 'Search Zones & Map'], ['tracker', 'Tracker'], ['alerts', 'Alerts'], ['comparison', 'Comparison'], ['neighborhoods', 'Neighborhoods']] },
  { key: 'evaluate', label: 'Evaluate', intro: 'Dig into one home and decide if it is worth an offer.', sections: [['intelligence', 'Property Intelligence'], ['opportunity', 'Opportunity Score'], ['scorecard', 'Scorecard'], ['valuation', 'Valuation & Comps'], ['visit', 'On-site Visit'], ['inspections', 'Inspections'], ['expansion', 'Expansion']] },
  { key: 'buy', label: 'Buy & Own', intro: 'Offer, negotiate, close and settle in.', sections: [['offer', 'Offer'], ['negotiation', 'Negotiation'], ['closing', 'Closing Checklist'], ['documents', 'Documents'], ['reports', 'Report Center'], ['post', 'Post-Purchase']] },
];
export const ALL_SECTIONS = STAGES.flatMap((s) => s.sections.map(([k]) => k));
export function stageOf(section: string): StageKey {
  return STAGES.find((s) => s.sections.some(([k]) => k === section))?.key ?? 'prepare';
}
export function sectionLabel(section: string) {
  return STAGES.flatMap((s) => s.sections).find(([k]) => k === section)?.[1] ?? section;
}
