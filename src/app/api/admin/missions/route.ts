import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { requireSession } from '@/lib/session'
import { parseMissionBody, withProviderNames } from '@/lib/missions'

export async function GET(request: Request) {
  const session = await requireSession()
  if (session instanceof Response) return session
  try {
    const sp = new URL(request.url).searchParams
    const where: Prisma.TrainingMissionWhereInput = {}

    // Calendar window: every mission overlapping [from, to]
    const from = sp.get('from'), to = sp.get('to')
    if (from && to) {
      const f = new Date(`${from}T00:00:00.000Z`), t = new Date(`${to}T23:59:59.999Z`)
      if (Number.isNaN(f.getTime()) || Number.isNaN(t.getTime())) return Response.json({ error: 'Invalid dates' }, { status: 400 })
      where.startDate = { lte: t }
      where.OR = [{ endDate: { gte: f } }, { endDate: null, startDate: { gte: f } }]
    }

    // Missions shown in the invoice form (free ones, or already on invoice `forInvoice`). Those
    // "to be confirmed" are listed too, so the form can grey them out: they can't be billed.
    const providerId = parseInt(sp.get('providerId') || '')
    if (providerId) where.providerId = providerId
    if (sp.get('available') === '1') {
      const forInvoice = parseInt(sp.get('forInvoice') || '') || -1
      where.status = { not: 'cancelled' }
      where.AND = [{ OR: [{ invoiceId: null }, { invoiceId: forInvoice }] }]
    }

    // List filters: date range (either bound optional) and end client
    const extra: Prisma.TrainingMissionWhereInput[] = []
    for (const bound of ['dateFrom', 'dateTo'] as const) {
      const value = sp.get(bound)
      if (!value) continue
      const d = new Date(`${value}T00:00:00.000Z`)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(d.getTime())) return Response.json({ error: 'Invalid dates' }, { status: 400 })
      // a mission spanning several days matches as soon as it overlaps the range
      extra.push(bound === 'dateTo' ? { startDate: { lte: d } } : { OR: [{ endDate: { gte: d } }, { endDate: null, startDate: { gte: d } }] })
    }
    const client = (sp.get('client') || '').trim().slice(0, 200)
    if (client) extra.push({ clientName: { equals: client, mode: 'insensitive' } })
    if (extra.length) where.AND = [...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []), ...extra]

    // List filters: free-text search (title, client, location, description, provider) and status
    const q = (sp.get('q') || '').trim().slice(0, 100)
    const statusFilter = sp.get('status')
    if (statusFilter && ['planned', 'done', 'cancelled', 'tbc'].includes(statusFilter) && sp.get('available') !== '1') where.status = statusFilter
    if (q) {
      const ci = { contains: q, mode: 'insensitive' as const }
      const matching = await prisma.provider.findMany({
        where: { type: { contains: 'training', mode: 'insensitive' }, OR: [{ company: ci }, { name: ci }, { firstName: ci }] },
        select: { id: true },
        take: 200,
      })
      const search: Prisma.TrainingMissionWhereInput = {
        OR: [{ title: ci }, { clientName: ci }, { location: ci }, { description: ci }, { providerId: { in: matching.map((p) => p.id) } }],
      }
      where.AND = [...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []), search]
    }

    const page = Math.max(1, parseInt(sp.get('page') || '1') || 1)
    const limit = from && to ? 500 : Math.min(100, parseInt(sp.get('limit') || '20') || 20)
    const [missions, total] = await Promise.all([
      prisma.trainingMission.findMany({ where, orderBy: { startDate: from && to ? 'asc' : 'desc' }, skip: from && to ? 0 : (page - 1) * limit, take: limit }),
      prisma.trainingMission.count({ where }),
    ])
    return Response.json({ missions: await withProviderNames(missions), currentPage: page, totalPages: Math.max(1, Math.ceil(total / limit)), total })
  } catch (error) {
    console.error('List missions error:', error)
    return Response.json({ error: 'Failed to fetch missions' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const session = await requireSession()
  if (session instanceof Response) return session
  try {
    const body = await request.json().catch(() => null)
    const parsed = parseMissionBody(body)
    if ('error' in parsed) return Response.json({ error: parsed.error }, { status: 400 })
    const provider = await prisma.provider.findUnique({ where: { id: parsed.data.providerId }, select: { id: true } })
    if (!provider) return Response.json({ error: 'Provider not found' }, { status: 404 })
    const mission = await prisma.trainingMission.create({ data: parsed.data })
    return Response.json(mission, { status: 201 })
  } catch (error) {
    console.error('Create mission error:', error)
    return Response.json({ error: 'Failed to create mission' }, { status: 500 })
  }
}
