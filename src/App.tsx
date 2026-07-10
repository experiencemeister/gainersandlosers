import { useEffect, useMemo, useState } from 'react'
import './App.css'
import {
  arvFromComps,
  DEFAULT_SPLITS,
  dscrCheck,
  maxAllowableOffer,
  pct,
  splitPayouts,
  splitsTotal,
  usd,
  verdict,
  waterfall,
  type Comp,
} from './lib/dealMath'

interface AnalyzerState {
  address: string
  askingPrice: number
  subjectSqft: number
  arvMode: 'manual' | 'comps'
  manualArv: number
  comps: Comp[]
  haircutPct: number
  rehabCost: number
  rehabContingencyPct: number
  buySideClosing: number
  hardMoneyLtcPct: number
  hardMoneyAnnualRatePct: number
  hardMoneyPoints: number
  holdMonths: number
  holdingMonthly: number
  sellSideClosing: number
  buyerAgentPct: number
  operatorPct: number
  realtorPct: number
  gcPct: number
  capitalPct: number
  operatorCashIn: number
  capitalCashIn: number
  monthlyRent: number
  refiLtvPct: number
  dscrAnnualRatePct: number
  termYears: number
  taxInsMonthly: number
  minDscr: number
  minProfitPool: number
}

const emptyComp = (i: number): Comp => ({ label: `Comp ${i}`, soldPrice: 0, sqft: 0, adjustment: 0 })

const DEFAULTS: AnalyzerState = {
  address: '',
  askingPrice: 0,
  subjectSqft: 1300,
  arvMode: 'manual',
  manualArv: 260000,
  comps: [emptyComp(1), emptyComp(2), emptyComp(3)],
  haircutPct: 0.04,
  rehabCost: 45000,
  rehabContingencyPct: 0,
  buySideClosing: 4000,
  hardMoneyLtcPct: 0.9,
  hardMoneyAnnualRatePct: 11,
  hardMoneyPoints: 2,
  holdMonths: 5,
  holdingMonthly: 600,
  sellSideClosing: 5000,
  buyerAgentPct: 0.025,
  operatorPct: DEFAULT_SPLITS.operatorPct,
  realtorPct: DEFAULT_SPLITS.realtorPct,
  gcPct: DEFAULT_SPLITS.gcPct,
  capitalPct: DEFAULT_SPLITS.capitalPct,
  operatorCashIn: 30000,
  capitalCashIn: 40000,
  monthlyRent: 1900,
  refiLtvPct: 0.75,
  dscrAnnualRatePct: 7.5,
  termYears: 30,
  taxInsMonthly: 450,
  minDscr: 1.1,
  minProfitPool: 20000,
}

const STORAGE_KEY = 'ttf-deal-analyzer-v1'

function loadState(): AnalyzerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) }
  } catch {
    /* fall through to defaults */
  }
  return DEFAULTS
}

function NumField({
  label,
  value,
  onChange,
  step,
  suffix,
}: {
  label: string
  value: number
  onChange: (n: number) => void
  step?: number
  suffix?: string
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="field-input">
        <input
          type="number"
          value={Number.isFinite(value) ? value : 0}
          step={step ?? 1}
          onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
        />
        {suffix && <span className="suffix">{suffix}</span>}
      </span>
    </label>
  )
}

/** Percent field: displays 4 for 0.04, stores the fraction. */
function PctField({
  label,
  value,
  onChange,
  step,
}: {
  label: string
  value: number
  onChange: (n: number) => void
  step?: number
}) {
  return (
    <NumField
      label={label}
      value={Math.round(value * 10000) / 100}
      onChange={(n) => onChange(n / 100)}
      step={step ?? 0.5}
      suffix="%"
    />
  )
}

export default function App() {
  const [s, setS] = useState<AnalyzerState>(loadState)
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s))
  }, [s])

  const set = <K extends keyof AnalyzerState>(key: K, value: AnalyzerState[K]) =>
    setS((prev) => ({ ...prev, [key]: value }))

  const setComp = (i: number, patch: Partial<Comp>) =>
    setS((prev) => ({
      ...prev,
      comps: prev.comps.map((c, j) => (j === i ? { ...c, ...patch } : c)),
    }))

  const result = useMemo(() => {
    const compArv = arvFromComps(s.comps, s.subjectSqft, s.haircutPct)
    const arv = s.arvMode === 'comps' ? compArv.arv : s.manualArv
    const rehabAll = s.rehabCost * (1 + s.rehabContingencyPct)
    const mao = maxAllowableOffer(arv, rehabAll)

    // Analyze the deal at the price we'd actually pay: asking if it's under MAO, else MAO.
    // If MAO is non-positive the deal is dead at any price — show the damage at asking instead.
    const analysisPrice =
      mao > 0
        ? Math.max(0, s.askingPrice > 0 ? Math.min(s.askingPrice, mao) : mao)
        : Math.max(0, s.askingPrice)

    const w = waterfall({
      arv,
      purchasePrice: analysisPrice,
      rehabCost: s.rehabCost,
      rehabContingencyPct: s.rehabContingencyPct,
      buySideClosing: s.buySideClosing,
      hardMoneyLtcPct: s.hardMoneyLtcPct,
      hardMoneyAnnualRatePct: s.hardMoneyAnnualRatePct,
      hardMoneyPoints: s.hardMoneyPoints,
      holdMonths: s.holdMonths,
      holdingMonthly: s.holdingMonthly,
      sellSideClosing: s.sellSideClosing,
      buyerAgentPct: s.buyerAgentPct,
    })

    const splits = {
      operatorPct: s.operatorPct,
      realtorPct: s.realtorPct,
      gcPct: s.gcPct,
      capitalPct: s.capitalPct,
    }
    const payouts = splitPayouts(w.netProfitPool, splits, s.operatorCashIn, s.capitalCashIn)

    const dscr = dscrCheck({
      monthlyRent: s.monthlyRent,
      arv,
      refiLtvPct: s.refiLtvPct,
      dscrAnnualRatePct: s.dscrAnnualRatePct,
      termYears: s.termYears,
      taxInsMonthly: s.taxInsMonthly,
      minDscr: s.minDscr,
    })

    const v = verdict({
      askingPrice: s.askingPrice,
      mao,
      profitPoolAtOffer: w.netProfitPool,
      minProfitPool: s.minProfitPool,
      rentableFallback: dscr.rentable,
    })

    return { compArv, arv, mao, analysisPrice, w, payouts, dscr, v, splits }
  }, [s])

  const splitSum = splitsTotal(result.splits)
  const splitsOk = Math.abs(splitSum - 1) < 0.0001

  const verdictLabel =
    result.v.kind === 'OFFER' && result.v.offerPrice !== null
      ? `OFFER AT ${usd(result.v.offerPrice)}`
      : result.v.kind

  return (
    <div className="app">
      <header>
        <h1>Deal Analyzer</h1>
        <p className="tagline">Triple Threat Flip · Columbus, OH · 70% Rule</p>
      </header>

      <div className="columns">
        {/* ---------------- Inputs ---------------- */}
        <div className="col inputs">
          <section>
            <h2>Property</h2>
            <label className="field">
              <span className="field-label">Address</span>
              <span className="field-input">
                <input
                  type="text"
                  value={s.address}
                  placeholder="123 Main St, Grove City, OH 43123"
                  onChange={(e) => set('address', e.target.value)}
                />
              </span>
            </label>
            <div className="grid2">
              <NumField label="Asking price (0 = off-market)" value={s.askingPrice} onChange={(n) => set('askingPrice', n)} step={1000} suffix="$" />
              <NumField label="Subject sqft" value={s.subjectSqft} onChange={(n) => set('subjectSqft', n)} step={50} />
            </div>
          </section>

          <section>
            <h2>ARV</h2>
            <div className="toggle-row">
              <button className={s.arvMode === 'manual' ? 'toggle active' : 'toggle'} onClick={() => set('arvMode', 'manual')}>
                Manual ARV
              </button>
              <button className={s.arvMode === 'comps' ? 'toggle active' : 'toggle'} onClick={() => set('arvMode', 'comps')}>
                From comps
              </button>
            </div>
            {s.arvMode === 'manual' ? (
              <NumField label="ARV (realtor-validated)" value={s.manualArv} onChange={(n) => set('manualArv', n)} step={5000} suffix="$" />
            ) : (
              <>
                <p className="hint">
                  Comp criteria: sold ≤ 6 mo, ≤ 0.5 mi, ±20% sqft, beds/baths ±1, similar post-rehab
                  condition. Adjustment normalizes the comp to the subject (+/- $).
                </p>
                <table className="comp-table">
                  <thead>
                    <tr>
                      <th>Comp</th>
                      <th>Sold $</th>
                      <th>Sqft</th>
                      <th>Adj $</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.comps.map((c, i) => (
                      <tr key={i}>
                        <td>
                          <input type="text" value={c.label} onChange={(e) => setComp(i, { label: e.target.value })} />
                        </td>
                        <td>
                          <input type="number" value={c.soldPrice} step={1000} onChange={(e) => setComp(i, { soldPrice: Number(e.target.value) })} />
                        </td>
                        <td>
                          <input type="number" value={c.sqft} step={50} onChange={(e) => setComp(i, { sqft: Number(e.target.value) })} />
                        </td>
                        <td>
                          <input type="number" value={c.adjustment} step={1000} onChange={(e) => setComp(i, { adjustment: Number(e.target.value) })} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="row-actions">
                  {s.comps.length < 5 && (
                    <button className="small" onClick={() => set('comps', [...s.comps, emptyComp(s.comps.length + 1)])}>
                      + comp
                    </button>
                  )}
                  {s.comps.length > 1 && (
                    <button className="small" onClick={() => set('comps', s.comps.slice(0, -1))}>
                      − comp
                    </button>
                  )}
                </div>
                <div className="grid2">
                  <PctField label="Conservatism haircut" value={s.haircutPct} onChange={(n) => set('haircutPct', n)} />
                  <div className="derived">
                    {usd(result.compArv.avgPricePerSqft, 0)}/sqft → raw {usd(result.compArv.rawArv)}
                  </div>
                </div>
              </>
            )}
          </section>

          <section>
            <h2>Rehab</h2>
            <div className="grid2">
              <NumField label="Rehab (GC at cost)" value={s.rehabCost} onChange={(n) => set('rehabCost', n)} step={1000} suffix="$" />
              <PctField label="Contingency (15% on deal #1)" value={s.rehabContingencyPct} onChange={(n) => set('rehabContingencyPct', n)} step={5} />
            </div>
          </section>

          <section>
            <h2>Financing &amp; costs</h2>
            <div className="grid2">
              <PctField label="Hard money LTC" value={s.hardMoneyLtcPct} onChange={(n) => set('hardMoneyLtcPct', n)} />
              <NumField label="Rate (annual)" value={s.hardMoneyAnnualRatePct} onChange={(n) => set('hardMoneyAnnualRatePct', n)} step={0.25} suffix="%" />
              <NumField label="Points" value={s.hardMoneyPoints} onChange={(n) => set('hardMoneyPoints', n)} step={0.25} />
              <NumField label="Hold (months)" value={s.holdMonths} onChange={(n) => set('holdMonths', n)} />
              <NumField label="Buy-side closing" value={s.buySideClosing} onChange={(n) => set('buySideClosing', n)} step={500} suffix="$" />
              <NumField label="Holding $/mo (tax/ins/util)" value={s.holdingMonthly} onChange={(n) => set('holdingMonthly', n)} step={50} suffix="$" />
              <NumField label="Sell-side closing/concessions" value={s.sellSideClosing} onChange={(n) => set('sellSideClosing', n)} step={500} suffix="$" />
              <PctField label="Buyer agent" value={s.buyerAgentPct} onChange={(n) => set('buyerAgentPct', n)} step={0.25} />
            </div>
          </section>

          <section>
            <h2>Partner splits &amp; cash</h2>
            <div className="grid2">
              <PctField label="Thomas (Operator)" value={s.operatorPct} onChange={(n) => set('operatorPct', n)} step={5} />
              <PctField label="Realtor" value={s.realtorPct} onChange={(n) => set('realtorPct', n)} step={5} />
              <PctField label="GC" value={s.gcPct} onChange={(n) => set('gcPct', n)} step={5} />
              <PctField label="Capital Partner" value={s.capitalPct} onChange={(n) => set('capitalPct', n)} step={5} />
              <NumField label="Your cash in" value={s.operatorCashIn} onChange={(n) => set('operatorCashIn', n)} step={1000} suffix="$" />
              <NumField label="Capital partner cash in" value={s.capitalCashIn} onChange={(n) => set('capitalCashIn', n)} step={1000} suffix="$" />
            </div>
            {!splitsOk && <p className="warn">Splits sum to {pct(splitSum, 1)} — must equal 100%.</p>}
          </section>

          <section>
            <h2>Plan B — DSCR rental fallback</h2>
            <div className="grid2">
              <NumField label="Market rent /mo" value={s.monthlyRent} onChange={(n) => set('monthlyRent', n)} step={50} suffix="$" />
              <PctField label="Refi LTV" value={s.refiLtvPct} onChange={(n) => set('refiLtvPct', n)} />
              <NumField label="DSCR rate (annual)" value={s.dscrAnnualRatePct} onChange={(n) => set('dscrAnnualRatePct', n)} step={0.125} suffix="%" />
              <NumField label="Term (years)" value={s.termYears} onChange={(n) => set('termYears', n)} />
              <NumField label="Tax + insurance /mo" value={s.taxInsMonthly} onChange={(n) => set('taxInsMonthly', n)} step={25} suffix="$" />
              <NumField label="Min DSCR" value={s.minDscr} onChange={(n) => set('minDscr', n)} step={0.05} />
            </div>
          </section>

          <section>
            <h2>Verdict threshold</h2>
            <NumField label="Minimum net profit pool" value={s.minProfitPool} onChange={(n) => set('minProfitPool', n)} step={1000} suffix="$" />
            <div className="row-actions">
              <button className="small danger" onClick={() => setS(DEFAULTS)}>
                Reset to defaults
              </button>
            </div>
          </section>
        </div>

        {/* ---------------- Results ---------------- */}
        <div className="col results">
          <div className={`verdict-card verdict-${result.v.kind.toLowerCase()}`}>
            <div className="verdict-kind">{verdictLabel}</div>
            {s.address && <div className="verdict-address">{s.address}</div>}
            <ul className="verdict-reasons">
              {result.v.reasons.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
            <div className="key-numbers">
              <div>
                <span className="kn-label">ARV</span>
                <span className="kn-value">{usd(result.arv)}</span>
              </div>
              <div>
                <span className="kn-label">MAO (70% rule)</span>
                <span className="kn-value">{usd(result.mao)}</span>
              </div>
              <div>
                <span className="kn-label">Profit pool</span>
                <span className="kn-value">{usd(result.w.netProfitPool)}</span>
              </div>
              <div>
                <span className="kn-label">Cash required</span>
                <span className="kn-value">{usd(result.w.cashRequired)}</span>
              </div>
            </div>
          </div>

          <section>
            <h2>P&amp;L waterfall (bought at {usd(result.analysisPrice)})</h2>
            <table className="num-table">
              <tbody>
                {result.w.lines.map((l) => (
                  <tr key={l.label}>
                    <td>{l.label}</td>
                    <td className={l.amount < 0 ? 'neg' : 'pos'}>{usd(l.amount)}</td>
                  </tr>
                ))}
                <tr className="total">
                  <td>Net profit pool</td>
                  <td className={result.w.netProfitPool < 0 ? 'neg' : 'pos'}>{usd(result.w.netProfitPool)}</td>
                </tr>
              </tbody>
            </table>
          </section>

          <section>
            <h2>4-way split</h2>
            <table className="num-table">
              <thead>
                <tr>
                  <th>Partner</th>
                  <th>%</th>
                  <th>Payout</th>
                  <th>Cash-on-cash ({s.holdMonths} mo)</th>
                </tr>
              </thead>
              <tbody>
                {result.payouts.map((p) => (
                  <tr key={p.partner}>
                    <td>{p.partner}</td>
                    <td>{pct(p.pct)}</td>
                    <td className={p.payout < 0 ? 'neg' : 'pos'}>{usd(p.payout)}</td>
                    <td>{p.cashOnCash !== null ? pct(p.cashOnCash, 1) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section>
            <h2>Plan B — rent it instead</h2>
            <div className={result.dscr.rentable ? 'planb ok' : 'planb bad'}>
              <strong>{result.dscr.rentable ? 'Rentable fallback: YES' : 'Rentable fallback: NO'}</strong>
              <span>
                DSCR {result.dscr.dscr.toFixed(2)} · refi loan {usd(result.dscr.loanAmount)} · PITIA{' '}
                {usd(result.dscr.monthlyPITIA)}/mo vs rent {usd(s.monthlyRent)}/mo
              </span>
            </div>
          </section>

          <p className="footnote">
            Flip profit is ordinary income + SE tax — reserve 35-40%. Realtor partner validates every ARV
            before an offer goes out.
          </p>
        </div>
      </div>
    </div>
  )
}
