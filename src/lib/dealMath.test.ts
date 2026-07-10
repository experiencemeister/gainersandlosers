import { describe, expect, it } from 'vitest'
import {
  arvFromComps,
  DEFAULT_SPLITS,
  dscrCheck,
  maxAllowableOffer,
  monthlyPayment,
  splitPayouts,
  splitsTotal,
  verdict,
  waterfall,
  type DealInputs,
} from './dealMath'

describe('arvFromComps', () => {
  it('averages adjusted $/sqft and applies the haircut', () => {
    const comps = [
      { label: 'A', soldPrice: 250000, sqft: 1250, adjustment: 0 }, // 200/sqft
      { label: 'B', soldPrice: 231000, sqft: 1100, adjustment: -11000 }, // 200/sqft
      { label: 'C', soldPrice: 280000, sqft: 1400, adjustment: 0 }, // 200/sqft
    ]
    const r = arvFromComps(comps, 1300, 0.04)
    expect(r.avgPricePerSqft).toBeCloseTo(200, 6)
    expect(r.rawArv).toBeCloseTo(260000, 2)
    expect(r.arv).toBeCloseTo(249600, 2)
  })

  it('ignores unusable comps and handles empty input', () => {
    expect(arvFromComps([], 1300, 0.04).arv).toBe(0)
    const r = arvFromComps(
      [
        { label: 'A', soldPrice: 200000, sqft: 1000, adjustment: 0 },
        { label: 'bad', soldPrice: 0, sqft: 0, adjustment: 0 },
      ],
      1000,
      0,
    )
    expect(r.arv).toBeCloseTo(200000, 2)
  })
})

describe('maxAllowableOffer (70% rule)', () => {
  it('matches the sample deal: $260K ARV, $45K rehab → $137K MAO', () => {
    expect(maxAllowableOffer(260000, 45000)).toBeCloseTo(137000, 2)
  })
})

describe('waterfall', () => {
  // Sample deal from the framework doc, §2 (Columbus west side profile).
  const sample: DealInputs = {
    arv: 260000,
    purchasePrice: 135000,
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
  }

  it('computes each line correctly', () => {
    const w = waterfall(sample)
    expect(w.purchaseLoan).toBeCloseTo(121500, 2)
    expect(w.rehabLoan).toBeCloseTo(45000, 2)
    expect(w.pointsCost).toBeCloseTo(166500 * 0.02, 2) // 3,330
    // interest: purchase loan full 5 mo + rehab draws ~half the hold
    const expectedInterest = (121500 * 0.11 * 5) / 12 + (45000 * 0.11 * 2.5) / 12
    expect(w.interestCost).toBeCloseTo(expectedInterest, 2) // ≈ 6,600
    expect(w.holdingCost).toBeCloseTo(3000, 2)
    expect(w.buyerAgentCost).toBeCloseTo(6500, 2)
  })

  it('lands the sample deal in the ~$50-55K profit pool the doc projects', () => {
    const w = waterfall(sample)
    expect(w.netProfitPool).toBeGreaterThan(50000)
    expect(w.netProfitPool).toBeLessThan(55000)
    expect(w.netProfitPool).toBeCloseTo(w.lines.reduce((s, l) => s + l.amount, 0), 6)
    expect(w.allInCost).toBeCloseTo(260000 - w.netProfitPool, 6)
  })

  it('applies rehab contingency to rehab, the loan, and interest', () => {
    const w = waterfall({ ...sample, rehabContingencyPct: 0.15 })
    expect(w.rehabWithContingency).toBeCloseTo(51750, 2)
    expect(w.rehabLoan).toBeCloseTo(51750, 2)
  })
})

describe('splitPayouts', () => {
  it('matches the doc split outcome on a $54,500 pool', () => {
    const rows = splitPayouts(54500, DEFAULT_SPLITS, 30000, 40000)
    expect(rows[0].payout).toBeCloseTo(21800, 2)
    expect(rows[1].payout).toBeCloseTo(8175, 2)
    expect(rows[2].payout).toBeCloseTo(10900, 2)
    expect(rows[3].payout).toBeCloseTo(13625, 2)
    expect(rows[0].cashOnCash).toBeCloseTo(0.7267, 3) // ~73% in 5 months
    expect(rows[3].cashOnCash).toBeCloseTo(0.3406, 3) // ~34%
    expect(rows[1].cashOnCash).toBeNull()
    expect(rows[2].cashOnCash).toBeNull()
  })

  it('default splits sum to 100%', () => {
    expect(splitsTotal(DEFAULT_SPLITS)).toBeCloseTo(1, 9)
  })
})

describe('monthlyPayment', () => {
  it('matches a known amortization value', () => {
    expect(monthlyPayment(100000, 6, 30)).toBeCloseTo(599.55, 1)
  })
  it('handles zero rate and zero principal', () => {
    expect(monthlyPayment(120000, 0, 10)).toBeCloseTo(1000, 6)
    expect(monthlyPayment(0, 6, 30)).toBe(0)
  })
})

describe('dscrCheck', () => {
  it('flags a rentable fallback when rent covers PITIA at the threshold', () => {
    const r = dscrCheck({
      monthlyRent: 1900,
      arv: 260000,
      refiLtvPct: 0.75,
      dscrAnnualRatePct: 7.5,
      termYears: 30,
      taxInsMonthly: 450,
      minDscr: 1.0,
    })
    expect(r.loanAmount).toBeCloseTo(195000, 2)
    expect(r.monthlyPI).toBeCloseTo(1363.35, 0)
    expect(r.dscr).toBeCloseTo(1900 / (r.monthlyPI + 450), 6)
    expect(r.rentable).toBe(true)
  })

  it('fails the check when DSCR is under the minimum', () => {
    const r = dscrCheck({
      monthlyRent: 1400,
      arv: 260000,
      refiLtvPct: 0.75,
      dscrAnnualRatePct: 7.5,
      termYears: 30,
      taxInsMonthly: 450,
      minDscr: 1.1,
    })
    expect(r.rentable).toBe(false)
  })
})

describe('verdict', () => {
  const base = {
    mao: 137000,
    profitPoolAtOffer: 52000,
    minProfitPool: 20000,
    rentableFallback: true,
  }

  it('PURSUE when asking is at or under MAO', () => {
    const v = verdict({ ...base, askingPrice: 135000 })
    expect(v.kind).toBe('PURSUE')
    expect(v.offerPrice).toBe(135000)
  })

  it('OFFER at MAO (rounded to $1K) when asking exceeds MAO', () => {
    const v = verdict({ ...base, askingPrice: 165000, mao: 137400 })
    expect(v.kind).toBe('OFFER')
    expect(v.offerPrice).toBe(137000)
  })

  it('OFFER at MAO when there is no asking price', () => {
    const v = verdict({ ...base, askingPrice: 0 })
    expect(v.kind).toBe('OFFER')
    expect(v.offerPrice).toBe(137000)
  })

  it('PASS when the profit pool is too thin', () => {
    const v = verdict({ ...base, askingPrice: 150000, profitPoolAtOffer: 12000 })
    expect(v.kind).toBe('PASS')
    expect(v.offerPrice).toBeNull()
  })

  it('PASS when MAO is non-positive', () => {
    const v = verdict({ ...base, askingPrice: 100000, mao: -5000 })
    expect(v.kind).toBe('PASS')
  })

  it('notes the missing rental fallback without blocking the deal', () => {
    const v = verdict({ ...base, askingPrice: 130000, rentableFallback: false })
    expect(v.kind).toBe('PURSUE')
    expect(v.reasons.some((r) => r.includes('DSCR'))).toBe(true)
  })
})
