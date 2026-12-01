'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Plus, Save, Trash2 } from 'lucide-react'
import { Badge, Button, Card, Field, Notice, Section, SelectField, TextArea, TextField } from './ui'
import ProviderPicker, { type ProviderLite } from './ProviderPicker'
import type { DocRow } from './DocumentForm'

// An invoice is a list of lines. A line either bills a session (missionId) or is typed by
// hand. Every line can be corrected here; the mission itself is left untouched.
interface Line {
  key: string
  missionId: number | null
  title: string; description: string; topic: string; clientName: string; location: string
  participants: string
  startDate: string; endDate: string; startTime: string; endTime: string
  hours: string; hourlyRate: string; amount: string
}

interface Session {
  id: number; title: string; description: string | null; clientName: string | null; location: string | null; participants: number | null
  startDate: string; endDate: string | null; startTime: string | null; endTime: string | null
  hours: number | null; hourlyRate: number | null; priceTotal: number | null; currency: string; invoiceId: number | null; invoiceGroup: string | null; status: string
}

export interface InvoicePreset { provider: ProviderLite; missionIds: number[]; title?: string; vatRate?: number }

const day = (iso?: string | null) => (iso ? iso.slice(0, 10) : '')
const text = (v: unknown) => (v == null ? '' : String(v))
const fmt = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const round2 = (n: number) => Math.round(n * 100) / 100
const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })

let seq = 0
const blank = (): Line => ({ key: `l${++seq}`, missionId: null, title: '', description: '', topic: '', clientName: '', location: '', participants: '', startDate: '', endDate: '', startTime: '', endTime: '', hours: '', hourlyRate: '', amount: '' })

// Same shape for a session and for a stored invoice line (the latter uses `amount`)
const toLine = (s: Partial<Record<keyof Line, unknown>> & { priceTotal?: number | null }, missionId: number | null): Line => ({
  ...blank(), missionId,
  title: text(s.title), description: text(s.description), topic: text(s.topic), clientName: text(s.clientName), location: text(s.location),
  participants: text(s.participants), startDate: day(s.startDate as string | null), endDate: day(s.endDate as string | null),
  startTime: text(s.startTime), endTime: text(s.endTime), hours: text(s.hours), hourlyRate: text(s.hourlyRate), amount: text(s.amount ?? s.priceTotal),
})

// Lines of an existing invoice. Older invoices don't record which session each line bills,
// so match them on date + title (then date alone).
function storedLines(doc: DocRow, sessions: Session[]): Line[] {
  const stored = (Array.isArray(doc.lines) ? doc.lines : []) as (Partial<Record<keyof Line, unknown>> & { missionId?: number | null })[]
  if (stored.length === 0) return [toLine({ ...doc, amount: doc.priceTotal } as never, null)]
  const free = sessions.filter((s) => s.invoiceId === doc.id)
  const take = (match: (s: Session) => boolean) => {
    const i = free.findIndex(match)
    return i < 0 ? null : free.splice(i, 1)[0].id
  }
  const ids = stored.map((l) => (l.missionId ? take((s) => s.id === l.missionId) : null))
  // lines that were typed by hand or whose session was deleted stay unlinked
  const legacy = stored.every((l) => l.missionId === undefined)
  if (legacy) {
    stored.forEach((l, i) => { if (!ids[i]) ids[i] = take((s) => day(s.startDate) === day(l.startDate as string) && s.title === l.title) })
    stored.forEach((l, i) => { if (!ids[i]) ids[i] = take((s) => day(s.startDate) === day(l.startDate as string)) })
  }
  return stored.map((l, i) => toLine(l, ids[i]))
}

const byDate = (a: Line, b: Line) => (a.startDate || '9999').localeCompare(b.startDate || '9999')

interface Props {
  doc: DocRow | null
  initialProvider: ProviderLite | null
  preset?: InvoicePreset | null
  onSaved: (saved: { id: number; number: string }) => void
  onCancel: () => void
}

export default function InvoiceForm({ doc, initialProvider, preset, onSaved, onCancel }: Props) {
  const [provider, setProvider] = useState<ProviderLite | null>(initialProvider)
  const [f, setF] = useState({
    title: doc?.title ?? preset?.title ?? '',
    currency: doc?.currency ?? 'AED',
    applyVat: doc?.applyVat ?? Boolean(preset?.vatRate),
    vatRate: String(doc?.vatRate || preset?.vatRate || 5),
    status: doc?.status ?? 'draft',
    notes: doc?.notes ?? '',
    dueDate: day(doc?.dueDate),
  })
  const set = (patch: Partial<typeof f>) => setF((prev) => ({ ...prev, ...patch }))
  const [lines, setLines] = useState<Line[]>([])
  const [open, setOpen] = useState<string[]>([])
  // null while loading — saving is blocked until the lines are in place
  const [sessions, setSessions] = useState<Session[] | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const initialised = useRef(false)
  const providerId = provider?.id

  useEffect(() => {
    if (!providerId) return
    const ctrl = new AbortController()
    fetch(`/api/admin/missions?available=1&providerId=${providerId}&forInvoice=${doc?.id ?? ''}&limit=100`, { signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error()
        const list: Session[] = (await r.json()).missions.sort((a: Session, b: Session) => a.startDate.localeCompare(b.startDate))
        setSessions(list)
        if (initialised.current) return
        initialised.current = true
        if (doc) setLines(storedLines(doc, list))
        else setLines(list.filter((s) => preset?.missionIds.includes(s.id) && s.status !== 'tbc').map((s) => toLine(s, s.id)))
      })
      .catch((e) => { if (e.name !== 'AbortError') setError('Could not load the sessions. Close the form and try again.') })
    return () => ctrl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providerId])

  const changeProvider = (p: ProviderLite | null) => {
    if (p?.id !== provider?.id) { setSessions(null); setLines([]); initialised.current = true }
    setProvider(p)
  }

  const picked = new Set(lines.flatMap((l) => (l.missionId ? [l.missionId] : [])))
  const lockedCurrency = sessions?.find((s) => picked.has(s.id))?.currency
  const currency = lockedCurrency ?? f.currency

  const toggle = (s: Session, on: boolean) => {
    setLines((prev) => (on ? [...prev, toLine(s, s.id)].sort(byDate) : prev.filter((l) => l.missionId !== s.id)))
  }
  const edit = (key: string, patch: Partial<Line>) => setLines((prev) => prev.map((l) => {
    if (l.key !== key) return l
    const next = { ...l, ...patch }
    const h = parseFloat(next.hours), r = parseFloat(next.hourlyRate)
    // hours/rate drive the amount; an amount typed by hand drops a rate that no longer matches
    if (('hours' in patch || 'hourlyRate' in patch) && Number.isFinite(h) && Number.isFinite(r)) next.amount = String(round2(h * r))
    if ('amount' in patch && Number.isFinite(h) && Number.isFinite(r) && round2(h * r) !== parseFloat(next.amount)) next.hourlyRate = ''
    return next
  }))

  const subtotal = lines.reduce((a, l) => a + (parseFloat(l.amount) || 0), 0)
  const rate = f.applyVat ? parseFloat(f.vatRate) || 0 : 0
  const vat = subtotal * (rate / 100)
  const loading = Boolean(provider) && sessions === null

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (!provider) { setError('Please select the provider to bill.'); return }
    if (lines.length === 0) { setError('Tick at least one session or add a line.'); return }
    setSaving(true)
    try {
      const res = await fetch(doc ? `/api/admin/invoices/${doc.id}` : '/api/admin/invoices', {
        method: doc ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerId: provider.id, title: f.title, currency, applyVat: f.applyVat, vatRate: f.vatRate,
          status: f.status, notes: f.notes, dueDate: f.dueDate, lines,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setError(data.error || 'Failed to save'); return }
      onSaved({ id: data.id, number: data.invoiceNumber })
    } catch {
      setError('An error occurred. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const font: React.CSSProperties = { fontFamily: 'var(--font-lora)' }
  const full: React.CSSProperties = { gridColumn: '1 / -1' }
  const box: React.CSSProperties = { borderRadius: 8, border: '1px solid rgba(184,151,74,0.15)', padding: '10px 14px' }
  const input = (l: Line, k: keyof Line, label: string, type = 'text') => (
    <Field label={label}>
      <TextField type={type} step={type === 'number' ? '0.01' : undefined} min={type === 'number' ? 0 : undefined} value={l[k] as string} onChange={(e) => edit(l.key, { [k]: e.target.value } as Partial<Line>)} />
    </Field>
  )

  return (
    <Card style={{ maxWidth: 860, padding: 36 }}>
      <h2 style={{ fontFamily: 'var(--font-cormorant)', fontWeight: 400, fontSize: 26, color: '#f5eedd', margin: '0 0 6px' }}>{doc ? 'Edit Invoice' : 'New Invoice'}</h2>
      <p style={{ ...font, fontSize: 13, color: '#8f8f7f', margin: '0 0 28px' }}>Tick the sessions to bill, then correct any line before saving.</p>

      {doc && doc.status !== 'draft' && (
        <Notice tone="error">This invoice is already marked “{doc.status}”. Saving changes its PDF — send the new version to your provider.</Notice>
      )}
      {error && <Notice tone="error">{error}</Notice>}

      <form onSubmit={submit}>
        <Section title="Billed to">
          <div style={full}><Field label="Provider *"><ProviderPicker value={provider} onChange={changeProvider} /></Field></div>
          <div style={full}><Field label="Invoice title" hint="Used in your list. Leave empty to fill it automatically."><TextField value={f.title} onChange={(e) => set({ title: e.target.value })} maxLength={200} /></Field></div>
        </Section>

        {provider && (
          <Section title="Sessions">
            <div style={{ ...full, display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 340, overflowY: 'auto' }}>
              {loading && <div style={{ ...font, fontSize: 12.5, color: '#8f8f7f' }}>Loading…</div>}
              {sessions?.length === 0 && <div style={{ ...font, fontSize: 12.5, color: '#8f8f7f' }}>No billable session for this provider. Sessions already invoiced or cancelled are hidden — you can still add a line by hand.</div>}
              {sessions?.map((s) => {
                const on = picked.has(s.id)
                // not confirmed yet → visible as a reminder, but it can't be ticked
                const unconfirmed = !on && s.status === 'tbc'
                const blocked = unconfirmed || (!on && Boolean(lockedCurrency) && s.currency !== lockedCurrency)
                return (
                  <label key={s.id} title={unconfirmed ? 'To be confirmed: confirm the mission before billing it' : undefined} style={{ ...box, ...font, display: 'flex', alignItems: 'center', gap: 12, cursor: blocked ? 'not-allowed' : 'pointer', opacity: blocked ? 0.45 : 1, flexShrink: 0, background: on ? 'rgba(184,151,74,0.1)' : 'rgba(184,151,74,0.03)' }}>
                    <input type="checkbox" checked={on} disabled={blocked} onChange={(e) => toggle(s, e.target.checked)} style={{ accentColor: '#b8974a', cursor: blocked ? 'not-allowed' : 'pointer' }} />
                    <span style={{ fontSize: 12, color: '#8f8f7f', flexShrink: 0, width: 82 }}>{shortDate(s.startDate)}</span>
                    <span style={{ fontSize: 13, color: '#f5eedd', flex: 1, minWidth: 0 }}>{s.title}{s.clientName ? <span style={{ color: '#8f8f7f' }}> · {s.clientName}</span> : null}{s.invoiceGroup ? <span style={{ color: '#9db3cc' }}> · {s.invoiceGroup}</span> : null}</span>
                    {unconfirmed && <Badge tone="blue">to be confirmed</Badge>}
                    <span style={{ fontSize: 12.5, color: '#d8d8cc', flexShrink: 0 }}>{s.priceTotal != null ? `${fmt(s.priceTotal)} ${s.currency}` : 'no price'}</span>
                  </label>
                )
              })}
            </div>
          </Section>
        )}

        <Section title={`Invoice lines (${lines.length})`}>
          <div style={{ ...full, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {lines.map((l) => {
              const expanded = open.includes(l.key) || (!l.missionId && !l.title)
              return (
                <div key={l.key} style={{ ...box, background: 'rgba(6,9,15,0.4)' }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <div style={{ flex: '3 1 260px' }}><TextField aria-label="Line title" placeholder="Line title" value={l.title} onChange={(e) => edit(l.key, { title: e.target.value })} required maxLength={200} /></div>
                    <div style={{ flex: '1 1 110px' }}><TextField aria-label="Line amount" placeholder="Amount" type="number" step="0.01" min={0} value={l.amount} onChange={(e) => edit(l.key, { amount: e.target.value })} required /></div>
                    <span style={{ ...font, fontSize: 12, color: '#8f8f7f' }}>{currency}</span>
                    <Button type="button" size="sm" variant="ghost" title="Line details" aria-expanded={expanded} onClick={() => setOpen((prev) => (prev.includes(l.key) ? prev.filter((k) => k !== l.key) : [...prev, l.key]))}>{expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />} Details</Button>
                    <Button type="button" size="sm" variant="danger" title="Remove this line" onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}><Trash2 size={13} /></Button>
                  </div>
                  {!expanded && (l.startDate || l.clientName) && <div style={{ ...font, fontSize: 11.5, color: '#6b6b60', marginTop: 6 }}>{[l.startDate && shortDate(l.startDate), l.clientName].filter(Boolean).join(' · ')}</div>}
                  {expanded && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 14, marginTop: 14 }}>
                      <div style={full}><Field label="Description"><TextArea value={l.description} onChange={(e) => edit(l.key, { description: e.target.value })} style={{ minHeight: 56 }} /></Field></div>
                      {input(l, 'clientName', 'Client site')}{input(l, 'location', 'Location')}{input(l, 'topic', 'Topic')}{input(l, 'participants', 'Participants', 'number')}
                      {input(l, 'startDate', 'Start date', 'date')}{input(l, 'endDate', 'End date', 'date')}{input(l, 'startTime', 'Start time', 'time')}{input(l, 'endTime', 'End time', 'time')}
                      {input(l, 'hours', 'Hours', 'number')}{input(l, 'hourlyRate', 'Rate per hour', 'number')}
                    </div>
                  )}
                </div>
              )
            })}
            <div><Button type="button" size="sm" variant="secondary" disabled={loading} onClick={() => setLines((prev) => [...prev, blank()])}><Plus size={13} /> Add a line by hand</Button></div>
          </div>
        </Section>

        <Section title="Pricing">
          <Field label="Currency" hint={lockedCurrency ? 'Set by the sessions billed.' : undefined}>
            <SelectField value={currency} disabled={Boolean(lockedCurrency)} onChange={(v) => set({ currency: v })}>
              <option value="AED">AED</option><option value="EUR">EUR</option><option value="USD">USD</option>
            </SelectField>
          </Field>
          <div style={full}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', ...box, background: 'rgba(184,151,74,0.04)' }}>
              <input type="checkbox" checked={f.applyVat} onChange={(e) => set({ applyVat: e.target.checked })} style={{ width: 16, height: 16, accentColor: '#b8974a', cursor: 'pointer' }} />
              <span style={{ ...font, fontSize: 13, color: '#d8d8cc' }}>Apply VAT (Dubai standard rate is 5%)</span>
              {f.applyVat && (
                <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <TextField type="number" step="0.1" min={0} max={100} value={f.vatRate} onChange={(e) => set({ vatRate: e.target.value })} style={{ width: 90, padding: '6px 10px' }} />
                  <span style={{ ...font, fontSize: 13, color: '#8f8f7f' }}>%</span>
                </span>
              )}
            </label>
          </div>
          <div style={{ ...full, ...font, fontSize: 13, color: '#d8d8cc', background: 'rgba(6,9,15,0.5)', border: '1px solid rgba(184,151,74,0.2)', borderRadius: 8, padding: '14px 18px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#8f8f7f' }}>Subtotal</span><span>{fmt(subtotal)} {currency}</span></div>
            {f.applyVat && <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}><span style={{ color: '#8f8f7f' }}>VAT ({rate}%)</span><span>{fmt(vat)} {currency}</span></div>}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10, paddingTop: 10, borderTop: '1px solid rgba(184,151,74,0.15)', fontWeight: 700, color: '#f5eedd' }}><span>Total due</span><span>{fmt(subtotal + vat)} {currency}</span></div>
          </div>
        </Section>

        <Section title="Status & notes">
          <Field label="Due date"><TextField type="date" value={f.dueDate} onChange={(e) => set({ dueDate: e.target.value })} /></Field>
          <Field label="Status">
            <SelectField value={f.status} onChange={(v) => set({ status: v })}><option value="draft">Draft</option><option value="sent">Sent</option><option value="paid">Paid</option></SelectField>
          </Field>
          <div style={full}><Field label="Notes (printed on the document)"><TextArea value={f.notes} onChange={(e) => set({ notes: e.target.value })} style={{ minHeight: 64 }} /></Field></div>
        </Section>

        <div style={{ display: 'flex', gap: 12 }}>
          <Button type="submit" variant="primary" disabled={saving || loading}><Save size={14} strokeWidth={2} /> {saving ? 'Saving…' : doc ? 'Save Invoice' : 'Generate Invoice'}</Button>
          <Button type="button" variant="ghost" onClick={onCancel} disabled={saving}>Cancel</Button>
        </div>
      </form>
    </Card>
  )
}
