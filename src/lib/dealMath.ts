// Core deal math for the Triple Threat Flip Deal Analyzer.
// All money values are dollars; all *Pct values are fractions (0.70 = 70%).

// ---------- ARV from comps ----------

export interface Comp {
  label: string
  soldPrice: number
  sqft: number
  /** Dollar adjustment to normalize the comp to the subject's post-rehab condition (+/-). */
  adjustment: number
}

export interface ArvResult {
  avgPricePerSqft: number
  rawArv: number
  /** ARV after the conservatism haircut. */
  arv: number
}

export function arvFromComps(
  comps: Comp[],
  subjectSqft: number,
  haircutPct: number,
): ArvResult {
  const usable = comps.filter((c) => c.sqft > 0 && c.soldPrice > 0)
  if (usable.length === 0 || subjectSqft <= 0) {
    return { avgPricePerSqft: 0, rawArv: 0, arv: 0 }
  }
  const perSqft = usable.map((c) => (c.soldPrice + c.adjustment) / c.sqft)
  const avgPricePerSqft = perSqft.reduce((a, b) => a + b, 0) / perSqft.length
  const rawArv = avgPricePerSqft * subjectSqft
  const arv = rawArv * (1 - haircutPct)
  return { avgPricePerSqft, rawArv, arv }
}

// ---------- 70% Rule ----------

export function maxAllowableOffer(arv: number, rehabCost: number, ruleFactor = 0.7): number {
  return arv * ruleFactor - rehabCost
}

// ---------- P&L waterfall ----------

export interface DealInputs {
  arv: number
  purchasePrice: number
  rehabCost: number
  /** Extra cushion on rehab (0.15 recommended for deal #1). */
  rehabContingencyPct: number
  buySideClosing: number
  /** Hard money: share of purchase financed (LTC). Rehab assumed 100% financed via draws. */
  hardMoneyLtcPct: number
  hardMoneyAnnualRatePct: number
  hardMoneyPoints: number
  holdMonths: number
  holdingMonthly: number
  sellSideClosing: number
  buyerAgentPct: number
}

export interface WaterfallLine {
  label: string
  amount: number
}

export interface Waterfall {
  purchaseLoan: number
  rehabLoan: number
  totalLoan: number
  pointsCost: number
  interestCost: number
  rehabWithContingency: number
  holdingCost: number
  buyerAgentCost: number
  lines: WaterfallLine[]
  netProfitPool: number
  /** Cash the deal consumes outside the loan: down payment + closing + points + holding + interest. */
  cashRequired: number
  allInCost: number
}

export function waterfall(d: DealInputs): Waterfall {
  const rehabWithContingency = d.rehabCost * (1 + d.rehabContingencyPct)
  const purchaseLoan = d.purchasePrice * d.hardMoneyLtcPct
  const rehabLoan = rehabWithContingency
  const totalLoan = purchaseLoan + rehabLoan
  const pointsCost = totalLoan * (d.hardMoneyPoints / 100)
  // Interest accrues on the purchase loan for the full hold; rehab draws average ~half the hold.
  const interestCost =
    (purchaseLoan * (d.hardMoneyAnnualRatePct / 100) * d.holdMonths) / 12 +
    (rehabLoan * (d.hardMoneyAnnualRatePct / 100) * (d.holdMonths / 2)) / 12
  const holdingCost = d.holdingMonthly * d.holdMonths
  const buyerAgentCost = d.arv * d.buyerAgentPct

  const lines: WaterfallLine[] = [
    { label: 'Sale price (ARV)', amount: d.arv },
    { label: 'Purchase price', amount: -d.purchasePrice },
    { label: `Rehab (incl. ${Math.round(d.rehabContingencyPct * 100)}% contingency)`, amount: -rehabWithContingency },
    { label: 'Buy-side closing', amount: -d.buySideClosing },
    { label: 'Hard money points', amount: -pointsCost },
    { label: `Hard money interest (${d.holdMonths} mo)`, amount: -interestCost },
    { label: 'Holding (tax/ins/utilities)', amount: -holdingCost },
    { label: 'Sell-side closing/concessions', amount: -d.sellSideClosing },
    { label: `Buyer agent (${(d.buyerAgentPct * 100).toFixed(1)}%)`, amount: -buyerAgentCost },
  ]
  const netProfitPool = lines.reduce((sum, l) => sum + l.amount, 0)
  const downPayment = d.purchasePrice - purchaseLoan
  const cashRequired = downPayment + d.buySideClosing + pointsCost + holdingCost + interestCost
  const allInCost = d.arv - netProfitPool
  return {
    purchaseLoan,
    rehabLoan,
    totalLoan,
    pointsCost,
    interestCost,
    rehabWithContingency,
    holdingCost,
    buyerAgentCost,
    lines,
    netProfitPool,
    cashRequired,
    allInCost,
  }
}

// ---------- 4-way split ----------

export interface Splits {
  operatorPct: number
  realtorPct: number
  gcPct: number
  capitalPct: number
}

export const DEFAULT_SPLITS: Splits = {
  operatorPct: 0.4,
  realtorPct: 0.15,
  gcPct: 0.2,
  capitalPct: 0.25,
}

export interface PartnerPayout {
  partner: string
  pct: number
  payout: number
  /** Cash-on-cash return for partners with cash in the deal; null otherwise. */
  cashIn: number | null
  cashOnCash: number | null
}

export function splitPayouts(
  netProfitPool: number,
  splits: Splits,
  operatorCashIn: number,
  capitalCashIn: number,
): PartnerPayout[] {
  const row = (partner: string, pct: number, cashIn: number | null): PartnerPayout => {
    const payout = netProfitPool * pct
    return {
      partner,
      pct,
      payout,
      cashIn,
      cashOnCash: cashIn && cashIn > 0 ? payout / cashIn : null,
    }
  }
  return [
    row('Thomas (Operator)', splits.operatorPct, operatorCashIn),
    row('Realtor', splits.realtorPct, null),
    row('GC', splits.gcPct, null),
    row('Capital Partner', splits.capitalPct, capitalCashIn),
  ]
}

export function splitsTotal(s: Splits): number {
  return s.operatorPct + s.realtorPct + s.gcPct + s.capitalPct
}

// ---------- Plan B: DSCR rental fallback ----------

export interface DscrInputs {
  monthlyRent: number
  arv: number
  refiLtvPct: number
  dscrAnnualRatePct: number
  termYears: number
  /** Monthly taxes + insurance used in PITIA. */
  taxInsMonthly: number
  minDscr: number
}

export interface DscrResult {
  loanAmount: number
  monthlyPI: number
  monthlyPITIA: number
  dscr: number
  rentable: boolean
}

export function monthlyPayment(principal: number, annualRatePct: number, termYears: number): number {
  const r = annualRatePct / 100 / 12
  const n = termYears * 12
  if (principal <= 0 || n <= 0) return 0
  if (r === 0) return principal / n
  return (principal * r) / (1 - Math.pow(1 + r, -n))
}

export function dscrCheck(d: DscrInputs): DscrResult {
  const loanAmount = d.arv * d.refiLtvPct
  const monthlyPI = monthlyPayment(loanAmount, d.dscrAnnualRatePct, d.termYears)
  const monthlyPITIA = monthlyPI + d.taxInsMonthly
  const dscr = monthlyPITIA > 0 ? d.monthlyRent / monthlyPITIA : 0
  return { loanAmount, monthlyPI, monthlyPITIA, dscr, rentable: dscr >= d.minDscr }
}

// ---------- Verdict ----------

export type VerdictKind = 'PURSUE' | 'OFFER' | 'PASS'

export interface Verdict {
  kind: VerdictKind
  /** Recommended offer price (for PURSUE this is the asking price). */
  offerPrice: number | null
  reasons: string[]
}

export interface VerdictInputs {
  askingPrice: number
  mao: number
  /** Net profit pool if bought at the recommended price. */
  profitPoolAtOffer: number
  minProfitPool: number
  rentableFallback: boolean
}

export function verdict(v: VerdictInputs): Verdict {
  const reasons: string[] = []
  const roundedMao = Math.floor(v.mao / 1000) * 1000

  if (v.mao <= 0) {
    return {
      kind: 'PASS',
      offerPrice: null,
      reasons: ['MAO is zero or negative — rehab eats the entire 70% basis.'],
    }
  }
  if (v.profitPoolAtOffer < v.minProfitPool) {
    reasons.push(
      `Profit pool at the best defensible price is below the $${Math.round(v.minProfitPool).toLocaleString()} minimum.`,
    )
    return { kind: 'PASS', offerPrice: null, reasons }
  }

  if (!v.rentableFallback) {
    reasons.push('No DSCR rental fallback — single-exit deal, size the offer accordingly.')
  }

  if (v.askingPrice > 0 && v.askingPrice <= v.mao) {
    reasons.push('Asking price is at or under MAO — the deal works as listed.')
    return { kind: 'PURSUE', offerPrice: v.askingPrice, reasons }
  }

  reasons.push(
    v.askingPrice > 0
      ? `Asking exceeds MAO by $${Math.round(v.askingPrice - v.mao).toLocaleString()} — offer at MAO and let the funnel work.`
      : 'No asking price — offer at MAO.',
  )
  return { kind: 'OFFER', offerPrice: roundedMao, reasons }
}

// ---------- Formatting helpers ----------

export function usd(n: number, decimals = 0): string {
  return n.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
}

export function pct(n: number, decimals = 0): string {
  return `${(n * 100).toFixed(decimals)}%`
}
