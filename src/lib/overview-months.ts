import { grossTotal } from '@/lib/training-docs'

// The Overview figures for every month the carousel can show. They're all computed
// at once so that moving from month to month is instant.
export interface MonthFigures {
  key: string // YYYY-MM
  label: string // December 2026
  short: string // Dec
  year: number
  isCurrent: boolean
  main: { title: string; value: string; detail: string }
  next: { title: string; value: string; detail: string }
  earned: { title: string; value: string; detail: string }
  toSend: { title: string; value: string; detail: string }
  awaiting: { title: string; value: string; detail: string }
  quotes: number
  invoices: number
  providers: number
  sessions: number
}

type Totals = Record<string, number>
const add = (t: Totals, cur: string, n: number) => { t[cur] = (t[cur] ?? 0) + n }

interface Mission { providerId: number; startDate: Date; priceTotal: number | null; currency: string; status: string; invoiceId: number | null }
interface Doc { status: string; startDate: Date | null; endDate: Date | null; createdAt: Date; priceTotal: number | null; applyVat: boolean; vatRate: number; currency: string }

interface Input {
  today: string // YYYY-MM-DD on the user's calendar
  missions: Mission[] // cancelled ones excluded
  invoices: Doc[]
  quotes: { createdAt: Date }[]
  toAed: (n: number, currency: string) => number
}

const monthOf = (d: Date) => d.toISOString().slice(0, 7)
const dayOf = (d: Date) => d.toISOString().slice(0, 10)
const shift = (key: string, n: number) => monthOf(new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5)) - 1 + n, 1)))
const name = (key: string, opts: Intl.DateTimeFormatOptions) => new Date(`${key}-01T00:00:00.000Z`).toLocaleDateString('en-GB', { ...opts, timeZone: 'UTC' })

export function buildMonthFigures({ today, missions, invoices, quotes, toAed }: Input): MonthFigures[] {
  const current = today.slice(0, 7)
  const aedTotal = (t: Totals) => Object.entries(t).reduce((a, [c, n]) => a + toAed(n, c), 0)
  const money = (t: Totals) => (aedTotal(t) > 0 ? `${aedTotal(t).toLocaleString('en-US', { maximumFractionDigits: 2 })} AED` : '—')
  const has = (t: Totals) => aedTotal(t) > 0
  const sum = (list: { currency: string; value: number }[]) => list.reduce<Totals>((t, x) => { add(t, x.currency, x.value); return t }, {})
  const price = (m: Mission) => ({ currency: m.currency, value: m.priceTotal ?? 0 })
  const gross = (d: Doc) => ({ currency: d.currency, value: grossTotal(d) })

  // An invoice belongs to the month of the sessions it bills
  const invoiceMonth = (d: Doc) => monthOf(d.startDate ?? d.createdAt)
  // A draft only becomes "to send" once its last session has taken place
  const draftReady = (d: Doc) => d.status === 'draft' && dayOf(d.endDate ?? d.startDate ?? d.createdAt) <= today
  const delivered = (m: Mission) => m.status !== 'tbc' && dayOf(m.startDate) <= today
  const unbilled = (m: Mission) => delivered(m) && m.invoiceId === null

  // The headline counts confirmed missions only (cancelled are already left out, to-be-confirmed ones are listed apart)
  const plan = (key: string) => {
    const list = missions.filter((m) => monthOf(m.startDate) === key)
    const done = sum(list.filter(delivered).map(price))
    const coming = sum(list.filter((m) => m.status !== 'tbc' && !delivered(m)).map(price))
    const tbc = sum(list.filter((m) => m.status === 'tbc').map(price))
    const detail = [
      has(done) ? `${money(done)} delivered` : '',
      has(coming) ? `${money(coming)} confirmed, still to come` : '',
      has(tbc) ? `${money(tbc)} to be confirmed` : '',
    ].filter(Boolean).join(' · ')
    return { title: `${key < current ? 'Revenue' : 'Expected'} — ${name(key, { month: 'long', year: 'numeric' })}`, value: money(sum(list.filter((m) => m.status !== 'tbc').map(price))), detail: detail || 'No mission planned this month' }
  }

  const dataMonths = [...missions.map((m) => monthOf(m.startDate)), ...invoices.map(invoiceMonth), ...quotes.map((q) => monthOf(q.createdAt))]
  const first = [shift(current, -12), ...dataMonths].sort()[0]
  const last = [shift(current, 12), ...dataMonths].sort().at(-1)!

  const months: MonthFigures[] = []
  for (let key = first; key <= last; key = shift(key, 1)) {
    const isCurrent = key === current
    const long = name(key, { month: 'long', year: 'numeric' })
    const year = Number(key.slice(0, 4))
    const inMonth = missions.filter((m) => monthOf(m.startDate) === key)

    const earned = sum(missions.filter((m) => delivered(m) && monthOf(m.startDate) >= `${year}-01` && monthOf(m.startDate) <= key).map(price))

    // This month shows the whole backlog (every past session not sent yet); other months only their own
    const scope = <T,>(list: T[], month: (x: T) => string) => (isCurrent ? list : list.filter((x) => month(x) === key))
    const drafts = sum(scope(invoices.filter(draftReady), invoiceMonth).map(gross))
    const toGenerate = sum(scope(missions.filter(unbilled), (m) => monthOf(m.startDate)).map(price))
    const sent = scope(invoices.filter((d) => d.status === 'sent'), invoiceMonth)

    months.push({
      key, label: long, short: name(key, { month: 'short' }), year, isCurrent,
      main: plan(key),
      next: plan(shift(key, 1)),
      earned: {
        title: `Earned — ${year}`,
        value: money(earned),
        detail: key < current ? `Delivered from January to ${name(key, { month: 'long' })}, excl. VAT` : 'Delivered so far, excl. VAT',
      },
      toSend: {
        title: isCurrent ? 'To send — all pending' : `To send — ${long}`,
        value: money(sum([...Object.entries(drafts), ...Object.entries(toGenerate)].map(([currency, value]) => ({ currency, value })))),
        detail: `${money(drafts)} in draft · ${money(toGenerate)} not yet generated`,
      },
      awaiting: {
        title: isCurrent ? 'Awaiting payment — all' : `Awaiting payment — ${long}`,
        value: money(sum(sent.map(gross))),
        detail: isCurrent ? 'Invoices sent, not yet paid' : 'This month’s sessions: sent, not yet paid',
      },
      quotes: quotes.filter((q) => monthOf(q.createdAt) === key).length,
      invoices: invoices.filter((d) => invoiceMonth(d) === key).length,
      providers: new Set(inMonth.map((m) => m.providerId)).size,
      sessions: inMonth.length,
    })
  }
  return months
}
