import { useDeferredValue, useMemo, useState } from 'react'
import { catName, counted, delta, groupBy, quarterOf, spentUntil, totals, type Group, type View } from '../lib/calc'
import { iconOf } from '../lib/defaults'
import { cardInfo } from '../lib/plans'
import { remove, save } from '../lib/store'
import type { Account, Budget, Category, Tx } from '../lib/types'
import { categoryIdFor, money, newId, norm, nowTime, shiftMonth, today, viDate } from '../lib/util'
import { ThuChiChart, RankBars } from './Chart'
import { attempt, catTree, CatSelect, Dialog, download, Empty, has, inPeriod, KINDS, MoneyInput, monthPeriod, PeriodPicker, toast, yearPeriod, type Period } from './common'
import { Alerts, CardLine } from './Plans'
import { PrintDialog } from './Print'
import type { Draft } from './TxForm'

export interface P { v: View; edit: (d: Draft) => void; go: (page: string) => void }

const Tile = ({ name, n, cls }: { name: string; n: number; cls?: string }) =>
  <div className="tile"><span>{cls && <i className={cls} />}{name}</span><strong className={n < 0 ? 'neg' : ''}>{money(n)} đ</strong></div>

export function TxRow({ v, t, onClick, forAcc }: { v: View; t: Tx; onClick: () => void; forAcc?: string }) {
  const ck = t.type === 'ck'
  const name = ck ? 'Chuyển khoản' : catName(v, t.categoryId)
  const acc = v.acc.get(t.accountId)?.name
  const plus = forAcc && ck ? delta(t, forAcc) > 0 : t.type === 'thu'
  return (
    <button className="tx" onClick={onClick}>
      <span className="ic">{ck ? '🔁' : iconOf(name.split(' › ').pop()!) === '🏷️' ? iconOf(name) : iconOf(name.split(' › ').pop()!)}</span>
      <span className="body"><b>{t.note || name}</b>
        <small>{[t.time, t.note && name, ck ? `${acc} → ${v.acc.get(t.toAccountId!)?.name}` : acc, t.payee, t.event].filter(Boolean).join(' · ')}</small></span>
      <span className={'amt ' + (ck && !forAcc ? '' : plus ? 'thu' : 'chi')}>{ck && !forAcc ? '' : plus ? '+' : '−'}{money(t.amount)}</span>
    </button>
  )
}

export function Home({ v, edit, go }: P) {
  const ym = today().slice(0, 7)
  const p = monthPeriod(ym)
  const data = useMemo(() => {
    const start = shiftMonth(ym, -11)
    const g = new Map(groupBy(v, v.txs.filter((t) => t.date.slice(0, 7) >= start && t.date.slice(0, 7) <= ym), 'month').map((x) => [x.key, x]))
    const months = Array.from({ length: 12 }, (_, i): Group => { const k = shiftMonth(start, i); return g.get(k) ?? { key: k, name: k.slice(5) + '/' + k.slice(0, 4), thu: 0, chi: 0, n: 0 } })
    const cur = v.txs.filter((t) => inPeriod(p, t.date))
    const day = today().slice(8), prev = shiftMonth(ym, -1)
    return { months, cur, sum: totals(v, cur), cats: groupBy(v, cur, 'cat'), now: spentUntil(v, ym, day), before: spentUntil(v, prev, day) }
  }, [v, ym]) // eslint-disable-line
  const open = v.accounts.filter((a) => !a.archived)
  const total = open.reduce((n, a) => n + v.balances.get(a.id)!, 0)
  return (
    <>
      <section className="hero"><span>Tổng số dư {open.length} tài khoản</span><strong className={total < 0 ? 'neg' : ''}>{money(total)} đ</strong></section>
      {!v.txs.length && <Empty><h2>Sổ đang trống</h2><p>Nhập file Excel đã xuất từ Sổ Thu Chi MISA, hoặc ghi giao dịch đầu tiên.</p>
        <div className="row"><button className="primary" onClick={() => go('nhap')}>Nhập file Excel</button><button onClick={() => edit({})}>Ghi giao dịch</button></div></Empty>}
      <Alerts v={v} edit={edit} go={go} />
      <h2>Tháng này</h2>
      <div className="tiles"><Tile name="Thu" n={data.sum.thu} cls="k-thu" /><Tile name="Chi" n={data.sum.chi} cls="k-chi" /><Tile name="Chênh lệch" n={data.sum.thu - data.sum.chi} /></div>
      {data.before > 0 && <p className="muted">Chi đến hôm nay {data.now > data.before ? 'tăng' : 'giảm'} {Math.round((Math.abs(data.now - data.before) / data.before) * 100)}% so với cùng kỳ tháng trước ({money(data.before)} đ).</p>}
      <Budgets v={v} go={go} />
      {data.cur.length > 0 && <Calendar v={v} ym={ym} txs={data.cur} />}
      <div className="cols">
        <section className="card"><h2>12 tháng gần đây</h2><ThuChiChart data={data.months} /></section>
        <section className="card"><h2>Chi tháng này theo hạng mục</h2><RankBars data={data.cats.slice(0, 12)} k="chi" icon={iconOf} /></section>
      </div>
      {!!v.txs.length && <section className="card"><div className="head"><h2>Giao dịch gần đây</h2><button className="link" onClick={() => go('so')}>Xem tất cả</button></div>
        {v.txs.slice(0, 6).map((t) => <TxRow key={t.id} v={v} t={t} onClick={() => edit(t)} />)}</section>}
    </>
  )
}

const short = (n: number) => (n >= 1e6 ? (n / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + 'tr' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n))

/** Lịch tháng: mỗi ngày ghi tổng thu, tổng chi; bấm vào ngày để xem các khoản. */
function Calendar({ v, ym, txs }: { v: View; ym: string; txs: Tx[] }) {
  const [day, setDay] = useState('')
  const [y, m] = ym.split('-').map(Number)
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7 // tuần bắt đầu từ thứ Hai
  const days = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`)
  const picked = txs.filter((t) => t.date === day)
  return (
    <section className="card"><h2>Lịch thu chi tháng này</h2>
      <div className="cal">
        {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => <small key={d}>{d}</small>)}
        {Array.from({ length: lead }, (_, i) => <span key={i} />)}
        {days.map((d) => { const s = totals(v, txs.filter((t) => t.date === d)); return (
          <button key={d} aria-pressed={day === d} aria-label={`${viDate(d)}: thu ${money(s.thu)}, chi ${money(s.chi)}`} onClick={() => setDay(day === d ? '' : d)}>
            <b>{+d.slice(8)}</b>{s.thu > 0 && <i className="thu">{short(s.thu)}</i>}{s.chi > 0 && <i className="chi">{short(s.chi)}</i>}
          </button>) })}
      </div>
      {day && (picked.length ? <ul>{picked.map((t) => <li key={t.id}>{t.note || catName(v, t.categoryId)}: <span className={t.type}>{money(t.amount)}</span></li>)}</ul> : <p className="muted">Ngày này không có khoản nào.</p>)}
    </section>
  )
}

export function Ledger({ v, edit, preset }: P & { preset?: string }) {
  const [p, setP] = useState<Period>(() => preset || (v.txs.length && !v.txs.some((t) => t.date.startsWith(today().slice(0, 7)))) ? { mode: 'all', from: '0000-01-01', to: '9999-12-31' } : monthPeriod())
  const [q, setQ] = useState(''), [acc, setAcc] = useState(preset ?? ''), [type, setType] = useState(''), [max, setMax] = useState(200)
  const dq = useDeferredValue(q)
  const list = useMemo(() => {
    const s = norm(dq), n = dq.replace(/\D/g, '')
    return v.txs.filter((t) => inPeriod(p, t.date) && (!acc || t.accountId === acc || t.toAccountId === acc) && (!type || t.type === type) &&
      (!s || has(t.note, s) || has(t.payee, s) || has(t.event, s) || has(catName(v, t.categoryId), s) || (n.length > 2 && String(t.amount).includes(n))))
  }, [v, p, dq, acc, type])
  const sum = totals(v, list)
  const days: [string, Tx[]][] = []
  for (const t of list.slice(0, max)) { const d = days[days.length - 1]; d?.[0] === t.date ? d[1].push(t) : days.push([t.date, [t]]) }
  return (
    <>
      <div className="filters"><PeriodPicker value={p} onChange={(x) => { setP(x); setMax(200) }} />
        <select aria-label="Tài khoản" value={acc} onChange={(e) => setAcc(e.target.value)}><option value="">Mọi tài khoản</option>{v.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <select aria-label="Loại" value={type} onChange={(e) => setType(e.target.value)}><option value="">Thu và chi</option><option value="thu">Chỉ thu</option><option value="chi">Chỉ chi</option><option value="ck">Chuyển khoản</option></select>
        <input type="search" placeholder="Tìm diễn giải, tên người, số tiền" aria-label="Tìm giao dịch" value={q} onChange={(e) => { setQ(e.target.value); setMax(200) }} /></div>
      <div className="tiles"><Tile name="Thu" n={sum.thu} cls="k-thu" /><Tile name="Chi" n={sum.chi} cls="k-chi" /><Tile name={`Chênh lệch · ${list.length} giao dịch`} n={sum.thu - sum.chi} /></div>
      {!list.length && <Empty><p>Không có giao dịch nào khớp bộ lọc.</p></Empty>}
      {days.map(([d, ts]) => { const s = totals(v, ts); return (
        <section className="card day" key={d}><div className="head"><h3>{viDate(d)}</h3><small>{s.thu > 0 && <span className="thu">+{money(s.thu)}</span>} {s.chi > 0 && <span className="chi">−{money(s.chi)}</span>}</small></div>
          {ts.map((t) => <TxRow key={t.id} v={v} t={t} forAcc={acc} onClick={() => edit(t)} />)}</section>) })}
      {list.length > max && <button className="block" onClick={() => setMax(max + 300)}>Xem thêm {list.length - max} giao dịch</button>}
    </>
  )
}

const VIEWS = { month: 'Theo tháng', quarter: 'Theo quý', cat: 'Hạng mục', acc: 'Tài khoản', payee: 'Người nhận/nộp', event: 'Công trình/Sự kiện' } as const
export function Reports({ v }: P) {
  const [p, setP] = useState<Period>(() => yearPeriod(+(v.txs[0]?.date ?? today()).slice(0, 4)))
  const [print, setPrint] = useState(false)
  const [acc, setAcc] = useState(''), [by, setBy] = useState<keyof typeof VIEWS>('month')
  const txs = useMemo(() => v.txs.filter((t) => inPeriod(p, t.date) && (!acc || t.accountId === acc)), [v, p, acc])
  const sum = totals(v, txs)
  const data = useMemo(() => {
    const g = groupBy(v, txs, by)
    if ((by !== 'month' && by !== 'quarter') || !g.length) return g
    const m = new Map(g.map((x) => [x.key, x])), out: Group[] = []
    const [a, b] = p.mode === 'all' ? [txs[txs.length - 1].date.slice(0, 7), txs[0].date.slice(0, 7)] : [p.from.slice(0, 7), p.to.slice(0, 7)]
    for (let k = a; k <= b && out.length < 600; k = shiftMonth(k, 1)) {
      const q = by === 'quarter' ? quarterOf(k) : { key: k, name: k.slice(5) + '/' + k.slice(0, 4) }
      if (out[out.length - 1]?.key !== q.key) out.push(m.get(q.key) ?? { ...q, thu: 0, chi: 0, n: 0 })
    }
    return out
  }, [v, txs, by, p])
  const excel = async () => {
    try {
      const m = await import('../lib/excel')
      const all = p.mode === 'all' && v.txs.length
      download(m.exportWorkbook(v, all ? v.txs[v.txs.length - 1].date : p.from, all ? v.txs[0].date : p.to, acc || undefined) as BlobPart, m.exportName(), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    } catch (e) { toast('Không xuất được: ' + (e as Error).message, { bad: true }) }
  }
  const skipped = txs.filter((t) => t.type !== 'ck' && !counted(v, t)).length
  return (
    <>
      <div className="filters"><PeriodPicker value={p} onChange={setP} />
        <select aria-label="Tài khoản" value={acc} onChange={(e) => setAcc(e.target.value)}><option value="">Mọi tài khoản</option>{v.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
      <div className="row out"><button disabled={!v.txs.length} onClick={() => setPrint(true)}>In hoặc lưu PDF</button><button disabled={!v.txs.length} onClick={() => void excel()}>Xuất Excel kỳ này</button></div>
      {print && <PrintDialog v={v} p={p} acc={acc || undefined} onClose={() => setPrint(false)} />}
      <div className="tabs" role="group" aria-label="Loại báo cáo">{Object.entries(VIEWS).map(([k, n]) => <button key={k} aria-pressed={by === k} onClick={() => setBy(k as typeof by)}>{n}</button>)}</div>
      <>
        <div className="tiles"><Tile name="Thu" n={sum.thu} cls="k-thu" /><Tile name="Chi" n={sum.chi} cls="k-chi" /><Tile name="Chênh lệch" n={sum.thu - sum.chi} /></div>
        {skipped > 0 && <p className="muted">Không tính {skipped} giao dịch chuyển khoản nội bộ hoặc điều chỉnh số dư.</p>}
        {!data.length ? <Empty><p>Kỳ này không có số liệu.</p></Empty> : by === 'month' || by === 'quarter'
          ? <section className="card"><ThuChiChart data={data} /></section>
          : <div className="cols"><section className="card"><h2>Chi</h2><RankBars data={data} k="chi" icon={by === 'cat' ? iconOf : undefined} /></section>
            <section className="card"><h2>Thu</h2><RankBars data={data} k="thu" icon={by === 'cat' ? iconOf : undefined} /></section></div>}
        {!!data.length && by !== 'cat' && <section className="card"><Table heads={[VIEWS[by], 'Thu', 'Chi', 'Chênh lệch']} rows={[...data.map((d) => [d.name, d.thu, d.chi, d.thu - d.chi]), ['Cộng', data.reduce((n, d) => n + d.thu, 0), data.reduce((n, d) => n + d.chi, 0), data.reduce((n, d) => n + d.thu - d.chi, 0)]]} foot /></section>}
      </>
    </>
  )
}
function Table({ heads, rows, foot }: { heads: string[]; rows: (string | number)[][]; foot?: boolean }) {
  return <div className="scroll"><table><thead><tr>{heads.map((h) => <th key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i} className={foot && i === rows.length - 1 ? 'foot' : ''}>{r.map((c, j) => <td key={j} className={typeof c === 'number' && c < 0 ? 'neg' : ''}>{typeof c === 'number' ? money(c) : c}</td>)}</tr>)}</tbody></table></div>
}

/** Mở sẵn phiếu chuyển tiền trả thẻ, lấy từ tài khoản thường dùng đầu tiên. */
export const payCard = (v: View, a: Account): Draft => {
  const i = cardInfo(v, a, today())
  return { type: 'ck', accountId: v.accounts.find((x) => !x.archived && (x.kind === 'bank' || x.kind === 'cash'))?.id, toAccountId: a.id, amount: i.toPay || i.owed, note: 'Trả thẻ ' + a.name }
}
export function Accounts({ v, go, edit }: P) {
  const [e, setE] = useState<Partial<Account> | null>(null), [adj, setAdj] = useState<Account | null>(null)
  const n = useMemo(() => { const m = new Map<string, number>(); for (const t of v.txs) for (const a of [t.accountId, t.toAccountId]) if (a) m.set(a, (m.get(a) ?? 0) + 1); return m }, [v])
  const row = (a: Account) => (
    <div className="acc" key={a.id}><span className="ic">{KINDS[a.kind][1]}</span>
      <button className="body" onClick={() => go('so/' + a.id)}><b>{a.name}</b><small>{KINDS[a.kind][0]} · {n.get(a.id) ?? 0} giao dịch</small>{a.card && <CardLine v={v} a={a} />}</button>
      <strong className={v.balances.get(a.id)! < 0 ? 'neg' : ''}>{money(v.balances.get(a.id)!)}</strong>
      {a.card && !a.archived && <button onClick={() => edit(payCard(v, a))}>Trả thẻ</button>}<button onClick={() => setAdj(a)} title="Điều chỉnh số dư theo thực tế">Điều chỉnh</button><button onClick={() => setE(a)}>Sửa</button></div>)
  const open = v.accounts.filter((a) => !a.archived), shut = v.accounts.filter((a) => a.archived)
  return (
    <>
      <div className="head"><p className="muted">Bấm vào tên để xem giao dịch của tài khoản.</p><button className="primary" onClick={() => setE({ kind: 'cash', initial: 0 })}>Thêm tài khoản</button></div>
      <section className="card">{open.map(row)}{!open.length && <Empty><p>Chưa có tài khoản nào.</p></Empty>}</section>
      {!!shut.length && <section className="card"><h2>Đã ngừng dùng</h2>{shut.map(row)}</section>}
      {e && <AccForm v={v} a={e} count={n.get(e.id ?? '') ?? 0} onClose={() => setE(null)} />}
      {adj && <Adjust v={v} a={adj} onClose={() => setAdj(null)} />}
    </>
  )
}
function AccForm({ v, a, count, onClose }: { v: View; a: Partial<Account>; count: number; onClose: () => void }) {
  const [x, set] = useState(a), [err, setErr] = useState('')
  const submit = async () => {
    const name = x.name?.trim()
    if (!name) return setErr('Chưa nhập tên tài khoản.')
    if (v.accounts.some((o) => o.id !== a.id && norm(o.name) === norm(name))) return setErr('Đã có tài khoản tên này.')
    const day = (n: number) => n >= 1 && n <= 31
    if (x.kind === 'credit' && x.card && !(day(x.card.statement) && day(x.card.due))) return setErr('Ngày sao kê và ngày đến hạn phải từ 1 đến 31.')
    if (await attempt(save({ ...(a.id ? v.acc.get(a.id) : {}), t: 'acc', id: a.id ?? newId('a'), name, kind: x.kind!, initial: x.initial ?? 0, archived: x.archived || undefined, card: x.kind === 'credit' && x.card ? x.card : undefined }), 'Đã lưu tài khoản.')) onClose()
  }
  const del = async () => {
    const old = v.acc.get(a.id!)!
    const txs = v.txs.filter((t) => t.accountId === a.id || t.toAccountId === a.id)
    if (!confirm(`Xoá tài khoản “${old.name}” cùng ${txs.length} giao dịch của nó?\nNếu chỉ muốn ẩn đi, hãy chọn “Ngừng dùng”.`)) return
    if (await attempt(remove(old, ...txs), 'Đã xoá tài khoản.', () => void attempt(save(old, ...txs)))) onClose()
  }
  return (
    <Dialog title={a.id ? 'Sửa tài khoản' : 'Thêm tài khoản'} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <label>Tên tài khoản<input autoFocus value={x.name ?? ''} maxLength={100} onChange={(e) => set({ ...x, name: e.target.value })} /></label>
      <label>Loại<select value={x.kind} onChange={(e) => set({ ...x, kind: e.target.value as Account['kind'] })}>{Object.entries(KINDS).filter(([k]) => k !== 'saving' || a.kind === 'saving').map(([k, [n, i]]) => <option key={k} value={k}>{i} {n}</option>)}</select></label>
      <label>Số dư ban đầu<MoneyInput signed value={x.initial ?? 0} onChange={(initial) => set({ ...x, initial })} /></label>
      {x.kind === 'credit' && <label className="check"><input type="checkbox" checked={!!x.card} onChange={(e) => set({ ...x, card: e.target.checked ? { limit: 0, statement: 20, due: 5 } : undefined })} />Theo dõi sao kê và nhắc hạn trả</label>}
      {x.kind === 'credit' && x.card && <><label>Hạn mức thẻ<MoneyInput value={x.card.limit} onChange={(limit) => set({ ...x, card: { ...x.card!, limit } })} /></label>
        <div className="two"><label>Ngày sao kê<input type="number" min={1} max={31} value={x.card.statement || ''} onChange={(e) => set({ ...x, card: { ...x.card!, statement: Math.floor(+e.target.value) } })} /></label>
          <label>Ngày đến hạn trả<input type="number" min={1} max={31} value={x.card.due || ''} onChange={(e) => set({ ...x, card: { ...x.card!, due: Math.floor(+e.target.value) } })} /></label></div>
        <p className="muted">Tiền đang nợ thẻ là số âm. Nếu thẻ đang có dư nợ, nhập số dư ban đầu có dấu trừ, ví dụ -3.000.000.</p></>}
      {a.id && <label className="check"><input type="checkbox" checked={!!x.archived} onChange={(e) => set({ ...x, archived: e.target.checked })} />Ngừng dùng (ẩn khỏi tổng số dư, giữ nguyên giao dịch)</label>}
      {err && <p className="err" role="alert">{err}</p>}
      <footer>{a.id && <button type="button" className="danger" onClick={() => void del()}>Xoá{count ? ` cùng ${count} giao dịch` : ''}</button>}<button className="primary">Lưu</button></footer>
    </form></Dialog>)
}
function Adjust({ v, a, onClose }: { v: View; a: Account; onClose: () => void }) {
  const cur = v.balances.get(a.id)!, [n, set] = useState(cur), d = n - cur
  const submit = async () => {
    if (!d) return onClose()
    const type = d > 0 ? 'thu' : 'chi', id = categoryIdFor(type, 'Điều chỉnh số dư')
    const c = v.cat.get(id)
    if (await attempt(save(...(c ? [] : [{ t: 'cat' as const, id, name: 'Điều chỉnh số dư', type: type as 'thu' | 'chi', excluded: true }]),
      { t: 'tx', id: newId('t'), type, date: today(), time: nowTime(), amount: Math.abs(d), accountId: a.id, categoryId: id, note: 'Điều chỉnh số dư theo thực tế' }), 'Đã điều chỉnh số dư.')) onClose()
  }
  return <Dialog title={'Điều chỉnh số dư: ' + a.name} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); void submit() }}>
    <p>Số dư trong sổ: <b>{money(cur)} đ</b></p><label>Số dư thực tế<MoneyInput signed autoFocus value={n} onChange={set} /></label>
    <p className="muted">{d ? `App sẽ ghi một giao dịch ${d > 0 ? 'thu' : 'chi'} ${money(Math.abs(d))} đ, không tính vào báo cáo thu chi.` : 'Khớp, không cần điều chỉnh.'}</p>
    <footer><button className="primary">Điều chỉnh</button></footer></form></Dialog>
}

export function Categories({ v }: P) {
  const [type, setType] = useState<'chi' | 'thu'>('chi'), [e, setE] = useState<Partial<Category> | null>(null)
  return (
    <>
      <div className="head"><div className="seg" role="group" aria-label="Loại hạng mục"><button aria-pressed={type === 'chi'} onClick={() => setType('chi')}>Hạng mục chi</button><button aria-pressed={type === 'thu'} onClick={() => setType('thu')}>Hạng mục thu</button></div>
        <button className="primary" onClick={() => setE({ type })}>Thêm hạng mục</button></div>
      <section className="card">{catTree(v, type).map((c) => <button key={c.id} className={'catrow' + (c.parentId ? ' sub' : '')} onClick={() => setE(c)}>{!c.parentId && iconOf(c.name) + ' '}{c.name}{c.excluded && <small>không tính vào báo cáo</small>}</button>)}</section>
      {e && <CatForm v={v} c={e} onClose={() => setE(null)} />}
    </>
  )
}
function CatForm({ v, c, onClose }: { v: View; c: Partial<Category>; onClose: () => void }) {
  const [x, set] = useState(c), [err, setErr] = useState(''), [to, setTo] = useState('')
  const kids = v.categories.filter((k) => c.id && k.parentId === c.id)
  const used = v.txs.filter((t) => c.id && t.categoryId === c.id)
  const submit = async () => {
    const name = x.name?.trim()
    if (!name) return setErr('Chưa nhập tên hạng mục.')
    if (v.categories.some((o) => o.id !== c.id && o.type === c.type && (o.parentId ?? '') === (x.parentId ?? '') && norm(o.name) === norm(name))) return setErr('Đã có hạng mục tên này.')
    if (await attempt(save({ t: 'cat', id: c.id ?? newId('c'), name, type: c.type!, parentId: x.parentId || undefined, excluded: x.excluded || undefined }), 'Đã lưu hạng mục.')) onClose()
  }
  const del = async () => {
    if (kids.length) return setErr('Hãy xoá hoặc chuyển các hạng mục con trước.')
    if (used.length && !to) return setErr(`Đang có ${used.length} giao dịch. Chọn hạng mục nhận các giao dịch này trước khi xoá.`)
    const buds = v.budgets.filter((b) => b.categoryId === c.id)
    if (await attempt(remove(c as Category, ...buds), undefined) && await attempt(save(...used.map((t) => ({ ...t, categoryId: to }))), 'Đã xoá hạng mục.')) onClose()
  }
  return (
    <Dialog title={c.id ? 'Sửa hạng mục' : 'Thêm hạng mục'} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <label>Tên hạng mục<input autoFocus value={x.name ?? ''} maxLength={100} onChange={(e) => set({ ...x, name: e.target.value })} /></label>
      {!kids.length && <label>Thuộc hạng mục cha<select value={x.parentId ?? ''} onChange={(e) => set({ ...x, parentId: e.target.value })}><option value="">Không, đây là hạng mục cha</option>{v.categories.filter((k) => k.type === c.type && !k.parentId && k.id !== c.id).map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></label>}
      <label className="check"><input type="checkbox" checked={!!x.excluded} onChange={(e) => set({ ...x, excluded: e.target.checked })} />Không tính vào tổng thu chi của báo cáo (vẫn tính vào số dư)</label>
      {used.length > 0 && <label>Khi xoá, chuyển {used.length} giao dịch sang<CatSelect v={{ ...v, categories: v.categories.filter((k) => k.id !== c.id) }} type={c.type!} value={to} onChange={setTo} none="Chọn hạng mục" /></label>}
      {err && <p className="err" role="alert">{err}</p>}
      <footer>{c.id && <button type="button" className="danger" onClick={() => void del()}>Xoá</button>}<button className="primary">Lưu</button></footer>
    </form></Dialog>)
}

/** Hạn mức chi hằng tháng cho từng hạng mục. */
export function Budgets({ v, go, full }: { v: View; go: (p: string) => void; full?: boolean }) {
  const [e, setE] = useState<Partial<Budget> | null>(null)
  const p = monthPeriod()
  const spent = (id: string) => v.txs.reduce((n, t) => n + (t.type === 'chi' && inPeriod(p, t.date) && (t.categoryId === id || v.cat.get(t.categoryId ?? '')?.parentId === id) ? t.amount : 0), 0)
  if (!full && !v.budgets.length) return null
  const list = <>{v.budgets.map((b) => {
    const s = spent(b.categoryId), over = s > b.amount, near = !over && s >= b.amount * 0.8
    return <button key={b.id} className="rank" onClick={() => (full ? setE(b) : go('hanmuc'))}><span className="nm">{catName(v, b.categoryId)}</span>
      <span className="num">{money(s)} / {money(b.amount)}<small className={over ? 'neg' : ''}>{over ? `⚠ Vượt ${money(s - b.amount)}` : near ? `⚠ Còn ${money(b.amount - s)}` : `Còn ${money(b.amount - s)}`}</small></span>
      <span className="track"><span className={over ? 'k-over' : 'k-chi'} style={{ width: `${Math.min(100, (s / (b.amount || 1)) * 100)}%` }} /></span></button>
  })}</>
  if (!full) return <section className="card"><h2>Hạn mức chi tháng này</h2>{list}</section>
  return <><div className="head"><p className="muted">Hạn mức áp dụng lặp lại cho mọi tháng.</p><button className="primary" onClick={() => setE({})}>Thêm hạn mức</button></div>
    <section className="card">{v.budgets.length ? list : <Empty><p>Chưa đặt hạn mức. Ví dụ: Ăn uống 5.000.000 đ mỗi tháng.</p></Empty>}</section>
    {e && <BudForm v={v} b={e} onClose={() => setE(null)} />}</>
}
function BudForm({ v, b, onClose }: { v: View; b: Partial<Budget>; onClose: () => void }) {
  const [x, set] = useState(b)
  const submit = async () => {
    if (!x.categoryId || !x.amount) return toast('Chọn hạng mục và nhập số tiền.', { bad: true })
    const id = b.id ?? v.budgets.find((o) => o.categoryId === x.categoryId)?.id ?? newId('b')
    if (await attempt(save({ t: 'bud', id, categoryId: x.categoryId, amount: x.amount }), 'Đã lưu hạn mức.')) onClose()
  }
  return <Dialog title="Hạn mức chi hằng tháng" onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); void submit() }}>
    <label>Hạng mục<CatSelect v={v} type="chi" value={x.categoryId} none="Chọn hạng mục" onChange={(categoryId) => set({ ...x, categoryId })} /></label>
    <label>Số tiền mỗi tháng<MoneyInput value={x.amount ?? 0} onChange={(amount) => set({ ...x, amount })} /></label>
    <footer>{b.id && <button type="button" className="danger" onClick={() => { void attempt(remove(b as Budget), 'Đã xoá hạn mức.'); onClose() }}>Xoá</button>}<button className="primary">Lưu</button></footer></form></Dialog>
}
