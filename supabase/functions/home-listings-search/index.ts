import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { EMPTY_ALERT_HISTORY, excludeDismissedListings } from "../_shared/property-alert-history.ts";

const responseHeaders = {
  ...corsHeaders,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};
const FIRECRAWL_V2 = "https://api.firecrawl.dev/v2";

const filtersSchema = z.object({
  location: z.string().trim().min(2).max(120),
  minPrice: z.number().nonnegative().max(10000000).optional(),
  maxPrice: z.number().positive().max(10000000).optional(),
  beds: z.number().int().min(0).max(20).optional(),
  baths: z.number().min(0).max(20).optional(),
  minSqft: z.number().int().min(0).max(100000).optional(),
  style: z.string().max(80).optional(),
  needsGarage: z.boolean().optional(),
  needsBasement: z.boolean().optional(),
  primaryHomeOnly: z.boolean().optional(),
});
const requestSchema = z.union([z.object({ scheduled: z.literal(true) }), filtersSchema]);
type Filters = z.infer<typeof filtersSchema>;
type Source = "redfin" | "realtor" | "homes";

interface RawListing {
  address: string;
  price: number;
  beds?: number;
  baths?: number;
  sqft?: number;
  coveredParking?: number;
  lotAcres?: number;
  style?: string;
  propertyType?: string;
  condition?: string;
  description?: string;
  url: string;
}
interface Listing extends RawListing { source: Source; sources?: Source[] }

const slug = (value: string) => encodeURIComponent(value.trim());
const slugDash = (value: string) => value.trim().toLowerCase().replace(/,/g, "").replace(/\s+/g, "-");

function buildRedfinUrl(filters: Filters) {
  const parts: string[] = filters.primaryHomeOnly ? ['property-type=house'] : [];
  if (filters.minPrice) parts.push(`min-price=${Math.round(filters.minPrice / 1000)}k`);
  if (filters.maxPrice) parts.push(`max-price=${Math.round(filters.maxPrice / 1000)}k`);
  if (filters.beds) parts.push(`min-beds=${filters.beds}`);
  if (filters.baths) parts.push(`min-baths=${filters.baths}`);
  if (filters.minSqft) parts.push(`min-sqft=${filters.minSqft}-sqft`);
  if (filters.needsGarage) parts.push("has-garage");
  if (filters.needsBasement) parts.push("has-basement");
  return `https://www.redfin.com/search/${slug(filters.location)}${parts.length ? `/filter/${parts.join(",")}` : ""}`;
}
function buildRealtorUrl(filters: Filters) {
  const parts = [`https://www.realtor.com/realestateandhomes-search/${slugDash(filters.location)}`];
  if (filters.beds) parts.push(`beds-${filters.beds}`);
  if (filters.baths) parts.push(`baths-${filters.baths}`);
  if (filters.minPrice || filters.maxPrice) parts.push(`price-${filters.minPrice ?? "na"}-${filters.maxPrice ?? "na"}`);
  if (filters.minSqft) parts.push(`sqft-${filters.minSqft}`);
  if (filters.primaryHomeOnly) parts.push('type-single-family-home');
  return parts.join("/");
}
function buildHomesUrl(filters: Filters) {
  const query = new URLSearchParams();
  if (filters.minPrice) query.set("min_price", String(filters.minPrice));
  if (filters.maxPrice) query.set("max_price", String(filters.maxPrice));
  if (filters.beds) query.set("min_beds", String(filters.beds));
  if (filters.baths) query.set("min_baths", String(filters.baths));
  if (filters.minSqft) query.set("min_sqft", String(filters.minSqft));
  const suffix = query.toString();
  return `https://www.homes.com/${slugDash(filters.location)}/homes-for-sale/${suffix ? `?${suffix}` : ""}`;
}

const listingSchema = {
  type: "object",
  properties: {
    listings: {
      type: "array",
      items: {
        type: "object",
        properties: {
          address: { type: "string" }, price: { type: "number" }, beds: { type: "number" }, baths: { type: "number" },
          sqft: { type: "number" }, coveredParking: { type: "number" }, lotAcres: { type: "number" },
          style: { type: "string" }, url: { type: "string" },
          propertyType: { type: "string" }, condition: { type: "string" }, description: { type: "string" },
        },
        required: ["address", "price", "url"],
      },
    },
  },
  required: ["listings"],
};

const optionalNumber = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : undefined;
};

async function scrapeSource(source: Source, url: string, origin: string, apiKey: string, primaryHomeOnly = false): Promise<Listing[]> {
  try {
    const response = await fetch(`${FIRECRAWL_V2}/scrape`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        url, onlyMainContent: true, waitFor: 1500,
        formats: [{
          type: "json",
          prompt: "Extract up to 20 active home listings from this real estate search page. For each: full address, price as a number, beds, baths, sqft, coveredParking (garage plus carport spaces only when explicitly stated), lotAcres, style, propertyType, condition, description with any repair or occupancy warnings, and the full listing URL. Leave unavailable fields null; never invent values or infer move-in readiness from photographs." + (primaryHomeOnly ? " Seek move-in-ready single-family primary residences, NOT investment properties. Exclude explicitly multifamily, condos, townhouses, fixer-uppers, investor specials and tenant-occupied properties. Unknown condition must remain unknown, not marked ready." : ""),
          schema: listingSchema,
        }],
      }),
    });
    const body = await response.json();
    if (!response.ok) {
      console.error(`[${source}] Firecrawl error`, response.status, body?.error ?? body);
      return [];
    }
    const raw = (body?.data?.json?.listings ?? body?.json?.listings ?? []) as RawListing[];
    return raw.filter((listing) => listing && optionalNumber(listing.price) && listing.address && listing.url).map((listing) => ({
      address: String(listing.address).trim(), price: Number(listing.price),
      beds: optionalNumber(listing.beds), baths: optionalNumber(listing.baths), sqft: optionalNumber(listing.sqft),
      coveredParking: optionalNumber(listing.coveredParking), lotAcres: optionalNumber(listing.lotAcres),
      style: listing.style ? String(listing.style) : undefined,
      propertyType: listing.propertyType ? String(listing.propertyType) : undefined,
      condition: listing.condition ? String(listing.condition) : undefined,
      description: listing.description ? String(listing.description) : undefined,
      url: String(listing.url).startsWith("http") ? String(listing.url) : `${origin}${listing.url}`, source,
    }));
  } catch (error) {
    console.error(`[${source}] scrape failed`, error);
    return [];
  }
}

function normalizeAddress(address: string) {
  return address.toLowerCase().replace(/[.,#]/g, "")
    .replace(/\b(street|st|road|rd|avenue|ave|drive|dr|lane|ln|boulevard|blvd|court|ct|place|pl|way|terrace|ter)\b/g, "")
    .replace(/\s+/g, " ").trim();
}
function mergeAndDedupe(all: Listing[]) {
  const byKey = new Map<string, Listing>();
  for (const listing of all) {
    const key = normalizeAddress(listing.address);
    if (!key) continue;
    const existing = byKey.get(key);
    if (!existing) byKey.set(key, { ...listing, sources: [listing.source] });
    else {
      const sources = Array.from(new Set([...(existing.sources ?? [existing.source]), listing.source]));
      const better = (listing.sqft && !existing.sqft) || (listing.beds && !existing.beds) || (listing.baths && !existing.baths) ? { ...existing, ...listing } : existing;
      byKey.set(key, { ...better, sources });
    }
  }
  return [...byKey.values()].sort((a, b) => a.price - b.price);
}

async function runWebSearch(filters: Filters, apiKey: string) {
  const sourceUrls = { redfin: buildRedfinUrl(filters), realtor: buildRealtorUrl(filters), homes: buildHomesUrl(filters) };
  const [redfin, realtor, homes] = await Promise.all([
    scrapeSource("redfin", sourceUrls.redfin, "https://www.redfin.com", apiKey, filters.primaryHomeOnly),
    scrapeSource("realtor", sourceUrls.realtor, "https://www.realtor.com", apiKey, filters.primaryHomeOnly),
    scrapeSource("homes", sourceUrls.homes, "https://www.homes.com", apiKey, filters.primaryHomeOnly),
  ]);
  const listings = mergeAndDedupe([...redfin, ...realtor, ...homes]);
  return { listings, sourceUrls, counts: { redfin: redfin.length, realtor: realtor.length, homes: homes.length, merged: listings.length } };
}

const criterionNumber = (criteria: any[], key: string, fallback: number) => {
  const configured = criteria.find((item) => item.key === key);
  if (!configured) return fallback;
  if (!configured.enabled) return 0;
  const criterion = configured;
  const value = Number(String(criterion.value ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(value) && value > 0 ? value : fallback;
};
function scheduledFilters(settings: any, criteria: any[]): Filters {
  return {
    location: String(settings.location).trim(),
    primaryHomeOnly: true,
    maxPrice: criterionNumber(criteria, "maxPrice", 199999),
    beds: criterionNumber(criteria, "beds", 4), baths: criterionNumber(criteria, "baths", 2),
    minSqft: criterionNumber(criteria, "minSqft", 1700), needsGarage: criterionNumber(criteria, "parking", 2) > 0,
  };
}
function listingKey(listing: any) {
  try {
    const url = new URL(listing.url);
    [...url.searchParams.keys()].forEach((key) => { if (/^(utm_|fbclid$|gclid$|mc_)/i.test(key)) url.searchParams.delete(key); });
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch { return normalizeAddress(String(listing.address ?? "")); }
}
function stableId(value: string) {
  let hash = 5381;
  for (let index = 0; index < value.length; index++) hash = ((hash << 5) + hash) ^ value.charCodeAt(index);
  return `home-${(hash >>> 0).toString(36)}`;
}
function candidateAssessment(listing: any, filters: Filters) {
  let failures = 0;
  if (filters.primaryHomeOnly) {
    const text = [listing.propertyType, listing.condition, listing.description, listing.notes, listing.style].filter(Boolean).join(' ');
    if (/\b(multi[- ]?family|duplex|triplex|fourplex|condo(?:minium)?|townho(?:me|use)|apartment|commercial|fixer[- ]?upper|needs (?:major |extensive )?(?:repairs?|rehab|renovation)|handyman(?: special)?|investor(?:s)? (?:special|only)|tenant[- ]occupied|cash[- ]only|not (?:move[- ]in[- ]ready|habitable))\b/i.test(text)) failures++;
  }
  if (listing.price > (filters.maxPrice ?? Infinity)) failures++;
  if (filters.beds && listing.beds && listing.beds < filters.beds) failures++;
  if (filters.baths && listing.baths && listing.baths < filters.baths) failures++;
  if (filters.minSqft && listing.sqft && listing.sqft < filters.minSqft) failures++;
  if (filters.needsGarage && listing.coveredParking && listing.coveredParking < 2) failures++;
  return failures === 0;
}

async function runScheduledScans(service: any, apiKey: string) {
  const { data: settingsRows, error } = await service.from("hp_worksheets").select("household_id,project_id,data")
    .eq("worksheet_type", "hpc_alertSettings").is("deleted_at", null);
  if (error) throw error;
  const { data: zoneRows } = await service.from("hp_worksheets").select("household_id,data").eq("worksheet_type", "hpc_zones").is("deleted_at", null).order("updated_at", { ascending: false });
  // Active search zones replace the single location; at most five zones per household per run bounds provider work.
  const zonesFor = (householdId: string) => ((zoneRows ?? []).find((row: any) => row.household_id === householdId)?.data?.value ?? [])
    .filter((z: any) => z?.active && typeof z.searchLocation === "string" && z.searchLocation.trim()).slice(0, 5);
  const enabled = (settingsRows ?? []).filter((row: any) => row.data?.value?.enabled === true && ((typeof row.data?.value?.location === "string" && row.data.value.location.trim()) || zonesFor(row.household_id).length));
  const householdIds = enabled.map((row: any) => row.household_id);
  const summary = { households: enabled.length, listings: 0, candidates: 0, errors: [] as string[] };
  if (!householdIds.length) return summary;

  const [{ data: criteriaRows, error: criteriaError }, { data: resultRows, error: resultsError }] = await Promise.all([
    service.from("hp_worksheets").select("household_id,data").in("household_id", householdIds).eq("worksheet_type", "hpc_criteria").is("deleted_at", null),
    service.from("hp_worksheets").select("id,household_id,data").in("household_id", householdIds).eq("worksheet_type", "hpc_alertResults").is("deleted_at", null),
  ]);
  if (criteriaError) throw criteriaError;
  if (resultsError) throw resultsError;

  // One household at a time bounds provider work and avoids a per-source request storm.
  for (const settingsRow of enabled.slice(0, 10)) {
    try {
      const criteria = criteriaRows?.find((row: any) => row.household_id === settingsRow.household_id)?.data?.value ?? [];
      const zones = zonesFor(settingsRow.household_id);
      const targets = zones.length ? zones.map((z: any) => ({ zoneId: z.id, zoneName: z.name, location: z.searchLocation })) : [{ zoneId: null, zoneName: null, location: settingsRow.data.value.location }];
      const filters = scheduledFilters({ location: targets[0].location }, criteria);
      const search = { listings: [] as any[], sourceUrls: [] as string[], counts: { merged: 0 } };
      for (const target of targets) {
        try {
          const part = await runWebSearch({ ...filters, location: String(target.location).trim() }, apiKey);
          search.listings.push(...part.listings.map((listing: any) => ({ ...listing, zoneId: target.zoneId, zoneName: target.zoneName })));
          search.sourceUrls.push(...part.sourceUrls); search.counts.merged += part.counts.merged;
        } catch (error) { summary.errors.push(`${settingsRow.household_id}/${target.location}: ${error instanceof Error ? error.message : String(error)}`); }
      }
      const at = new Date().toISOString();
      const previous = resultRows?.find((row: any) => row.household_id === settingsRow.household_id);
      const previousValue = previous?.data?.value ?? { listings: [], runs: [] };
      const emails = (previousValue.listings ?? []).filter((listing: any) => listing.sources?.includes("Realtor email"));
      const previousByKey = new Map((previousValue.listings ?? []).map((listing: any) => [listingKey(listing), listing]));
      const web = search.listings.map((listing) => {
        const key = listingKey(listing); const old: any = previousByKey.get(key);
        return {
          id: old?.id ?? stableId(key), address: listing.address, price: listing.price, beds: listing.beds, baths: listing.baths,
          sqft: listing.sqft, coveredParking: listing.coveredParking, lotAcres: listing.lotAcres,
          zoneId: listing.zoneId ?? old?.zoneId ?? null, zoneName: listing.zoneName ?? old?.zoneName ?? null,
          style: listing.style, propertyType: listing.propertyType, condition: listing.condition, description: listing.description, url: listing.url, sources: Array.from(new Set([...(old?.sources ?? []), "Web scan"])),
          firstSeen: old?.firstSeen ?? at, lastSeen: at,
        };
      });
      const merged = new Map<string, any>();
      for (const listing of [...emails, ...web]) {
        const key = listingKey(listing); const old = merged.get(key);
        merged.set(key, old ? { ...old, ...listing, sources: Array.from(new Set([...(old.sources ?? []), ...(listing.sources ?? [])])), firstSeen: old.firstSeen ?? listing.firstSeen, lastSeen: at } : listing);
      }
      // Read history after the slow scan, and never overwrite it with scan results.
      const { data: historyRow, error: historyError } = await service.from("hp_worksheets")
        .select("data").eq("household_id", settingsRow.household_id)
        .eq("worksheet_type", "hpc_alertHistory").is("deleted_at", null)
        .order("updated_at", { ascending: false }).limit(1).maybeSingle();
      if (historyError) throw historyError;
      const listings = excludeDismissedListings([...merged.values()], historyRow?.data?.value ?? EMPTY_ALERT_HISTORY).slice(0, 100);
      const candidates = listings.filter((listing) => candidateAssessment(listing, filters)).length;
      const value = {
        listings, lastRunAt: at, sourceUrls: search.sourceUrls,
        runs: [{ at, source: "daily-web", found: web.length, candidates, message: `${search.counts.merged} unique public listings across ${targets.length} zone(s)` }, ...(previousValue.runs ?? [])].slice(0, 12),
      };
      if (previous?.id) {
        const { error: updateError } = await service.from("hp_worksheets").update({ data: { value } }).eq("id", previous.id);
        if (updateError) throw updateError;
      } else {
        const { error: insertError } = await service.from("hp_worksheets").insert({ household_id: settingsRow.household_id, project_id: settingsRow.project_id, worksheet_type: "hpc_alertResults", data: { value } });
        if (insertError) throw insertError;
      }
      summary.listings += web.length; summary.candidates += candidates;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      summary.errors.push(`${settingsRow.household_id}: ${message}`);
      console.error("Scheduled property scan failed", settingsRow.household_id, error);
    }
  }
  return summary;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: responseHeaders });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: responseHeaders });
  try {
    const parsed = requestSchema.safeParse(await req.json());
    if (!parsed.success) return new Response(JSON.stringify({ error: "Invalid search filters", details: parsed.error.flatten() }), { status: 400, headers: responseHeaders });
    const apiKey = Deno.env.get("FIRECRAWL_API_KEY");
    if (!apiKey) return new Response(JSON.stringify({ error: "firecrawl_not_configured" }), { status: 200, headers: responseHeaders });

    if ("scheduled" in parsed.data) {
      const denied = authenticateCronRequest(req);
      if (denied) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: denied.status, headers: responseHeaders });
      const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
      const summary = await runScheduledScans(service, apiKey);
      return new Response(JSON.stringify(summary), { headers: responseHeaders });
    }

    const authorization = req.headers.get("Authorization");
    if (!authorization) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: responseHeaders });
    const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    if (!publishableKey) return new Response(JSON.stringify({ error: "Authentication configuration unavailable" }), { status: 503, headers: responseHeaders });
    const userClient = createClient(Deno.env.get("SUPABASE_URL")!, publishableKey, { global: { headers: { Authorization: authorization } } });
    const { data, error: authError } = await userClient.auth.getUser();
    if (authError || !data.user) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: responseHeaders });

    const result = await runWebSearch(parsed.data, apiKey);
    return new Response(JSON.stringify(result), { headers: responseHeaders });
  } catch (error) {
    console.error("home-listings-search error", error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }), { status: 500, headers: responseHeaders });
  }
});
