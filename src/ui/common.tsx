import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Category } from '../lib/types'
import { quarterOf, type View } from '../lib/calc'
import { iconOf } from '../lib/defaults'
import { money, norm, shiftMonth, today, viDate } from '../lib/util'

let push: (t: Toast) => void = () => {}
interface Toast { text: string; bad?: boolean; undo?: () => void }
export const toast = (text: string, o: Omit<Toast, 'text'> = {}) => push({ text, ...o })
/** Chạy một thao tác ghi; nếu máy không ghi được thì báo rõ thay vì im lặng mất dữ liệu. */
export async function attempt(p: Promise<unknown>, ok?: string, undo?: () => void): Promise<boolean> {
  try { await p; if (ok) toast(ok, { undo }); return true }
  catch (e) { console.error(e); toast('Không lưu được: ' + (e instanceof Error ? e.message : e), { bad: true }); return false }
}
export function Toasts() {
  const [t, set] = useState<Toast | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  push = (x) => { set(x); clearTimeout(timer.current); timer.current = setTimeout(() => set(null), x.bad ? 9000 : 5000) }
  return <div className="toasts" role="status">{t && (
    <div className={'toast' + (t.bad ? ' bad' : '')}>{t.text}
      {t.undo && <button onClick={() => { t.undo!(); set(null) }}>Hoàn tác</button>}
    </div>)}</div>
}

export function Dialog({ title, onClose, children, cls, bare }: { title: string; onClose: () => void; children: ReactNode; cls?: string; bare?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal() }, [])
  return (
    <dialog ref={ref} className={cls} onCancel={(e) => { e.preventDefault(); onClose() }} aria-label={title}>
      {!bare && <header><h2>{title}</h2><button className="icon" onClick={onClose} aria-label="Đóng">✕</button></header>}
      {children}
    </dialog>
  )
}

export function MoneyInput({ value, onChange, autoFocus, signed, id }: { value: number; onChange: (n: number) => void; autoFocus?: boolean; signed?: boolean; id?: string }) {
  // -0 nghĩa là đã chọn dấu trừ nhưng chưa nhập số
  const neg = signed && (value < 0 || Object.is(value, -0))
  return (
    <div className="money-in">
      {signed && <button type="button" onClick={() => onChange(-value)} aria-label="Đổi dấu">{neg ? '−' : '+'}</button>}
      <input id={id} inputMode="numeric" autoFocus={autoFocus} placeholder="0" value={value ? money(Math.abs(value)) : ''}
        onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, '').slice(0, 15)); onChange(neg || (signed && /[-−]/.test(e.target.value)) ? -n : n) }} />
      <button type="button" onClick={() => onChange(value * 1000)} disabled={!value || Math.abs(value) >= 1e12}>.000</button>
      <span>đ</span>
    </div>
  )
}

export function CatSelect({ v, type, value, onChange, none = 'Chưa phân loại', id }: { v: View; type: 'thu' | 'chi'; value?: string; onChange: (id: string) => void; none?: string; id?: string }) {
  return (
    <select id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
      <option value="">{none}</option>
      {catTree(v, type).map((c) => <option key={c.id} value={c.id}>{c.parentId ? '\u2003' : iconOf(c.name) + ' '}{c.name}</option>)}
    </select>
  )
}
export function catTree(v: View, type: 'thu' | 'chi'): Category[] {
  const list = v.categories.filter((c) => c.type === type)
  const root = (c: Category) => !c.parentId || !v.cat.has(c.parentId)
  return list.filter(root).flatMap((p) => [p, ...list.filter((c) => c.parentId === p.id)])
}

export interface Period { mode: 'month' | 'quarter' | 'year' | 'all' | 'range'; from: string; to: string }
export const monthPeriod = (ym = today().slice(0, 7)): Period => {
  const [y, m] = ym.split('-').map(Number)
  return { mode: 'month', from: ym + '-01', to: `${ym}-${new Date(y, m, 0).getDate()}` }
}
export const yearPeriod = (y: number): Period => ({ mode: 'year', from: `${y}-01-01`, to: `${y}-12-31` })
export const quarterPeriod = (ym: string): Period => {
  const [y, m] = ym.split('-').map(Number), a = m - ((m - 1) % 3), p = (n: number) => String(n).padStart(2, '0')
  return { mode: 'quarter', from: `${y}-${p(a)}-01`, to: monthPeriod(`${y}-${p(a + 2)}`).to }
}
export const periodName = (p: Period) =>
  p.mode === 'all' ? 'Toàn bộ thời gian' : p.mode === 'year' ? 'Năm ' + p.from.slice(0, 4)
    : p.mode === 'quarter' ? quarterOf(p.from).name : p.mode === 'month' ? `Tháng ${p.from.slice(5, 7)}/${p.from.slice(0, 4)}` : `${viDate(p.from)} – ${viDate(p.to)}`

export function PeriodPicker({ value: p, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const step = (by: number) => onChange(p.mode === 'quarter' ? quarterPeriod(shiftMonth(p.from.slice(0, 7), by * 3)) : p.mode === 'year' ? yearPeriod(+p.from.slice(0, 4) + by) : monthPeriod(shiftMonth(p.from.slice(0, 7), by)))
  const base = p.from <= today() && today() <= p.to ? today() : p.from
  return (
    <div className="period">
      <select aria-label="Kiểu kỳ" value={p.mode} onChange={(e) => {
        const m = e.target.value as Period['mode']
        onChange(m === 'month' ? monthPeriod(base.slice(0, 7)) : m === 'quarter' ? quarterPeriod(base.slice(0, 7)) : m === 'year' ? yearPeriod(+base.slice(0, 4))
          : m === 'all' ? { mode: 'all', from: '0000-01-01', to: '9999-12-31' }
            : { mode: 'range', from: p.mode === 'all' ? today().slice(0, 8) + '01' : p.from, to: p.mode === 'all' ? today() : p.to })
      }}>
        <option value="month">Tháng</option><option value="quarter">Quý</option><option value="year">Năm</option><option value="range">Tuỳ chọn</option><option value="all">Tất cả</option>
      </select>
      {(p.mode === 'month' || p.mode === 'quarter' || p.mode === 'year') && <>
        <button className="icon" onClick={() => step(-1)} aria-label="Kỳ trước">‹</button>
        <strong>{periodName(p)}</strong>
        <button className="icon" onClick={() => step(1)} aria-label="Kỳ sau">›</button>
      </>}
      {p.mode === 'range' && <>
        <input type="date" aria-label="Từ ngày" value={p.from} max={p.to} onChange={(e) => e.target.value && onChange({ ...p, from: e.target.value })} />
        <input type="date" aria-label="Đến ngày" value={p.to} min={p.from} onChange={(e) => e.target.value && onChange({ ...p, to: e.target.value })} />
      </>}
    </div>
  )
}
export const inPeriod = (p: Period, d: string) => d >= p.from && d <= p.to

export function download(data: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
export const KINDS = { cash: ['Tiền mặt', '💵'], bank: ['Ngân hàng', '🏦'], credit: ['Thẻ tín dụng', '💳'], ewallet: ['Ví điện tử', '📱'], project: ['Công trình', '🏗️'], saving: ['Sổ tiết kiệm', '🐷'], other: ['Khác', '👛'] } as const
export const has = (s: string | undefined, q: string) => norm(s).includes(q)
export const Empty = ({ children }: { children: ReactNode }) => <div className="empty">{children}</div>
