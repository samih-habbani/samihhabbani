'use client'

import { useState } from 'react'
import { FileDown, Pencil, Receipt, Sparkles } from 'lucide-react'
import type { BillingCard } from '@/lib/billing'
import { Badge, Button, ButtonLink, Card, EmptyState, Notice } from './ui'

const font: React.CSSProperties = { fontFamily: 'var(--font-lora)' }

// Link that opens the invoice form pre-filled with a card, to change it before generating
export const customizeHref = (c: BillingCard) => `/admin/dashboard/invoices?${new URLSearchParams({
  new: '1', providerId: String(c.providerId), providerName: c.providerName, missions: c.sessions.map((s) => s.id).join(','),
  title: c.title, ...(c.applyVat ? { vat: String(c.vatRate) } : {}),
})}`

interface Props {
  cards: BillingCard[] | null
  // called after an invoice was generated, so the page can refresh its figures
  onGenerated: () => void
  // open the form in place; without it, "Edit before generating" navigates to the invoices page
  onCustomize?: (card: BillingCard) => void
}

export default function BillingQueue({ cards, onGenerated, onCustomize }: Props) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<{ id: number; number: string } | null>(null)

  const generate = async (c: BillingCard) => {
    if (!confirm(`Generate the invoice for ${c.providerName} — ${c.monthLabel}${c.group ? ` (${c.group})` : ''}?\n\n${c.sessions.length} session(s), ${c.total}. It is created as a draft and takes the next invoice number.`)) return
    setBusy(c.key)
    setError('')
    setCreated(null)
    try {
      const res = await fetch('/api/admin/invoices', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId: c.providerId, title: c.title, currency: c.currency, missionIds: c.sessions.map((s) => s.id), applyVat: c.applyVat, vatRate: c.vatRate, status: 'draft' }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setError(data.error || 'Failed to generate the invoice'); return }
      setCreated({ id: data.id, number: data.invoiceNumber })
      onGenerated()
    } catch {
      setError('An error occurred. Please try again.')
    } finally {
      setBusy(null)
    }
  }

  const readyCount = cards?.filter((c) => c.ready).length ?? 0

  return (
    <Card style={{ overflow: 'hidden' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '18px 24px', borderBottom: '1px solid rgba(184,151,74,0.12)', fontFamily: 'var(--font-cormorant)', fontSize: 20, color: '#f5eedd' }}>
        <span>Invoices to generate</span>
        {readyCount > 0 && <Badge tone="gold">{readyCount} ready</Badge>}
      </div>

      {(error || created) && (
        <div style={{ padding: '14px 24px 0' }}>
          {error && <Notice tone="error">{error}</Notice>}
          {created && (
            <Notice tone="success">
              Invoice {created.number} generated as a draft.{' '}
              <a href={`/api/admin/invoices/${created.id}/pdf`} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', fontWeight: 700 }}>Download PDF ↗</a>{' · '}
              <a href={`/admin/dashboard/invoices?edit=${created.id}`} style={{ color: 'inherit', fontWeight: 700 }}>Edit</a>
            </Notice>
          )}
        </div>
      )}

      {!cards ? (
        <div style={{ ...font, fontSize: 13, color: '#8f8f7f', padding: '32px 24px', textAlign: 'center' }}>Loading…</div>
      ) : cards.length === 0 ? (
        <EmptyState icon={Receipt} title="Nothing to generate" description="Every confirmed session is already on an invoice." />
      ) : cards.map((c) => {
        const blocked = !c.ready || c.unpriced
        return (
          <div key={c.key} style={{ padding: '16px 24px', borderBottom: '1px solid rgba(184,151,74,0.08)', opacity: c.ready ? 1 : 0.65 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 10 }}>
              <div style={{ ...font, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, color: '#f5eedd', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {c.providerName} <span style={{ color: '#8f8f7f', fontWeight: 400 }}>— {c.monthLabel}</span>
                  {c.group && <Badge tone="blue">{c.group}</Badge>}
                </div>
                <div style={{ fontSize: 12.5, color: '#d4b472' }}>{c.sessions.length} session{c.sessions.length > 1 ? 's' : ''} · {c.total}</div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                {!c.ready && <Badge tone="neutral">available from {c.availableFrom}</Badge>}
                {c.ready && (onCustomize
                  ? <Button size="sm" variant="ghost" onClick={() => onCustomize(c)}><Pencil size={13} /> Edit before generating</Button>
                  : <ButtonLink href={customizeHref(c)} variant="ghost" newTab={false}><Pencil size={13} /> Edit before generating</ButtonLink>)}
                <Button size="sm" variant="primary" disabled={blocked || busy !== null} onClick={() => generate(c)}>
                  {busy === c.key ? <><FileDown size={13} /> Generating…</> : <><Sparkles size={13} /> Generate invoice</>}
                </Button>
              </div>
            </div>
            {c.sessions.map((s) => (
              <div key={s.id} style={{ ...font, display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 12, color: '#8f8f7f', padding: '2px 0' }}>
                <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={[s.title, s.clientName].filter(Boolean).join(' · ')}>{s.date} · {s.title}{s.clientName ? ` · ${s.clientName}` : ''}</span>
                <span style={{ flexShrink: 0, color: s.amount ? '#d8d8cc' : '#e08080' }}>{s.amount ?? 'no price'}</span>
              </div>
            ))}
            {c.unpriced && <div style={{ ...font, fontSize: 12, color: '#e08080', marginTop: 8 }}>Add a price to every session before generating.</div>}
            {c.toBeConfirmed.map((s) => (
              <a key={s.id} href={`/admin/dashboard/missions?edit=${s.id}`} title="Not included in the invoice — open the mission" style={{ ...font, display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 12, color: '#6b6b60', padding: '2px 0', textDecoration: 'none' }}>
                <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.date} · {s.title}</span>
                <span style={{ flexShrink: 0, color: '#9db3cc' }}>to be confirmed — not included</span>
              </a>
            ))}
          </div>
        )
      })}
    </Card>
  )
}
