import { prisma } from '@/lib/prisma'
import { requireSession } from '@/lib/session'
import { withProviderNames } from '@/lib/missions'

// Values offered by the filters of the missions list: only those actually used by a mission.
export async function GET() {
  const session = await requireSession()
  if (session instanceof Response) return session
  try {
    const missions = await prisma.trainingMission.findMany({ orderBy: { startDate: 'desc' } })
    // the same client typed with different capitals or spaces is listed once
    const clients = new Map<string, string>()
    for (const m of missions) {
      const name = m.clientName?.trim()
      if (name && !/^-+$/.test(name) && !clients.has(name.toLowerCase())) clients.set(name.toLowerCase(), name)
    }
    const providers = new Map<number, string>()
    for (const m of await withProviderNames(missions)) providers.set(m.providerId, m.providerName ?? `#${m.providerId}`)
    return Response.json({
      clients: [...clients.values()].sort((a, b) => a.localeCompare(b)),
      providers: [...providers].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
    })
  } catch (error) {
    console.error('Mission filters error:', error)
    return Response.json({ error: 'Failed to load filters' }, { status: 500 })
  }
}
