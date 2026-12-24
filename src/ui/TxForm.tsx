import { useMemo, useState, type ReactNode } from 'react'
import { catName, frequentCats, type View } from '../lib/calc'
import { defaults } from '../lib/defaults'
import { adjustment } from '../lib/plans'
import { remove, save } from '../lib/store'
import type { Category, Tx } from '../lib/types'
import { money, newId, norm, nowTime, shiftMonth, today, viDate } from '../lib/util'
import { attempt, Dialog, MoneyInput } from './common'
import { CatIcon, Icon } from './Icons'

export type Draft = Partial<Tx>
const LAST = 'stc-last-account'
type Mode = 'chi' | 'thu' | 'ck' | 'dc' | 'chovay' | 'thuno' | 'divay' | 'trano'
const MODES: Record<Mode, string> = { chi: 'Chi tiền', thu: 'Thu tiền', chovay: 'Cho vay', divay: 'Đi vay', ck: 'Chuyển khoản', dc: 'Điều chỉnh số dư', thuno: 'Thu nợ', trano: 'Trả nợ' }
const LOANS = { chovay: ['chi', 'Cho vay', 'Cho ai vay'], thuno: ['thu', 'Thu nợ', 'Thu nợ của ai'], divay: ['thu', 'Đi vay', 'Vay của ai'], trano: ['chi', 'Trả nợ', 'Trả nợ cho ai'] } as const
const isLoan = (m: Mode): m is keyof typeof LOANS => m in LOANS
const rootName = (v: View, id?: string) => { const c = v.cat.get(id ?? ''); return norm((c?.parentId && v.cat.get(c.parentId)?.name) || c?.name) }
const modeOf = (v: View, d: Draft): Mode => {
  if (d.type === 'ck') return 'ck'
  const r = rootName(v, d.categoryId)
  return (Object.keys(LOANS) as (keyof typeof LOANS)[]).find((k) => LOANS[k][0] === d.type && norm(LOANS[k][1]) === r) ?? d.type ?? 'chi'
}

export function TxForm({ v, draft, onClose, go, onCopy, nav }: { v: View; draft: Draft; onClose: () => void; go: (p: string) => void; onCopy: (d: Draft) => void; nav: ReactNode }) {
  const accounts = v.accounts.filter((a) => !a.archived || a.id === draft.accountId || a.id === draft.toAccountId)
  const [t, set] = useState<Draft>(() => {
    const last = localStorage.getItem(LAST) ?? ''
    return { type: 'chi', date: today(), time: nowTime(), amount: 0, accountId: v.acc.has(last) ? last : accounts[0]?.id, ...draft }
  })
  const [mode, setMode] = useState<Mode>(() => modeOf(v, t))
  const [err, setErr] = useState(''), [keep, setKeep] = useState(false), [pick, setPick] = useState(false)
  const [more, setMore] = useState(!!(draft.payee || draft.event || draft.excluded)), [often, setOften] = useState(true)
  const up = (p: Draft) => { set({ ...t, ...p }); setErr('') }
  const hints = useMemo(() => {
    const list = (k: 'payee' | 'event') => [...new Map(v.txs.filter((x) => x[k]).map((x) => [norm(x[k]), x[k]!])).values()].slice(0, 200)
    return { payee: list('payee'), event: list('event') }
  }, [v])
  const old = draft.id ? (draft as Tx) : undefined
  const loan = isLoan(mode) ? LOANS[mode] : undefined
  const kind: 'thu' | 'chi' = t.type === 'thu' ? 'thu' : 'chi'
  const frequent = useMemo(() => usual(v, kind, 7), [v, kind])

  const change = (m: Mode) => {
    if (m === 'dc') { setMode(m); return up({ amount: v.balances.get(t.accountId ?? '') ?? 0 }) }
    const amount = mode === 'dc' ? 0 : t.amount
    setMode(m)
    if (isLoan(m)) {
      const [type, name] = LOANS[m]
      return up({ type, amount, categoryId: v.categories.find((c) => c.type === type && norm(c.name) === norm(name))?.id })
    }
    up({ type: m, amount, categoryId: m === t.type && !loan ? t.categoryId : undefined })
  }

  async function submit(again: boolean) {
    if (!t.accountId) return setErr('Chưa có tài khoản. Hãy tạo tài khoản trước.')
    if (mode === 'dc') {
      const recs = adjustment(v, t.accountId, t.amount ?? 0)
      if (!recs.length) return setErr('Số dư đã khớp, không cần điều chỉnh.')
      if (await attempt(save(...recs), 'Đã điều chỉnh số dư.')) onClose()
      return
    }
    if (!t.amount) return setErr('Chưa nhập số tiền.')
    if (!t.date) return setErr('Chưa chọn ngày.')
    if (t.type === 'ck' && (!t.toAccountId || t.toAccountId === t.accountId)) return setErr('Chọn tài khoản nhận khác tài khoản chuyển.')
    // Hạng mục vay nợ đã bị xoá thì tạo lại, vì trang Vay nợ nhận ra khoản vay theo hạng mục
    const fresh = loan && !t.categoryId ? defaults().find((c): c is Category => c.t === 'cat' && c.type === loan[0] && c.name === loan[1]) : undefined
    const r: Tx = {
      ...(old ?? {}), t: 'tx', id: old?.id ?? newId('t'), updatedAt: 0, type: t.type!, date: t.date, time: t.time || '00:00',
      amount: t.amount, accountId: t.accountId,
      toAccountId: t.type === 'ck' ? t.toAccountId : undefined, categoryId: t.type === 'ck' ? undefined : fresh?.id ?? (t.categoryId || undefined),
      payee: t.payee?.trim() || undefined, event: t.event?.trim() || undefined, note: t.note?.trim() || undefined,
      excluded: t.type !== 'ck' && t.excluded ? true : undefined,
    }
    const tpl = keep ? [{ t: 'tpl' as const, id: newId('m'), name: r.note || (r.type === 'ck' ? 'Chuyển khoản' : catName(v, r.categoryId)), type: r.type, amount: r.amount, accountId: r.accountId,
      toAccountId: r.toAccountId, categoryId: r.categoryId, payee: r.payee, event: r.event, note: r.note }] : []
    if (!(await attempt(save(...(fresh ? [fresh] : []), r, ...tpl), old ? 'Đã sửa giao dịch.' : 'Đã ghi giao dịch.'))) return
    localStorage.setItem(LAST, r.accountId)
    if (again) { set({ ...t, amount: 0, note: '' }); setKeep(false) }
    else onClose()
  }
  const accRow = (k: 'accountId' | 'toAccountId', label: string) => (
    <label className="line"><Icon n="wallet" /><span className="sr">{label}</span>{t.type === 'ck' && mode !== 'dc' && <small>{k === 'accountId' ? 'Từ' : 'Đến'}</small>}
      <select value={t[k] ?? ''} onChange={(e) => up({ [k]: e.target.value, ...(mode === 'dc' ? { amount: v.balances.get(e.target.value) ?? 0 } : {}) })}>
        {k === 'toAccountId' && <option value="">Chọn tài khoản nhận</option>}
        {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select><Icon n="right" size={18} /></label>)
  const cat = v.cat.get(t.categoryId ?? '')
  const title = old ? 'Sửa giao dịch' : 'Ghi giao dịch'

  if (pick) return <Dialog title="Chọn hạng mục" cls="rec" onClose={() => setPick(false)} bare>
    <CatPicker v={v} type={kind} value={t.categoryId} onBack={() => setPick(false)} onPick={(categoryId) => { up({ categoryId }); setPick(false) }} onEdit={() => { onClose(); go('hangmuc') }} /></Dialog>

  return (
    <Dialog title={title} cls="rec" onClose={onClose} bare>
      <div className="rec-top">{old ? <button className="icon" onClick={onClose} aria-label="Quay lại"><Icon n="back" /></button> : <button className="icon" onClick={() => { onClose(); go('so') }} aria-label="Lịch sử ghi chép"><Icon n="history" /></button>}
        <label className="mode"><span className="sr">Loại giao dịch</span><select value={mode} onChange={(e) => change(e.target.value as Mode)}>
          {(Object.keys(MODES) as Mode[]).filter((k) => !old || k !== 'dc').map((k) => <option key={k} value={k}>{MODES[k]}</option>)}</select><Icon n="down" size={18} /></label>
        <span className="row"><button form="rec" className="icon" aria-label="Lưu"><Icon n="check" /></button><button className="icon wide" onClick={onClose} aria-label="Đóng"><Icon n="close" /></button></span></div>
      <form id="rec" onSubmit={(e) => { e.preventDefault(); void submit(false) }}>
        <div className="rec-body">
          {!old && !!v.templates.length && <div className="chips" role="group" aria-label="Điền từ mẫu">{v.templates.map((m) =>
            <button type="button" key={m.id} onClick={() => {
              const d: Draft = { type: m.type, amount: m.amount, accountId: v.acc.has(m.accountId) ? m.accountId : t.accountId, toAccountId: m.toAccountId, categoryId: m.categoryId, payee: m.payee, event: m.event, note: m.note }
              up(d); setMode(modeOf(v, d)); if (m.payee || m.event) setMore(true)
            }}>{m.name}</button>)}</div>}
          <label className={'panel money-card ' + (mode === 'dc' ? 'k-dc' : t.type)}>{mode === 'dc' ? 'Số dư thực tế' : 'Số tiền'}
            <MoneyInput signed={mode === 'dc'} value={t.amount ?? 0} onChange={(amount) => up({ amount })} autoFocus={!old} key={mode === 'dc' ? 'dc' : 'tx'} />
            {mode === 'dc' && <small>Số dư trong sổ: {money(v.balances.get(t.accountId ?? '') ?? 0)} đ</small>}</label>

          {(mode === 'chi' || mode === 'thu') && <div className="panel">
            <button type="button" className="line pick" onClick={() => setPick(true)}>{cat ? <CatIcon name={cat.name} parent={v.cat.get(cat.parentId ?? '')?.name} /> : <span className="ic none"><Icon n="plus" /></span>}
              <span className={cat ? 'grow' : 'grow ph'}>{cat?.name ?? 'Chọn hạng mục'}</span><b>Tất cả</b><Icon n="right" size={18} /></button>
            {!!frequent.length && <><button type="button" className="fold" aria-expanded={often} onClick={() => setOften(!often)}>Mục hay dùng <Icon n={often ? 'up' : 'down'} size={16} /></button>
              {often && <CatGrid v={v} list={frequent} value={t.categoryId} onPick={(categoryId) => up({ categoryId })} onEdit={() => { onClose(); go('hangmuc') }} />}</>}
          </div>}
          {loan && <div className="panel"><div className="line"><CatIcon name={loan[1]} /><span className="grow">{loan[1]}</span></div>
            <label className="line"><Icon n="user" /><span className="sr">{loan[2]}</span><input list="h-payee" placeholder={loan[2]} value={t.payee ?? ''} onChange={(e) => up({ payee: e.target.value })} maxLength={200} /></label></div>}

          <div className="panel">
            {accRow('accountId', t.type === 'ck' ? 'Từ tài khoản' : 'Tài khoản')}
            {mode === 'ck' && accRow('toAccountId', 'Đến tài khoản')}
            {mode !== 'dc' && <><div className="line"><Icon n="cal" /><span className="grow when">{t.date === today() && <span>Hôm nay -</span>}
              <input type="date" aria-label="Ngày" value={t.date ?? ''} onChange={(e) => up({ date: e.target.value })} /><input type="time" aria-label="Giờ" value={t.time ?? ''} onChange={(e) => up({ time: e.target.value })} /></span></div>
              <label className="line"><Icon n="note" /><span className="sr">Diễn giải</span><input placeholder="Diễn giải" value={t.note ?? ''} onChange={(e) => up({ note: e.target.value })} maxLength={500} /></label></>}
          </div>

          {mode !== 'dc' && more && <div className="panel">
            {(mode === 'chi' || mode === 'thu') && <label className="line"><Icon n="user" /><span className="sr">{mode === 'thu' ? 'Thu từ ai' : 'Chi cho ai'}</span><input list="h-payee" placeholder={mode === 'thu' ? 'Thu từ ai' : 'Chi cho ai'} value={t.payee ?? ''} onChange={(e) => up({ payee: e.target.value })} maxLength={200} /></label>}
            {mode !== 'ck' && <label className="line"><Icon n="trip" /><span className="sr">Chuyến đi/Sự kiện, công trình</span><input list="h-event" placeholder="Chuyến đi/Sự kiện, công trình" value={t.event ?? ''} onChange={(e) => up({ event: e.target.value })} maxLength={200} /></label>}
            {mode !== 'ck' && <label className="line toggle"><Icon n="eyeoff" /><span className="grow">Không tính vào báo cáo<small>Vẫn trừ, cộng vào số dư tài khoản</small></span><input type="checkbox" role="switch" checked={!!t.excluded} onChange={(e) => up({ excluded: e.target.checked })} /></label>}
            {!old && <label className="line toggle"><Icon n="tpl" /><span className="grow">Lưu làm mẫu</span><input type="checkbox" role="switch" checked={keep} onChange={(e) => setKeep(e.target.checked)} /></label>}
          </div>}
          {mode !== 'dc' && <button type="button" className="panel more" onClick={(e) => { const b = e.currentTarget; setMore(!more); if (!more) setTimeout(() => b.scrollIntoView({ block: 'end' })) }}>{more ? 'Ẩn chi tiết' : 'Thêm chi tiết'}</button>}
          <datalist id="h-payee">{hints.payee.map((x) => <option key={x} value={x} />)}</datalist>
          <datalist id="h-event">{hints.event.map((x) => <option key={x} value={x} />)}</datalist>
        </div>
        <footer>{err && <p className="err" role="alert">{err}</p>}
          {old && <button type="button" className="danger" onClick={() => { void attempt(remove(old), 'Đã xoá giao dịch.', () => void attempt(save(old))); onClose() }}>Xoá</button>}
          {old && <button type="button" onClick={() => { const { id: _, src: __, updatedAt: ___, ...copy } = old; onCopy({ ...copy, date: today(), time: nowTime() }) }}>Sao chép</button>}
          {!old && mode !== 'dc' && <button type="button" onClick={() => void submit(true)}>Lưu và ghi tiếp</button>}
          <button className="primary">Lưu lại</button>
        </footer>
      </form>
      {!old && nav}
    </Dialog>
  )
}

/** Hạng mục dùng nhiều nhất trong 3 tháng gần đây, thiếu thì lấy thêm hạng mục con đầu danh sách. */
function usual(v: View, type: 'thu' | 'chi', n: number): Category[] {
  const fit = (c?: Category): c is Category => !!c && c.type === type && !c.excluded && !/^(cho vay|thu no|di vay|tra no)$/.test(rootName(v, c.id))
  const top = frequentCats(v, type, shiftMonth(today().slice(0, 7), -3) + '-01', 99).filter(fit)
  const rest = v.categories.filter((c) => fit(c) && !top.includes(c) && (type === 'thu' || c.parentId))
  return [...top, ...rest].slice(0, n)
}
const CatGrid = ({ v, list, value, onPick, onEdit }: { v: View; list: Category[]; value?: string; onPick: (id: string) => void; onEdit?: () => void }) => (
  <div className="cat-grid">{list.map((c) => <button type="button" key={c.id} aria-pressed={c.id === value} onClick={() => onPick(c.id)}><CatIcon name={c.name} parent={v.cat.get(c.parentId ?? '')?.name} big /><span>{c.name}</span></button>)}
    {onEdit && <button type="button" className="link" onClick={onEdit}><span className="ic big none"><Icon n="edit" /></span><span>Chỉnh sửa</span></button>}</div>)

function CatPicker({ v, type, value, onPick, onBack, onEdit }: { v: View; type: 'thu' | 'chi'; value?: string; onPick: (id?: string) => void; onBack: () => void; onEdit: () => void }) {
  const [q, setQ] = useState(''), [shut, setShut] = useState<Set<string>>(new Set())
  const s = norm(q), list = v.categories.filter((c) => c.type === type)
  const hit = (c: Category) => !s || norm(c.name).includes(s)
  const roots = list.filter((c) => !c.parentId || !v.cat.has(c.parentId))
  return <><div className="rec-top"><button className="icon" onClick={onBack} aria-label="Quay lại"><Icon n="back" /></button><h2>Chọn hạng mục</h2><button className="link" onClick={onEdit}>Sửa</button></div>
    <div className="rec-body"><label className="search"><Icon n="search" size={20} /><input type="search" aria-label="Tìm hạng mục" placeholder="Tìm kiếm theo tên hạng mục" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      {!s && <div className="panel"><p className="ph">Hay dùng</p><CatGrid v={v} list={usual(v, type, 4)} value={value} onPick={onPick} /></div>}
      {roots.map((r) => {
        const all = list.filter((c) => c.parentId === r.id), kids = hit(r) ? all : all.filter(hit)
        if (!hit(r) && !kids.length) return null
        const open = !!s || !shut.has(r.id)
        return <div className="panel" key={r.id}><div className="line root">
          <button type="button" className="line grow" aria-pressed={r.id === value} onClick={() => onPick(r.id)}><CatIcon name={r.name} /><span className="grow">{r.name}</span></button>
          {!!all.length && <button type="button" className="icon" aria-label={(open ? 'Thu gọn ' : 'Mở ') + r.name} onClick={() => { const n = new Set(shut); if (!n.delete(r.id)) n.add(r.id); setShut(n) }}><Icon n={open ? 'up' : 'down'} size={18} /></button>}</div>
          {open && !!kids.length && <CatGrid v={v} list={kids} value={value} onPick={onPick} />}</div>
      })}
      {value && <button type="button" className="panel more" onClick={() => onPick(undefined)}>Bỏ chọn hạng mục</button>}
    </div></>
}
export const dayLabel = (d: string) => (d === today() ? 'Hôm nay' : viDate(d))
