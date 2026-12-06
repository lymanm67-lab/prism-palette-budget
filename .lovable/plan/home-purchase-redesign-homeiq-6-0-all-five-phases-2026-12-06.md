# Home Purchase redesign + HomeIQ 6.0 (all five phases)

## Goal
Make Home Purchase feel like one guided journey instead of 22 numbered pills, then add the five HomeIQ 6.0 phases inside that journey. Nothing saved today is lost; every existing tool keeps its address.

## Part A — Navigation redesign (first)
Today: one horizontal row of 22 numbered pills on `/home-purchase/:section`.

New structure: four stages, each with its own short tab row.

```text
1. Prepare        Command Center · Guardrails · Readiness · Mortgage Lab · Lenders · Cash-to-Close · Education
2. Find & Compare Search Zones & Map (new) · Tracker · Alerts · Comparison (+charts) · Neighborhoods
3. Evaluate       Property Intelligence · Opportunity Score (new) · Scorecard · Valuation & Comps · On-site Visit (new) · Inspections · Expansion
4. Buy & Own      Offer · Negotiation · Closing Checklist · Documents · Report Center (new) · Post-Purchase
```

- Top: a 4-step stage bar showing progress per stage (from existing readiness/checklist data) and a "Do next" card.
- Under it: tabs for the current stage only (max 7).
- Old links like `/home-purchase/tracker` keep working; stage is derived from the section.
- Mobile: stage bar becomes a dropdown.

## Part B — HomeIQ phases
1. Search Zones & Map: the five zones (West Akron 10 mi, Downtown Akron 30 mi, Canton/North Canton 10, Barberton/Norton 10, Portage Lakes/New Franklin 10), editable; distance for each tracked home; interactive map with zone circles and home pins.
2. Comparison analytics: price, price/sq ft, monthly payment, taxes, DOM, score charts for up to five selected homes.
3. Opportunity Score + On-site Visit: geographic opportunity score (zone fit, market leverage, price trend, safety/climate when known) and a walk-through questionnaire whose answers feed the Scorecard. Unknown inputs stay unknown and lower confidence instead of the score.
4. Report Center: printable binder per home and a comparison report (PDF), with Confidential (full finances) vs Shareable (no income/credit) versions.
5. Multi-zone daily scans: the scheduled scan searches all active zones, tags each alert with its zone, respects dismissed/viewed history, and offers a Hermes export (CSV/JSON of tracked homes).

## Build order
A → 1 → 2 → 3 → 4 → 5, checking the app after each.

## Technical details
- Stage map in `src/lib/homePurchase/stages.ts` (section → stage), tested; `HomePurchase.tsx` nav replaced with `StageBar` + `StageTabs` components.
- Zones stored as `hpc_zones` worksheet via `useHpcSheet` (no new table, per existing rule). Haversine + zone membership in pure tested `geo.ts`; geocoding via existing `home-property-intelligence` function (add lat/lng to autofill, never invented).
- Map: add `react-leaflet` + `leaflet` with OpenStreetMap tiles (no key).
- Charts: Recharts (already used).
- `opportunityScore.ts` pure + tested; visit answers saved in `hpc_siteVisits` worksheet.
- PDFs with existing `jspdf`; shareable version filters fields through a tested redaction list.
- `home-listings-search` scan loops active zones with a per-run cap; alert rows gain `zoneId`.
- AGENTS.md: rules for stages, zones storage and report redaction.

## Not included
Licensed MLS / First Street data feeds (still public sources only).
