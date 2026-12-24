import { useMemo, useState } from 'react'
import { catName, frequentCats, type View } from '../lib/calc'
import { remove, save } from '../lib/store'
import type { Tx } from '../lib/types'
import { newId, norm, nowTime, shiftMonth, today } from '../lib/util'
import { attempt, CatSelect, Dialog, MoneyInput } from './common'

export type Draft = Partial<Tx>
const LAST = 'stc-last-account'

export function TxForm({ v, draft, onClose, onCopy }: { v: View; draft: Draft; onClose: () => void; onCopy: (d: Draft) => void }) {
  const accounts = v.accounts.filter((a) => !a.archived || a.id === draft.accountId || a.id === draft.toAccountId)
  const [t, set] = useState<Draft>(() => {
    const last = localStorage.getItem(LAST) ?? ''
    return { type: 'chi', date: today(), time: nowTime(), amount: 0, accountId: v.acc.has(last) ? last : accounts[0]?.id, ...draft }
  })
  const [err, setErr] = useState(''), [keep, setKeep] = useState(false)
  const up = (p: Draft) => { set({ ...t, ...p }); setErr('') }
  const hints = useMemo(() => {
    const pick = (k: 'payee' | 'event') => [...new Map(v.txs.filter((x) => x[k]).map((x) => [norm(x[k]), x[k]!])).values()].slice(0, 200)
    return { payee: pick('payee'), event: pick('event') }
  }, [v])
  const old = draft.id ? (draft as Tx) : undefined
  const frequent = useMemo(() => (t.type === 'ck' ? [] : frequentCats(v, t.type!, shiftMonth(today().slice(0, 7), -3) + '-01')), [v, t.type])

  async function submit(again: boolean) {
    if (!t.amount) return setErr('Chưa nhập số tiền.')
    if (!t.date) return setErr('Chưa chọn ngày.')
    if (!t.accountId) return setErr('Chưa có tài khoản. Hãy tạo tài khoản trước.')
    if (t.type === 'ck' && (!t.toAccountId || t.toAccountId === t.accountId)) return setErr('Chọn tài khoản nhận khác tài khoản chuyển.')
    const r: Tx = {
      ...(old ?? {}), t: 'tx', id: old?.id ?? newId('t'), updatedAt: 0, type: t.type!, date: t.date, time: t.time || '00:00',
      amount: t.amount, accountId: t.accountId,
      toAccountId: t.type === 'ck' ? t.toAccountId : undefined, categoryId: t.type === 'ck' ? undefined : t.categoryId || undefined,
      payee: t.payee?.trim() || undefined, event: t.event?.trim() || undefined, note: t.note?.trim() || undefined,
      excluded: t.type !== 'ck' && t.excluded ? true : undefined,
    }
    const tpl = keep ? [{ t: 'tpl' as const, id: newId('m'), name: r.note || (r.type === 'ck' ? 'Chuyển khoản' : catName(v, r.categoryId)), type: r.type, amount: r.amount, accountId: r.accountId,
      toAccountId: r.toAccountId, categoryId: r.categoryId, payee: r.payee, event: r.event, note: r.note }] : []
    if (!(await attempt(save(r, ...tpl), old ? 'Đã sửa giao dịch.' : 'Đã ghi giao dịch.'))) return
    localStorage.setItem(LAST, r.accountId)
    if (again) { set({ ...t, amount: 0, note: '' }); setKeep(false) }
    else onClose()
  }
  const accSelect = (k: 'accountId' | 'toAccountId', label: string) => (
    <label>{label}
      <select value={t[k] ?? ''} onChange={(e) => up({ [k]: e.target.value })}>
        {k === 'toAccountId' && <option value="">Chọn tài khoản</option>}
        {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
    </label>)

  return (
    <Dialog title={old ? 'Sửa giao dịch' : 'Ghi giao dịch'} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void submit(false) }}>
        {!old && !!v.templates.length && <div className="chips" role="group" aria-label="Điền từ mẫu">{v.templates.map((m) =>
          <button type="button" key={m.id} onClick={() => up({ type: m.type, amount: m.amount, accountId: v.acc.has(m.accountId) ? m.accountId : t.accountId, toAccountId: m.toAccountId, categoryId: m.categoryId, payee: m.payee, event: m.event, note: m.note })}>{m.name}</button>)}</div>}
        <div className="seg" role="group" aria-label="Loại giao dịch">
          {([['chi', 'Chi tiền'], ['thu', 'Thu tiền'], ['ck', 'Chuyển khoản']] as const).map(([k, n]) =>
            <button type="button" key={k} aria-pressed={t.type === k} onClick={() => up({ type: k, categoryId: t.type === k ? t.categoryId : undefined })}>{n}</button>)}
        </div>
        <label>Số tiền<MoneyInput value={t.amount ?? 0} onChange={(amount) => up({ amount })} autoFocus={!old} /></label>
        {t.type !== 'ck' && <label>Hạng mục<CatSelect v={v} type={t.type!} value={t.categoryId} onChange={(categoryId) => up({ categoryId })} /></label>}
        {frequent.length > 0 && <div className="chips" role="group" aria-label="Hạng mục hay dùng">
          {frequent.map((c) => <button type="button" key={c.id} aria-pressed={t.categoryId === c.id} onClick={() => up({ categoryId: c.id })}>{c.name}</button>)}
        </div>}
        <div className="two">
          {accSelect('accountId', t.type === 'ck' ? 'Từ tài khoản' : 'Tài khoản')}
          {t.type === 'ck' && accSelect('toAccountId', 'Đến tài khoản')}
        </div>
        <label>Diễn giải<input value={t.note ?? ''} onChange={(e) => up({ note: e.target.value })} maxLength={500} /></label>
        <div className="two">
          <label>Ngày<input type="date" value={t.date ?? ''} onChange={(e) => up({ date: e.target.value })} /></label>
          <label>Giờ<input type="time" value={t.time ?? ''} onChange={(e) => up({ time: e.target.value })} /></label>
        </div>
        {t.type !== 'ck' && <div className="two">
          <label>{t.type === 'thu' ? 'Thu từ ai' : 'Chi cho ai'}<input list="h-payee" value={t.payee ?? ''} onChange={(e) => up({ payee: e.target.value })} maxLength={200} /></label>
          <label>Công trình/Sự kiện<input list="h-event" value={t.event ?? ''} onChange={(e) => up({ event: e.target.value })} maxLength={200} /></label>
        </div>}
        {t.type !== 'ck' && <label className="check"><input type="checkbox" checked={!!t.excluded} onChange={(e) => up({ excluded: e.target.checked })} />Không tính vào báo cáo</label>}
        <datalist id="h-payee">{hints.payee.map((x) => <option key={x} value={x} />)}</datalist>
        <datalist id="h-event">{hints.event.map((x) => <option key={x} value={x} />)}</datalist>
        {!old && <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />Lưu làm mẫu để lần sau điền nhanh</label>}
        {err && <p className="err" role="alert">{err}</p>}
        <footer>
          {old && <button type="button" className="danger" onClick={() => { void attempt(remove(old), 'Đã xoá giao dịch.', () => void attempt(save(old))); onClose() }}>Xoá</button>}
          {old && <button type="button" onClick={() => { const { id: _, src: __, updatedAt: ___, ...copy } = old; onCopy({ ...copy, date: today(), time: nowTime() }) }}>Sao chép</button>}
          {!old && <button type="button" onClick={() => void submit(true)}>Ghi và nhập tiếp</button>}
          <button className="primary">{old ? 'Lưu' : 'Ghi'}</button>
        </footer>
      </form>
    </Dialog>
  )
}
