import 'leaflet/dist/leaflet.css';
import { useState } from 'react';
import { MapContainer, TileLayer, Circle, CircleMarker, Popup } from 'react-leaflet';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Loader2, MapPin } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { zoneFit, type Zone } from '@/lib/homePurchase/geo';
import type { Row } from './RecordTable';

const COLORS = ['#14b8a6', '#f97316', '#6366f1', '#eab308', '#ec4899'];

export default function ZonesMap({ zones, setZones, properties, onUpdate }: { zones: Zone[]; setZones: (fn: (z: Zone[]) => Zone[]) => void; properties: Row[]; onUpdate: (id: string, patch: Partial<Row>) => void }) {
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const located = properties.filter((p) => typeof p.lat === 'number' && typeof p.lng === 'number');
  const missing = properties.filter((p) => !located.includes(p) && p.address);
  const locate = async () => {
    setBusy(true); setMsg(''); let found = 0;
    for (const p of missing.slice(0, 10)) {
      const { data } = await supabase.functions.invoke('home-property-intelligence', { body: { address: [p.address, p.city].filter(Boolean).join(', '), geocodeOnly: true } });
      if (typeof data?.lat === 'number') { onUpdate(p.id, { lat: data.lat, lng: data.lng }); found++; }
    }
    setBusy(false); setMsg(`Located ${found} of ${Math.min(missing.length, 10)} homes. Homes without a match stay off the map.`);
  };
  const set = (id: string, patch: Partial<Zone>) => setZones((zs) => zs.map((z) => (z.id === id ? { ...z, ...patch } : z)));
  return (
    <div className="space-y-4">
      <Card className="border-border/50 bg-card/70 backdrop-blur overflow-hidden">
        <CardHeader className="pb-2 flex-row flex-wrap items-center justify-between gap-2"><CardTitle className="text-lg">Search zones map</CardTitle>
          {missing.length > 0 && <Button size="sm" variant="outline" disabled={busy} onClick={() => void locate()}>{busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <MapPin className="h-4 w-4 mr-1" />}Place {missing.length} home(s) on map</Button>}
        </CardHeader>
        <CardContent>
          {msg && <p role="status" className="mb-2 text-xs text-muted-foreground">{msg}</p>}
          <div className="h-[420px] rounded-lg overflow-hidden border border-border/50">
            <MapContainer center={[41.03, -81.52]} zoom={9} scrollWheelZoom className="h-full w-full">
              <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
              {zones.filter((z) => z.active).map((z, i) => <Circle key={z.id} center={[z.lat, z.lng]} radius={z.radiusMiles * 1609.34} pathOptions={{ color: COLORS[i % 5], fillOpacity: 0.06 }}><Popup>{z.name} · {z.radiusMiles} mi</Popup></Circle>)}
              {located.map((p) => { const f = zoneFit(p, zones); return <CircleMarker key={p.id} center={[p.lat, p.lng]} radius={7} pathOptions={{ color: f.inside ? '#14b8a6' : '#ef4444', fillOpacity: 0.9 }}><Popup><b>{p.nickname || p.address}</b><br />{f.zone ? `${f.miles} mi from ${f.zone.name} center` : ''}</Popup></CircleMarker>; })}
            </MapContainer>
          </div>
        </CardContent>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="border-border/50 bg-card/70"><CardHeader className="pb-2"><CardTitle className="text-base">Your zones</CardTitle></CardHeader><CardContent className="space-y-2">
          {zones.map((z, i) => <div key={z.id} className="grid grid-cols-[auto_1fr_5rem_8rem] items-center gap-2 text-sm">
            <input type="checkbox" aria-label={`Search ${z.name}`} checked={z.active} onChange={(e) => set(z.id, { active: e.target.checked })} />
            <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS[i % 5] }} />{z.name}</span>
            <Input aria-label={`${z.name} radius miles`} type="number" min={1} max={60} value={z.radiusMiles} onChange={(e) => set(z.id, { radiusMiles: Math.max(1, +e.target.value || 1) })} />
            <Input aria-label={`${z.name} search location`} value={z.searchLocation} onChange={(e) => set(z.id, { searchLocation: e.target.value })} />
          </div>)}
          <p className="text-[11px] text-muted-foreground">Active zones are searched in the daily property scan.</p>
        </CardContent></Card>
        <Card className="border-border/50 bg-card/70"><CardHeader className="pb-2"><CardTitle className="text-base">Homes by zone</CardTitle></CardHeader><CardContent className="space-y-1 text-sm">
          {properties.length === 0 && <p className="text-muted-foreground">No tracked homes yet.</p>}
          {properties.map((p) => { const f = zoneFit(p, zones); return <div key={p.id} className="flex items-center gap-2 border-b border-border/30 py-1">
            <span className="truncate">{p.nickname || p.address || 'Unnamed'}</span>
            <span className="ml-auto text-xs text-muted-foreground">{f.miles === null ? 'Location unknown' : `${f.miles} mi · ${f.zone?.name}`}</span>
            {f.inside !== null && <Badge className={f.inside ? 'bg-emerald-600' : 'bg-red-600'}>{f.inside ? 'In zone' : 'Outside'}</Badge>}
          </div>; })}
        </CardContent></Card>
      </div>
    </div>
  );
}
