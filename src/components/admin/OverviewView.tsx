'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import MonthCarousel from './MonthCarousel'
import type { MonthFigures } from '@/lib/overview-months'
import BillingQueue from './BillingQueue'
import type { BillingCard } from '@/lib/billing'
import { FileText, Receipt, Building2, Wallet, TrendingUp, Send, Clock, CalendarDays } from 'lucide-react'
import { Badge, ButtonLink, Card, EmptyState, PageHeader, StatCard, type Tone } from './ui'

export interface OverviewItem { id: number; number: string; billTo: string | null; title: string; amount: string; status: string; note?: string; ready?: boolean }
export interface OverviewData {
  months: MonthFigures[]
  fxNote: string
  providers: number
  invoices: OverviewItem[]
  quotes: OverviewItem[]
  billing: BillingCard[]
  toConfirm: ToConfirmItem[]
  drafts: OverviewItem[]
}
export interface ToConfirmItem {
  id: number
  title: string
  providerName: string
  clientName: string | null
  location: string | null
  date: string
  time: string | null
  amount: string | null
  past: boolean
}

const statusTone = (s: string): Tone => (s === 'paid' || s === 'accepted' ? 'green' : s === 'sent' ? 'blue' : s === 'declined' ? 'red' : s === 'invoiced' ? 'gold' : 'neutral')
const row: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '14px 24px', borderBottom: '1px solid rgba(184,151,74,0.08)', fontFamily: 'var(--font-lora)', fontSize: 13 }
const head: React.CSSProperties = { padding: '18px 24px', borderBottom: '1px solid rgba(184,151,74,0.12)', fontFamily: 'var(--font-cormorant)', fontSize: 20, color: '#f5eedd' }

function List({ title, items, icon: Icon, empty }: { title: string; items: OverviewItem[]; icon: typeof FileText; empty: string }) {
  return (
    <Card style={{ overflow: 'hidden' }}>
      <div style={head}>{title}</div>
      {items.length === 0 ? <EmptyState icon={Icon} title={empty} /> : items.map((i) => (
        <div key={i.id} style={row}>
          <div style={{ minWidth: 0 }}>
            <div style={{ color: '#f5eedd' }}>{i.number}</div>
            <div style={{ color: '#8f8f7f', fontSize: 12 }}>{i.billTo || '—'} · {i.title}</div>
          </div>
          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <div style={{ color: '#d8d8cc', marginBottom: 4 }}>{i.amount}</div>
            <Badge tone={statusTone(i.status)} dot>{i.status}</Badge>
            {i.note && <div style={{ marginTop: 4 }}><Badge tone={i.ready ? 'green' : 'neutral'}>{i.note}</Badge></div>}
          </div>
        </div>
      ))}
    </Card>
  )
}

export default function OverviewView({ data }: { data: OverviewData }) {
  const router = useRouter()
  const [index, setIndex] = useState(() => Math.max(0, data.months.findIndex((m) => m.isCurrent)))
  const month = data.months[index]
  const period = `${month.short} ${month.year}`
  // long figures stay on one line in narrow cards
  const big = (v: string) => <span style={{ fontSize: 26 }}>{v}</span>
  return (
    <div>
      <PageHeader
        title="Overview"
        description="Your training quotes, invoices and provider network at a glance."
        breadcrumbs={[{ label: 'Overview' }]}
        action={
          <div style={{ display: 'flex', gap: 10 }}>
            <ButtonLink href="/admin/dashboard/quotes?new=1" variant="secondary" size="md" newTab={false}>New quote</ButtonLink>
            <ButtonLink href="/admin/dashboard/invoices?new=1" variant="primary" size="md" newTab={false}>New invoice</ButtonLink>
          </div>
        }
      />
      <MonthCarousel months={data.months} index={index} onChange={setIndex} />
      <div aria-live="polite">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 18, marginBottom: 18 }}>
          <StatCard label={month.main.title} value={big(month.main.value)} sub={month.main.detail} icon={Wallet} tone="green" />
          <StatCard label={month.next.title} value={big(month.next.value)} sub={month.next.detail} icon={CalendarDays} tone="green" />
          <StatCard label={month.earned.title} value={big(month.earned.value)} sub={month.earned.detail} icon={TrendingUp} tone="gold" />
          <StatCard label={month.toSend.title} value={big(month.toSend.value)} sub={month.toSend.detail} icon={Send} tone="red" />
          <StatCard label={month.awaiting.title} value={big(month.awaiting.value)} sub={month.awaiting.detail} icon={Clock} tone="blue" />
        </div>
        <div style={{ fontFamily: 'var(--font-lora)', fontSize: 11.5, color: '#6b6b60', marginBottom: 18 }}>All amounts in AED — {data.fxNote}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 18, marginBottom: 28 }}>
          <StatCard label={`Sessions — ${period}`} value={month.sessions} icon={CalendarDays} tone="green" />
          <StatCard label={`Quotes — ${period}`} value={month.quotes} icon={FileText} tone="blue" />
          <StatCard label={`Invoices — ${period}`} value={month.invoices} sub="By month of the sessions billed" icon={Receipt} tone="gold" />
          <StatCard label={`Providers — ${period}`} value={month.providers} sub={`${data.providers} in your network`} icon={Building2} tone="neutral" />
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 18 }}>
        <List title="Latest invoices" items={data.invoices} icon={Receipt} empty="No invoices yet" />
        <List title="Latest quotes" items={data.quotes} icon={FileText} empty="No quotes yet" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 18, marginTop: 28 }}>
        <BillingQueue cards={data.billing} onGenerated={() => router.refresh()} />
        <List title="Drafts to send" items={data.drafts} icon={Send} empty="No draft waiting" />
      </div>

      <Card style={{ overflow: 'hidden', marginTop: 28 }}>
        <div style={{ ...head, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span>Dates to confirm</span>
          {data.toConfirm.length > 0 && <Badge tone="blue">{data.toConfirm.length} to validate</Badge>}
        </div>
        {data.toConfirm.length === 0 ? <EmptyState icon={CalendarDays} title="Nothing to confirm" description="Every mission date is confirmed." /> : data.toConfirm.map((m) => (
          <a key={m.id} href={`/admin/dashboard/missions?edit=${m.id}`} style={{ ...row, textDecoration: 'none' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ color: '#f5eedd' }}>{m.date}{m.time ? <span style={{ color: '#8f8f7f' }}> · {m.time}</span> : null}{m.past ? <span style={{ marginLeft: 8 }}><Badge tone="red">date passed</Badge></span> : null}</div>
              <div style={{ color: '#8f8f7f', fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {m.title} · {m.providerName}{m.clientName ? ` · client: ${m.clientName}` : ''}{m.location ? ` · ${m.location}` : ''}
              </div>
            </div>
            <div style={{ color: '#d8d8cc', flexShrink: 0 }}>{m.amount ?? '—'}</div>
          </a>
        ))}
      </Card>
    </div>
  )
}
