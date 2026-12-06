// Geographic opportunity score: averages only factors that are known; missing ones lower confidence, not the score.
export type OpportunityInput = {
  insideZone: boolean | null; milesFromCenter: number | null; zoneRadius: number | null;
  price: number | null; maxPrice: number | null;
  originalPrice: number | null; daysOnMarket: number | null;
  floodScore: number | null; // First Street 1-10, higher = riskier
  safetyIndex: number | null; // 0-100, 50 = same reported rate as benchmark
};
const num = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const clamp = (n: number) => Math.max(0, Math.min(100, n));
export function opportunityScore(i: OpportunityInput) {
  const factors: { key: string; label: string; score: number | null; note: string }[] = [
    { key: 'zone', label: 'Zone fit', score: i.insideZone === null ? null : i.insideZone ? clamp(100 - (num(i.milesFromCenter) && num(i.zoneRadius) && i.zoneRadius > 0 ? (i.milesFromCenter / i.zoneRadius) * 40 : 0)) : 10, note: i.insideZone === null ? 'Location unknown' : i.insideZone ? 'Inside a search zone' : 'Outside every zone' },
    { key: 'price', label: 'Price room', score: num(i.price) && num(i.maxPrice) && i.maxPrice > 0 ? clamp(((i.maxPrice - i.price) / i.maxPrice) * 400 + 40) : null, note: 'Room under your price cap' },
    { key: 'trend', label: 'Price trend', score: num(i.price) && num(i.originalPrice) && i.originalPrice > 0 ? clamp(40 + ((i.originalPrice - i.price) / i.originalPrice) * 600) : null, note: 'Reductions from original list' },
    { key: 'dom', label: 'Days on market', score: num(i.daysOnMarket) ? clamp(20 + i.daysOnMarket) : null, note: 'Longer listings usually mean more leverage' },
    { key: 'flood', label: 'Flood risk', score: num(i.floodScore) ? clamp(110 - i.floodScore * 10) : null, note: 'First Street score when sourced' },
    { key: 'safety', label: 'Reported crime', score: num(i.safetyIndex) ? clamp(i.safetyIndex) : null, note: 'Vs. benchmark area; not a safety prediction' },
  ];
  const known = factors.filter((f) => f.score !== null);
  const score = known.length ? Math.round(known.reduce((a, f) => a + (f.score as number), 0) / known.length) : null;
  const confidence = Math.round((known.length / factors.length) * 100);
  const label = score === null ? 'Not enough data' : score >= 70 ? 'Strong opportunity' : score >= 50 ? 'Fair opportunity' : 'Weak opportunity';
  return { score, confidence, label, factors: factors.map((f) => ({ ...f, score: f.score === null ? null : Math.round(f.score) })) };
}
