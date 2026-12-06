export type Zone = { id: string; name: string; lat: number; lng: number; radiusMiles: number; searchLocation: string; active: boolean };
export const DEFAULT_ZONES: Zone[] = [
  { id: 'west-akron', name: 'West Akron', lat: 41.1048, lng: -81.5730, radiusMiles: 10, searchLocation: 'Fairlawn, OH', active: true },
  { id: 'downtown-akron', name: 'Downtown Akron', lat: 41.0814, lng: -81.5190, radiusMiles: 30, searchLocation: 'Akron, OH', active: true },
  { id: 'canton', name: 'Canton / North Canton', lat: 40.8756, lng: -81.4023, radiusMiles: 10, searchLocation: 'North Canton, OH', active: true },
  { id: 'barberton', name: 'Barberton / Norton', lat: 41.0128, lng: -81.6051, radiusMiles: 10, searchLocation: 'Barberton, OH', active: true },
  { id: 'portage-lakes', name: 'Portage Lakes / New Franklin', lat: 40.9790, lng: -81.5390, radiusMiles: 10, searchLocation: 'New Franklin, OH', active: true },
];
const hasCoords = (p: { lat?: unknown; lng?: unknown }) => typeof p.lat === 'number' && typeof p.lng === 'number' && Number.isFinite(p.lat) && Number.isFinite(p.lng);
/** Great-circle distance in miles. */
export function haversineMiles(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/** Nearest active zone containing the home, or null; unknown location returns null distance. */
export function zoneFit(home: Record<string, any>, zones: Zone[]) {
  if (!hasCoords(home)) return { zone: null as Zone | null, miles: null as number | null, inside: null as boolean | null };
  const p = home as { lat: number; lng: number };
  const ranked = zones.filter((z) => z.active).map((z) => ({ z, miles: haversineMiles(p, z) })).sort((x, y) => x.miles / x.z.radiusMiles - y.miles / y.z.radiusMiles);
  const best = ranked.find((r) => r.miles <= r.z.radiusMiles) ?? ranked[0];
  if (!best) return { zone: null, miles: null, inside: null };
  return { zone: best.z, miles: Math.round(best.miles * 10) / 10, inside: best.miles <= best.z.radiusMiles };
}
