# Deal Analyzer — Triple Threat Flip

Phase 0 of the Triple Threat Flip system: a single-screen flip calculator with a
go/no-go verdict card. Columbus, OH market. One user, no auth, no backend —
inputs persist in `localStorage`.

## What it does

- **ARV** — enter it manually (realtor-validated) or derive it from 3-5 comps
  (adjusted $/sqft average × subject sqft, minus a 3-5% conservatism haircut).
- **70% Rule** — `MAO = ARV × 0.70 − rehab (incl. contingency)`.
- **P&L waterfall** — purchase, rehab + contingency, closing both sides, hard
  money points + interest (purchase loan for the full hold, rehab draws at half
  the hold), holding, buyer-agent commission → net profit pool.
- **4-way split** — Operator 40 / Realtor 15 / GC 20 / Capital 25 by default,
  editable per deal, with cash-on-cash for the partners with money in.
- **Plan B check** — DSCR rental fallback: refi at LTV, 30-yr P&I + tax/ins vs
  market rent → "Rentable fallback: YES/NO".
- **Verdict** — `PURSUE` (asking ≤ MAO), `OFFER AT $X` (offer at MAO, rounded
  to $1K), or `PASS` (MAO ≤ 0 or profit pool under the minimum threshold).

The math lives in `src/lib/dealMath.ts` as pure functions with a test suite
anchored to the framework doc's sample deal ($260K ARV / $135K buy / $45K rehab
→ $137K MAO, ~$50K pool).

## Run it

```bash
npm install
npm run dev        # local dev server
npm test           # vitest suite for the deal math
npm run build      # production build to dist/
```

## Roadmap (not in this phase)

Phase 1: sourcing engine (title-tool exports, MLS keyword monitor).
Phase 2: pipeline CRM in Airtable. Phase 3: auto-comps + offer letters.
Phase 0 stays a calculator with a verdict — no mobile app, no partner logins,
no ML pricing, no multi-market.
