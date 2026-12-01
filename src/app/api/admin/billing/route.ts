import { requireSession } from '@/lib/session'
import { getBillingQueue } from '@/lib/billing'

export async function GET() {
  const session = await requireSession()
  if (session instanceof Response) return session
  try {
    return Response.json({ cards: await getBillingQueue() })
  } catch (error) {
    console.error('Billing queue error:', error)
    return Response.json({ error: 'Failed to load invoices to generate' }, { status: 500 })
  }
}
