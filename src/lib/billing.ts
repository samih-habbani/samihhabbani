import { prisma } from '@/lib/prisma'
import { withProviderNames } from '@/lib/missions'
import { getFx } from '@/lib/fx'

// One card = one invoice waiting to be generated. By default: a provider's sessions
// of one month. A mission's billing group splits that month into separate invoices,
// and so do different currencies. Nothing is created until the user clicks.
export interface BillingCard {
  key: string
  providerId: number
  providerName: string
  month: string // YYYY-MM
  monthLabel: string
  group: string | null
  currency: string
  title: string
  total: string
  sessions: { id: number; title: string; clientName: string | null; date: string; amount: string | null }[]
  toBeConfirmed: { id: number; title: string; date: string }[] // same card, not confirmed yet → left out
  unpriced: boolean
  ready: boolean // true from the day of the last session
  gross: number // amount of the invoice incl. VAT, in the card's currency (priced sessions only)
  availableFrom: string
  applyVat: boolean // same VAT choice as the provider's latest invoice
  vatRate: number
}

const fmt = (n: number, cur: string) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${cur}`
const label = (d: Date, opts: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-GB', { ...opts, timeZone: 'UTC' })
const dayLabel = (d: Date) => label(d, { day: '2-digit', month: 'short', year: 'numeric' })

export async function getBillingQueue(): Promise<BillingCard[]> {
  const missions = await prisma.trainingMission.findMany({
    where: { invoiceId: null, status: { not: 'cancelled' } },
    orderBy: [{ startDate: 'asc' }, { startTime: 'asc' }, { id: 'asc' }],
  })
  if (missions.length === 0) return []
  const fx = await getFx()
  const aed = (n: number, cur: string) => (cur === 'AED' ? fmt(n, cur) : `${fmt(n, cur)} (${fmt(fx.toAed(n, cur), 'AED')})`)

  // Providers invoiced per client project (provider setting) instead of per month
  const projectProviders = new Set((await prisma.provider.findMany({ where: { trainingBillingMode: 'project' }, select: { id: true } })).map((p) => p.id))
  const norm = (v: string | null | undefined) => (v ?? '').trim().toLowerCase()

  const groups = new Map<string, Awaited<ReturnType<typeof withProviderNames>>>()
  for (const m of await withProviderNames(missions)) {
    // Per project: same client and same course (or same billing group when one is set), whatever the month
    const key = projectProviders.has(m.providerId)
      ? [m.providerId, 'project', m.currency, norm(m.clientName), norm(m.invoiceGroup) || norm(m.title)].join('|')
      : [m.providerId, m.startDate.toISOString().slice(0, 7), m.currency, norm(m.invoiceGroup)].join('|')
    groups.set(key, [...(groups.get(key) ?? []), m])
  }

  const providerIds = [...new Set(missions.map((m) => m.providerId))]
  const previous = await prisma.trainingInvoice.findMany({ where: { providerId: { in: providerIds } }, orderBy: { id: 'desc' }, select: { providerId: true, applyVat: true, vatRate: true } })
  // "Today" on the user's calendar (session dates are stored as plain days)
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date())

  const cards: (BillingCard & { lastDay: number })[] = []
  for (const [key, all] of groups) {
    const billable = all.filter((m) => m.status !== 'tbc')
    if (billable.length === 0) continue
    const first = billable[0]
    const lastDay = Math.max(...billable.map((m) => (m.endDate ?? m.startDate).getTime()))
    const perProject = projectProviders.has(first.providerId)
    // On a per-project card the badge shows the client; otherwise the billing group
    const group = perProject ? (first.clientName?.trim() || null) : (first.invoiceGroup?.trim() || null)
    const monthLabel = label(first.startDate, { month: 'long', year: 'numeric' })
    const vat = previous.find((i) => i.providerId === first.providerId)
    const when = (m: { startDate: Date; endDate: Date | null }) => (m.endDate && m.endDate.getTime() !== m.startDate.getTime() ? `${dayLabel(m.startDate)} → ${dayLabel(m.endDate)}` : dayLabel(m.startDate))
    cards.push({
      key,
      providerId: first.providerId,
      providerName: first.providerName ?? `#${first.providerId}`,
      month: first.startDate.toISOString().slice(0, 7),
      monthLabel,
      group,
      currency: first.currency,
      title: billable.length === 1 || perProject ? first.title : `Training sessions – ${monthLabel}${group ? ` – ${group}` : ''}`,
      total: aed(billable.reduce((a, m) => a + (m.priceTotal ?? 0), 0), first.currency),
      sessions: billable.map((m) => ({
        id: m.id, title: m.title, clientName: m.clientName,
        date: when(m),
        amount: m.priceTotal != null ? fmt(m.priceTotal, m.currency) : null,
      })),
      toBeConfirmed: all.filter((m) => m.status === 'tbc').map((m) => ({ id: m.id, title: m.title, date: when(m) })),
      unpriced: billable.some((m) => m.priceTotal == null),
      ready: new Date(lastDay).toISOString().slice(0, 10) <= today,
      availableFrom: dayLabel(new Date(lastDay)),
      gross: billable.reduce((a, m) => a + (m.priceTotal ?? 0), 0) * (1 + (vat?.applyVat ? vat.vatRate : 0) / 100),
      applyVat: vat?.applyVat ?? false,
      vatRate: vat?.applyVat ? vat.vatRate : 0,
      lastDay,
    })
  }
  // Chronological: oldest month first, then the order in which cards become ready
  return cards.sort((a, b) => a.month.localeCompare(b.month) || a.lastDay - b.lastDay || a.providerName.localeCompare(b.providerName))
}
