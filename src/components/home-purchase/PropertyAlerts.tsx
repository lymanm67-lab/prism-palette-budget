import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Bell, CheckCircle2, ExternalLink, Loader2, Mail, Plus, Radar, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useHpcSheet } from '@/hooks/use-hpc';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { alertCriteriaFrom, assessAlertListing, DEFAULT_ALERT_SETTINGS, EMPTY_ALERT_RESULTS, EMPTY_ALERT_HISTORY, excludeDismissedListings, hasListingHistory, recordListingHistory, mergeAlertListings, parseRealtorEmail, webListingToAlert, type AlertHistory, type AlertListing, type AlertResults, type AlertSettings } from '@/lib/homePurchase/propertyAlerts';
import type { Criterion } from '@/lib/homePurchase/defaults';

const usd = (value: number | null | undefined) => typeof value === 'number' ? value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }) : 'Unknown';
const dateTime = (value?: string) => value ? new Date(value).toLocaleString() : 'Not yet';

interface Props {
  criteria: Criterion[];
  onAdd: (listing: AlertListing) => boolean;
}

export default function PropertyAlerts({ criteria, onAdd }: Props) {
  const settings = useHpcSheet<AlertSettings>('alertSettings', DEFAULT_ALERT_SETTINGS);
  const results = useHpcSheet<AlertResults>('alertResults', EMPTY_ALERT_RESULTS);
  const history = useHpcSheet<AlertHistory>('alertHistory', EMPTY_ALERT_HISTORY);
  const historyRef = useRef(history.value);
  historyRef.current = history.value;
  const [scanning, setScanning] = useState(false);
  const [emailText, setEmailText] = useState('');
  const [matchesOnly, setMatchesOnly] = useState(false);
  const ensured = useRef(false);
  const rules = useMemo(() => alertCriteriaFrom(criteria), [criteria]);

  useEffect(() => {
    if (!settings.loading && !ensured.current) {
      ensured.current = true;
      settings.setValue((current) => ({ ...DEFAULT_ALERT_SETTINGS, ...current }));
    }
  }, [settings.loading]);

  const assessed = useMemo(() => excludeDismissedListings(results.value.listings, history.value).map((listing) => ({ listing, assessment: assessAlertListing(listing, rules) })), [results.value.listings, history.value, rules]);
  const displayed = matchesOnly ? assessed.filter((item) => item.assessment.isCandidate) : assessed;

  const scanNow = async () => {
    const location = settings.value.location.trim();
    if (!location) { toast.error('Enter a city, state or ZIP first.'); return; }
    setScanning(true);
    try {
      const { data, error } = await supabase.functions.invoke('home-listings-search', {
        body: { location, maxPrice: rules.maxPrice, beds: rules.minBeds, baths: rules.minBaths, minSqft: rules.minSqft, needsGarage: rules.minParking > 0, primaryHomeOnly: true },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      const at = new Date().toISOString();
      const web = (data?.listings ?? []).map((item: Record<string, unknown>) => webListingToAlert(item, at)).filter(Boolean) as AlertListing[];
      results.setValue((previous) => {
        const emails = previous.listings.filter((listing) => listing.sources.includes('Realtor email'));
        const listings = excludeDismissedListings(mergeAlertListings(emails, web), historyRef.current);
        const candidates = listings.filter((listing) => assessAlertListing(listing, rules).isCandidate).length;
        return {
          listings, lastRunAt: at, sourceUrls: data?.sourceUrls ?? {},
          runs: [{ at, source: 'manual-web' as const, found: web.length, candidates, message: data?.counts ? `${data.counts.merged} unique public listings` : undefined }, ...previous.runs].slice(0, 12),
        };
      });
      toast.success(web.length ? `Found ${web.length} public listings.` : 'No public listings were returned. Try widening the criteria or check again tomorrow.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The property scan failed.');
    } finally {
      setScanning(false);
    }
  };

  const importEmail = () => {
    if (!emailText.trim()) { toast.error('Paste a realtor alert email first.'); return; }
    const at = new Date().toISOString();
    const parsed = parseRealtorEmail(emailText, at);
    if (!parsed.listings.length) {
      toast.error('No complete listings found. Include each address, price and listing link from the email.');
      return;
    }
    results.setValue((previous) => {
      const listings = excludeDismissedListings(mergeAlertListings(previous.listings, parsed.listings), historyRef.current);
      const candidates = listings.filter((listing) => assessAlertListing(listing, rules).isCandidate).length;
      return {
        ...previous, listings,
        runs: [{ at, source: 'realtor-email' as const, found: parsed.listings.length, candidates, message: parsed.skipped ? `${parsed.skipped} incomplete links skipped` : undefined }, ...previous.runs].slice(0, 12),
      };
    });
    setEmailText('');
    const kept = excludeDismissedListings(parsed.listings, historyRef.current).length;
    const dismissed = parsed.listings.length - kept;
    toast.success(kept
      ? `Imported ${kept} realtor listing${kept === 1 ? '' : 's'}${dismissed ? `; ${dismissed} previously deleted skipped` : ''}${parsed.skipped ? `; ${parsed.skipped} incomplete links skipped` : ''}.`
      : 'Previously deleted homes skipped. No listings added.');
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="border-border/50 bg-card/70">
          <CardHeader><CardTitle className="flex items-center gap-2 text-lg"><Radar className="h-5 w-5 text-prism-teal" />Daily public-listing scan</CardTitle>
            <p className="text-sm text-muted-foreground">Checks Redfin, Realtor.com and Homes.com once daily at 8:00 a.m. Eastern. Public sites can block or omit listings, so an empty scan is not proof that nothing is available.</p>
          </CardHeader>
          <CardContent className="space-y-3">
            <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={settings.value.enabled} onChange={(event) => settings.setValue((value) => ({ ...value, enabled: event.target.checked }))} />Daily scan enabled</label>
            <div><Label htmlFor="alert-location">Search location</Label><Input id="alert-location" value={settings.value.location} onChange={(event) => settings.setValue((value) => ({ ...value, location: event.target.value }))} placeholder="Akron, OH" /></div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              <Badge variant="outline">Single-family primary home</Badge><Badge variant="outline">Move-in ready</Badge><Badge variant="outline">Up to {usd(rules.maxPrice)}</Badge><Badge variant="outline">{rules.minBeds}+ beds</Badge><Badge variant="outline">{rules.minBaths}+ baths</Badge><Badge variant="outline">{rules.minSqft.toLocaleString()}+ sq ft</Badge><Badge variant="outline">{rules.minParking}+ covered parking</Badge>
              <Link to="/home-purchase/guardrails" className="text-prism-amber underline">Edit property requirements</Link>
            </div>
            <Button onClick={scanNow} disabled={scanning || history.loading}>{scanning ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Radar className="mr-2 h-4 w-4" />}{scanning ? 'Scanning public listings…' : 'Scan now'}</Button>
            <p className="text-xs text-muted-foreground">Last web scan: {dateTime(results.value.lastRunAt)}</p>
          </CardContent>
        </Card>

        <Card className="border-border/50 bg-card/70">
          <CardHeader><CardTitle className="flex items-center gap-2 text-lg"><Mail className="h-5 w-5 text-prism-amber" />Realtor email alerts</CardTitle>
            <p className="text-sm text-muted-foreground">Ask your realtor to send listing alerts, then paste the full email here. The app reads addresses, prices, room counts and listing links without reading your email account.</p>
          </CardHeader>
          <CardContent className="space-y-3">
            <Label htmlFor="realtor-email">Paste a realtor alert</Label>
            <textarea id="realtor-email" className="min-h-36 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={emailText} onChange={(event) => setEmailText(event.target.value)} placeholder="Include the property address, price and https:// listing link for each home…" />
            <Button variant="outline" onClick={importEmail} disabled={history.loading}><Mail className="mr-2 h-4 w-4" />Read alert & add listings</Button>
          </CardContent>
        </Card>
      </div>

      <Card className="border-border/50 bg-card/70">
        <CardHeader><div className="flex flex-wrap items-center justify-between gap-3"><div><CardTitle className="flex items-center gap-2 text-lg"><Bell className="h-5 w-5 text-prism-teal" />Property alert inbox</CardTitle><p className="text-sm text-muted-foreground">Move-in-ready single-family homes for your primary residence. Multifamily, known fixer-uppers and tenant-occupied investment listings are not matches. Unconfirmed type or condition needs verification.</p></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={matchesOnly} onChange={(event) => setMatchesOnly(event.target.checked)} />Candidates only</label></div>
        </CardHeader>
        <CardContent className="space-y-3">
          {!displayed.length && <div className="rounded-lg border border-dashed border-border/60 p-6 text-center"><p className="font-medium">No {matchesOnly ? 'candidate ' : ''}listings yet</p><p className="mt-1 text-sm text-muted-foreground">Run a web scan or paste a realtor alert above.</p></div>}
          {displayed.map(({ listing, assessment }) => (
            <article key={listing.id} className="rounded-lg border border-border/50 bg-background/40 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{listing.address}</h3><Badge variant={assessment.isCandidate ? 'default' : 'destructive'}>{assessment.isCandidate ? 'Possible match' : 'Rule conflict'}</Badge>{hasListingHistory(listing, history.value.viewed) && <Badge variant="outline">Already viewed</Badge>}{listing.zoneName && <Badge variant="secondary">{listing.zoneName}</Badge>}</div>
                  <p className="mt-1 text-lg font-bold text-prism-amber">{usd(listing.price)}</p>
                  <p className="text-sm text-muted-foreground">{listing.beds ?? '?'} beds · {listing.baths ?? '?'} baths · {listing.sqft?.toLocaleString() ?? '?'} sq ft · {listing.coveredParking ?? '?'} covered parking</p>
                  <p className="mt-1 text-xs text-muted-foreground">{listing.sources.join(' + ')} · Last seen {dateTime(listing.lastSeen)}</p></div>
                <div className="flex shrink-0 flex-wrap gap-2"><Button size="sm" variant="outline" asChild><a href={listing.url} target="_blank" rel="noreferrer" onClick={() => history.setValue((value) => recordListingHistory(value, listing, 'viewed'))}>Open listing<ExternalLink className="ml-1 h-3.5 w-3.5" /></a></Button>
                  <Button size="sm" onClick={() => toast.success(onAdd(listing) ? 'Added to Property Tracker.' : 'Already in Property Tracker.')}><Plus className="mr-1 h-4 w-4" />Add to tracker</Button>
                  <Button size="sm" variant="ghost" disabled={history.loading} aria-label={`Remove ${listing.address}`} onClick={() => history.setValue((value) => recordListingHistory(value, listing, 'dismissed'))}><Trash2 className="h-4 w-4" /></Button></div>
              </div>
              {assessment.failures.length > 0 && <div className="mt-3 flex items-start gap-2 text-sm text-destructive"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{assessment.failures.join(' · ')}</span></div>}
              {assessment.unknown.length > 0 && <p className="mt-2 text-xs text-amber-500">Verify: {assessment.unknown.join(', ')}</p>}
              {assessment.isCandidate && !assessment.failures.length && <p className="mt-2 flex items-center gap-1 text-xs text-emerald-500"><CheckCircle2 className="h-3.5 w-3.5" />No conflict with the known home requirements; condition still needs inspection.</p>}
            </article>
          ))}
        </CardContent>
      </Card>

      {results.value.runs.length > 0 && <Card className="border-border/50 bg-card/70"><CardHeader><CardTitle className="text-base">Recent scan activity</CardTitle></CardHeader><CardContent><div className="space-y-1 text-sm">{results.value.runs.map((run, index) => <div key={`${run.at}-${index}`} className="flex flex-wrap justify-between gap-2 border-b border-border/30 py-2 last:border-0"><span>{dateTime(run.at)} · {run.source === 'realtor-email' ? 'Realtor email' : run.source === 'manual-web' ? 'Manual web scan' : 'Daily web scan'}</span><span className="text-muted-foreground">{run.found} found · {run.candidates} candidates {run.message ? `· ${run.message}` : ''}</span></div>)}</div></CardContent></Card>}
    </div>
  );
}
