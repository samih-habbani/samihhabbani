import { prisma } from '@/lib/prisma'
import { grossTotal } from '@/lib/training-docs'
import { withProviderNames } from '@/lib/missions'
import { getBillingQueue } from '@/lib/billing'
import { getFx } from '@/lib/fx'
import { buildMonthFigures } from '@/lib/overview-months'
import OverviewView, { type OverviewItem } from '@/components/admin/OverviewView'

export const dynamic = 'force-dynamic'

const fmt = (n: number, cur: string) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${cur}`
export default async function OverviewPage() {
  const fx = await getFx()
  // Every figure on this page is shown in AED (converted from the document's own currency)
  // An amount in AED, with the original in brackets when it was converted
  const aed = (n: number, cur: string) => (cur === 'AED' ? fmt(n, 'AED') : `${fmt(fx.toAed(n, cur), 'AED')} (${fmt(n, cur)})`)
  // "Today" on the user's calendar (session dates are stored as plain days)
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date())
  const endOfToday = new Date(`${today}T23:59:59.999Z`)

  const [providers, recentInvoices, recentQuotes, allInvoices, allQuotes, missions, billing] = await Promise.all([
    prisma.provider.count({ where: { type: { contains: 'training', mode: 'insensitive' } } }),
    prisma.trainingInvoice.findMany({ orderBy: { id: 'desc' }, take: 5 }),
    prisma.trainingQuote.findMany({ orderBy: { id: 'desc' }, take: 5 }),
    prisma.trainingInvoice.findMany({ orderBy: { id: 'desc' } }),
    prisma.trainingQuote.findMany({ select: { createdAt: true } }),
    prisma.trainingMission.findMany({ where: { status: { not: 'cancelled' } }, orderBy: [{ startDate: 'asc' }, { id: 'asc' }] }),
    getBillingQueue(),
  ])
  const tbcMissions = missions.filter((m) => m.status === 'tbc')
  const draftInvoices = allInvoices.filter((i) => i.status === 'draft')
  // A draft only becomes "to send" once its last session has taken place
  const isReady = (d: { endDate: Date | null; startDate: Date | null }) => (d.endDate ?? d.startDate ?? new Date(0)) <= endOfToday
  const months = buildMonthFigures({ today, missions, invoices: allInvoices, quotes: allQuotes, toAed: fx.toAed })

  // Every mission whose date is still "to be confirmed", soonest first
  const shortDate = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })
  const tbcNamed = await withProviderNames(tbcMissions)
  const toConfirm = tbcNamed.map((m) => ({
    id: m.id,
    title: m.title,
    providerName: m.providerName ?? `#${m.providerId}`,
    clientName: m.clientName,
    location: m.location,
    date: m.endDate && m.endDate.getTime() !== m.startDate.getTime() ? `${shortDate(m.startDate)} → ${shortDate(m.endDate)}` : shortDate(m.startDate),
    time: m.startTime ? `${m.startTime}${m.endTime ? `–${m.endTime}` : ''}` : null,
    amount: m.priceTotal != null ? aed(m.priceTotal, m.currency) : null,
    past: m.startDate <= endOfToday,
  }))

  const toItem = (d: { id: number; billToName: string | null; title: string; status: string; priceTotal: number | null; applyVat: boolean; vatRate: number; currency: string }, number: string): OverviewItem => ({
    id: d.id, number, billTo: d.billToName, title: d.title, status: d.status, amount: aed(grossTotal(d), d.currency),
  })

  return (
    <OverviewView
      data={{
        months,
        fxNote: fx.note,
        providers,
        invoices: recentInvoices.map((i) => toItem(i, i.invoiceNumber)),
        quotes: recentQuotes.map((q) => toItem(q, q.quoteNumber)),
        billing,
        toConfirm,
        drafts: draftInvoices.map((i) => ({
          ...toItem(i, i.invoiceNumber),
          note: isReady(i) ? 'Ready to send' : `Not ready — sessions until ${(i.endDate ?? i.startDate)!.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' })}`,
          ready: isReady(i),
        })),
      }}
    />
  )
}
