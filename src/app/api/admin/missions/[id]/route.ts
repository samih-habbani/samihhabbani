import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { requireSession } from '@/lib/session'
import { parseMissionBody } from '@/lib/missions'
import { findMissionLine, readLines, summarizeLines } from '@/lib/training-docs'

type Ctx = { params: Promise<{ id: string }> }
const parseId = async (ctx: Ctx) => parseInt((await ctx.params).id)

export async function GET(_req: Request, ctx: Ctx) {
  const session = await requireSession()
  if (session instanceof Response) return session
  const mission = await prisma.trainingMission.findUnique({ where: { id: await parseId(ctx) } })
  return mission ? Response.json(mission) : Response.json({ error: 'Mission not found' }, { status: 404 })
}

export async function PUT(request: Request, ctx: Ctx) {
  const session = await requireSession()
  if (session instanceof Response) return session
  try {
    const id = await parseId(ctx)
    const existing = await prisma.trainingMission.findUnique({ where: { id }, select: { invoiceId: true } })
    if (!existing) return Response.json({ error: 'Mission not found' }, { status: 404 })
    const parsed = parseMissionBody(await request.json().catch(() => null))
    if ('error' in parsed) return Response.json({ error: parsed.error }, { status: 400 })
    // Once billed, the amounts are frozen on the invoice — keep the mission consistent with it.
    if (existing.invoiceId) return Response.json({ error: 'This mission is already invoiced and can no longer be edited.' }, { status: 409 })
    const provider = await prisma.provider.findUnique({ where: { id: parsed.data.providerId }, select: { id: true } })
    if (!provider) return Response.json({ error: 'Provider not found' }, { status: 404 })
    return Response.json(await prisma.trainingMission.update({ where: { id }, data: { ...parsed.data, updatedAt: new Date() } }))
  } catch (error) {
    console.error('Update mission error:', error)
    return Response.json({ error: 'Failed to update mission' }, { status: 500 })
  }
}

// Any mission can be deleted. If it's on an invoice, the first call only explains what
// will happen to that invoice; the caller confirms with ?confirm=1.
//  · draft invoice → its line is removed and the totals recalculated (an emptied draft is deleted)
//  · sent / paid   → the issued invoice is left exactly as it is
export async function DELETE(request: Request, ctx: Ctx) {
  const session = await requireSession()
  if (session instanceof Response) return session
  try {
    const id = await parseId(ctx)
    const mission = await prisma.trainingMission.findUnique({ where: { id } })
    if (!mission) return Response.json({ error: 'Mission not found' }, { status: 404 })

    const invoice = mission.invoiceId ? await prisma.trainingInvoice.findUnique({ where: { id: mission.invoiceId } }) : null
    const lines = readLines(invoice?.lines)
    const index = findMissionLine(lines, mission)
    const draft = invoice?.status === 'draft'
    const rest = draft && index >= 0 ? lines.filter((_, i) => i !== index) : null
    const dropDraft = rest !== null && rest.length === 0

    if (invoice && new URL(request.url).searchParams.get('confirm') !== '1') {
      const effect = !draft
        ? `It is billed on ${invoice.invoiceNumber} (${invoice.status}). The invoice stays exactly as it is; only the mission disappears from your calendar and figures.`
        : dropDraft
          ? `It is the only line of the draft ${invoice.invoiceNumber}: that draft will be deleted too, and its number is not reused.`
          : rest
            ? `Its line will be removed from the draft ${invoice.invoiceNumber} and the total recalculated.`
            : `It is linked to the draft ${invoice.invoiceNumber}, but no matching line was found: the draft is left as it is — please check it.`
      return Response.json({ confirm: `Delete mission "${mission.title}"?\n\n${effect}` }, { status: 409 })
    }

    await prisma.$transaction(async (tx) => {
      if (invoice && dropDraft) {
        await tx.trainingMission.updateMany({ where: { invoiceId: invoice.id }, data: { invoiceId: null, updatedAt: new Date() } })
        await tx.trainingInvoice.delete({ where: { id: invoice.id } })
        if (invoice.quoteId) await tx.trainingQuote.updateMany({ where: { id: invoice.quoteId, invoiceId: invoice.id }, data: { status: 'accepted', invoiceId: null, updatedAt: new Date() } })
      } else if (invoice && index >= 0) {
        // keep no pointer to a session that no longer exists
        const next = rest ?? lines.map((l, i) => (i === index ? { ...l, missionId: null } : l))
        await tx.trainingInvoice.update({
          where: { id: invoice.id },
          data: { lines: next as unknown as Prisma.InputJsonValue, ...(rest ? summarizeLines(rest) : {}), updatedAt: new Date() },
        })
      }
      await tx.trainingTask.updateMany({ where: { missionId: id }, data: { missionId: null, updatedAt: new Date() } })
      await tx.trainingMission.delete({ where: { id } })
    }, { maxWait: 10000, timeout: 30000 })
    return Response.json({ success: true })
  } catch (error) {
    console.error('Delete mission error:', error)
    return Response.json({ error: 'Failed to delete mission' }, { status: 500 })
  }
}
