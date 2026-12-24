import { useDeferredValue, useMemo, useState } from 'react'
import { catName, counted, delta, finance, groupBy, quarterOf, spentUntil, totals, type Group, type View } from '../lib/calc'
import { iconOf } from '../lib/defaults'
import { useCloud } from '../lib/cloud'
import { adjustment, cardInfo } from '../lib/plans'
import { remove, save } from '../lib/store'
import type { Account, Budget, Category, Tx } from '../lib/types'
import { addDays, daysBetween, money, newId, norm, shiftMonth, today, viDate } from '../lib/util'
import { Donut, MiniBars, RankBars, ThuChiChart } from './Chart'
import { CatIcon, Icon, type IconName } from './Icons'
import { attempt, catTree, CatSelect, Dialog, download, Empty, has, inPeriod, KINDS, MoneyInput, monthPeriod, PeriodPicker, quarterPeriod, toast, yearPeriod, type Period } from './common'
import { Alerts, CardLine, SavingsPage, useSoon } from './Plans'
import { PrintDialog } from './Print'
import { useSyncLabel } from './Settings'
import { dayLabel, type Draft } from './TxForm'

export interface P { v: View; edit: (d: Draft) => void; go: (page: string) => void }

const Tile = ({ name, n, cls }: { name: string; n: number; cls?: string }) =>
  <div className="tile"><span>{cls && <i className={cls} />}{name}</span><strong className={n < 0 ? 'neg' : ''}>{money(n)}{'\u00a0'}đ</strong></div>

/** Một dòng ghi chép: hạng mục bên trái, số tiền và tài khoản bên phải. */
export function TxRow({ v, t, onClick, forAcc, date }: { v: View; t: Tx; onClick: () => void; forAcc?: string; date?: boolean }) {
  const ck = t.type === 'ck', c = v.cat.get(t.categoryId ?? '')
  const name = ck ? 'Chuyển khoản' : c?.name ?? 'Chưa phân loại'
  const acc = v.acc.get(t.accountId)?.name
  const plus = forAcc && ck ? delta(t, forAcc) > 0 : t.type === 'thu'
  return (
    <button className="tx" onClick={onClick}>
      <CatIcon name={name} parent={v.cat.get(c?.parentId ?? '')?.name} />
      <span className="body"><b>{name}</b><small>{[t.note, t.payee, t.event].filter(Boolean).join(' · ')}</small>{date && <small>{dayLabel(t.date)}</small>}</span>
      <span className="end"><span className={'amt ' + (ck && !forAcc ? '' : plus ? 'thu' : 'chi')}><span className="sr">{ck && !forAcc ? '' : plus ? 'Thu ' : 'Chi '}</span>{money(t.amount)} đ</span>
        <small>{ck ? `${acc} → ${v.acc.get(t.toAccountId!)?.name}` : acc}</small></span>
    </button>
  )
}

const SPANS = { week: 'Tuần này', month: 'Tháng này', quarter: 'Quý này', year: 'Năm nay' } as const
const spanOf = (k: keyof typeof SPANS): Period => {
  const d = today()
  if (k === 'week') { const a = addDays(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7)); return { mode: 'range', from: a, to: addDays(a, 6) } }
  return k === 'month' ? monthPeriod() : k === 'quarter' ? quarterPeriod(d.slice(0, 7)) : yearPeriod(+d.slice(0, 4))
}
const HIDE = 'stc-hide-balance', SPAN = 'stc-home-span', FAV = 'stc-fav', HEAD = 'stc-home-balance'

/** Mọi tính năng, xếp nhóm như trang "Tất cả tính năng" của MISA. */
export const FEATURES: [string, [string, string, IconName][]][] = [
  ['Tài khoản', [['taikhoan', 'Tài khoản chi tiêu', 'wallet'], ['tietkiem', 'Quản lý sổ tiết kiệm', 'save']]],
  ['Ghi chép nhanh', [['mau', 'Ghi chép mẫu', 'tpl'], ['nhap', 'Nhập từ Excel', 'excel'], ['so', 'Lịch sử ghi chép', 'history'], ['dinhky', 'Ghi chép định kỳ', 'repeat']]],
  ['Báo cáo', [['baocao', 'Tài chính hiện tại', 'chart'], ['baocao/thang', 'Báo cáo thu chi', 'pie'], ['baocao/chi', 'Phân tích chi tiêu', 'spend'], ['baocao/thu', 'Phân tích thu', 'income'], ['baocao/doituong', 'Đối tượng thu/chi', 'user'], ['baocao/sukien', 'Chuyến đi, sự kiện', 'trip'], ['baocao/taikhoan', 'Thu chi theo tài khoản', 'wallet']]],
  ['Kế hoạch và kiểm soát', [['hanmuc', 'Hạn mức chi', 'target'], ['hangmuc', 'Hạng mục thu/chi', 'list'], ['vayno', 'Theo dõi vay nợ', 'debt']]],
  ['Cài đặt', [['caidat', 'Đồng bộ và dữ liệu', 'sync']]],
]
const FLAT = FEATURES.flatMap(([, x]) => x)
const TileLink = ([k, n, i]: [string, string, IconName]) => <a key={k} href={'#' + k}><Icon n={i} size={32} /><span>{n}</span></a>
export function Features() {
  const [g, setG] = useState('')
  return <><div className="chips pick" role="group" aria-label="Nhóm tính năng">{['', ...FEATURES.map(([n]) => n)].map((n) => <button key={n} aria-pressed={g === n} onClick={() => setG(n)}>{n || 'Tất cả'}</button>)}</div>
    {FEATURES.filter(([n]) => !g || g === n).map(([n, x]) => <section className="card" key={n}><h2>{n}</h2><div className="tilegrid duo">{x.map(TileLink)}</div></section>)}</>
}

/** Thẻ "Tính năng thường dùng", bấm bút chì để tự chọn tối đa 7 mục. */
function Favourites() {
  const [fav, setFav] = useState<string[]>(() => localStorage.getItem(FAV)?.split(',').filter((k) => FLAT.some(([x]) => x === k)) ?? ['so', 'hangmuc', 'nhap'])
  const [edit, setEdit] = useState(false)
  const flip = (k: string) => { const n = fav.includes(k) ? fav.filter((x) => x !== k) : [...fav, k]; localStorage.setItem(FAV, n.join(',')); setFav(n) }
  return <section className="card"><div className="head"><h2>Tính năng thường dùng</h2><button className="icon soft" onClick={() => setEdit(true)} aria-label="Chỉnh sửa tính năng thường dùng"><Icon n="edit" size={20} /></button></div>
    <div className="tilegrid duo four">{fav.map((k) => TileLink(FLAT.find(([x]) => x === k)!))}<a href="#tinhnang" className="all"><Icon n="grid" size={32} /><span>Tất cả</span></a></div>
    {edit && <Dialog title="Tính năng thường dùng" onClose={() => setEdit(false)}><p className="muted">Chọn tối đa 7 mục để hiện ở Tổng quan.</p>
      {FLAT.map(([k, n]) => <label className="check" key={k}><input type="checkbox" checked={fav.includes(k)} disabled={!fav.includes(k) && fav.length > 6} onChange={() => flip(k)} />{n}</label>)}</Dialog>}</section>
}

const tiny = (n: number) => (n >= 1e9 ? (n / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + 'Tỷ' : n >= 1e6 ? (n / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + 'Tr' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n))
/** Lịch tháng: mỗi ngày ghi tổng thu, tổng chi; bấm vào ngày để xem các khoản. */
function Calendar({ v, edit }: { v: View; edit: P['edit'] }) {
  const [ym, setYm] = useState(today().slice(0, 7)), [day, setDay] = useState('')
  const [y, m] = ym.split('-').map(Number)
  const by = useMemo(() => { const g = new Map<string, Tx[]>(); for (const t of v.txs) if (t.date.startsWith(ym)) g.set(t.date, [...(g.get(t.date) ?? []), t]); return g }, [v, ym])
  const sum = totals(v, [...by.values()].flat())
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7 // tuần bắt đầu từ thứ Hai
  const days = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`)
  const move = (n: number) => { setYm(shiftMonth(ym, n)); setDay('') }
  return <div className="calbox"><div className="calhead"><button className="icon plain" onClick={() => move(-1)} aria-label="Tháng trước"><Icon n="left" size={20} /></button><b>tháng {m} {y}</b><button className="icon plain" onClick={() => move(1)} aria-label="Tháng sau"><Icon n="right" size={20} /></button></div>
    <dl className="cal3"><div><dt>Tổng thu</dt><dd className="thu">{money(sum.thu)} đ</dd></div><div><dt>Tổng chi</dt><dd className="chi">{money(sum.chi)} đ</dd></div><div><dt>Chênh lệch</dt><dd>{money(sum.thu - sum.chi)} đ</dd></div></dl>
    <div className="cal">{['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => <small key={d}>{d}</small>)}
      {Array.from({ length: lead }, (_, i) => <span key={i} />)}
      {days.map((d) => { const s = totals(v, by.get(d) ?? []); return <button key={d} className={d === today() ? 'now' : undefined} aria-pressed={day === d} aria-label={`${viDate(d)}: thu ${money(s.thu)}, chi ${money(s.chi)}`} onClick={() => setDay(day === d ? '' : d)}>
        <span>{+d.slice(8)}</span>{s.thu > 0 && <i className="thu">{tiny(s.thu)}</i>}{s.chi > 0 && <i className="chi">{tiny(s.chi)}</i>}</button> })}</div>
    {day && (by.has(day) ? by.get(day)!.map((t) => <TxRow key={t.id} v={v} t={t} onClick={() => edit(t)} />) : <p className="muted">Ngày {viDate(day)} không có khoản nào.</p>)}</div>
}

export function Home({ v, edit, go }: P) {
  const c = useCloud(), [cls, label] = useSyncLabel()
  const [hide, setHide] = useState(localStorage.getItem(HIDE) === '1')
  const [full, setFull] = useState(false), [all, setAll] = useState(localStorage.getItem(HEAD) === '1')
  const [side, setSide] = useState<'chi' | 'thu'>('chi'), [cal, setCal] = useState(false)
  const [span, setSpan] = useState<keyof typeof SPANS>(() => { const s = localStorage.getItem(SPAN) as keyof typeof SPANS; return s in SPANS ? s : 'month' })
  const p = spanOf(span)
  const data = useMemo(() => {
    const cur = v.txs.filter((t) => inPeriod(p, t.date)), d = today(), ym = d.slice(0, 7), day = d.slice(8)
    return { sum: totals(v, cur), cats: groupBy(v, cur, 'cat'), now: spentUntil(v, ym, day), before: spentUntil(v, shiftMonth(ym, -1), day) }
  }, [v, p.from, p.to]) // eslint-disable-line
  const f = useMemo(() => finance(v), [v]), head = all ? f.net : f.avail
  const name = c.user?.email.split('@')[0] ?? 'Sổ Thu Chi', soon = useSoon(v).length
  const { thu, chi } = data.sum, vnd = (n: number) => (hide ? '••••••' : money(n)) + ' đ'
  const line = (n: string, x: number, to: string) => <a className="bal" href={'#' + to}><span>{n}</span><b>{vnd(x)}</b></a>
  return (
    <>
      <section className="banner"><div className="hello"><span className="ava">{name.slice(0, 1).toUpperCase()}</span><span className="grow"><small>Xin chào!</small><b>{name}</b></span>
        <button className="icon" onClick={() => go('caidat')} aria-label={'Đồng bộ: ' + label} title={label}><Icon n="sync" /><i className={'dot ' + cls} /></button>
        <button className="icon" onClick={() => document.getElementById('nhac')?.scrollIntoView({ behavior: 'smooth' })} aria-label={soon ? `${soon} khoản sắp đến hạn` : 'Không có khoản sắp đến hạn'}><Icon n="bell" />{soon > 0 && <i className="badge">{soon}</i>}</button></div>
        <div className="wallet"><div className="total"><span className="grow"><label className="pill"><select aria-label="Loại số dư" value={all ? '1' : ''} onChange={(e) => { localStorage.setItem(HEAD, e.target.value); setAll(!!e.target.value) }}><option value="">Số dư khả dụng</option><option value="1">Tài chính hiện tại</option></select><Icon n="down" size={16} /></label>
          <span className="hero"><strong className={head < 0 && !hide ? 'neg' : ''}>{vnd(head)}</strong>
            <button className="icon plain" onClick={() => { localStorage.setItem(HIDE, hide ? '' : '1'); setHide(!hide) }} aria-label={hide ? 'Hiện số dư' : 'Ẩn số dư'}><Icon n={hide ? 'eyeoff' : 'eye'} size={22} /></button></span></span>
          <button className="icon plain" onClick={() => go('taikhoan')} aria-label="Xem các tài khoản"><Icon n="right" /></button></div>
          {line('Tài khoản chi tiêu', f.spend, 'taikhoan')}
          {full && <>{line('Sổ tiết kiệm', f.saving, 'tietkiem')}{line('Cho vay chưa thu', f.lent, 'vayno')}{line('Đi vay chưa trả', -f.owe, 'vayno')}{all && line('Tài khoản ngừng sử dụng', f.all - f.spend - f.saving, 'taikhoan')}</>}
          <button className="unfold" aria-expanded={full} aria-label={full ? 'Thu gọn số dư' : 'Xem chi tiết số dư'} onClick={() => setFull(!full)}><Icon n={full ? 'up' : 'down'} size={20} /></button></div></section>
      <Favourites />
      {!v.txs.length && <section className="card"><Empty><h2>Sổ đang trống</h2><p>Nhập file Excel đã xuất từ Sổ Thu Chi MISA, hoặc ghi giao dịch đầu tiên.</p>
        <div className="row"><button className="primary" onClick={() => go('nhap')}>Nhập file Excel</button><button onClick={() => edit({})}>Ghi giao dịch</button></div></Empty></section>}
      <section className="card"><div className="head"><div><h2>Tình hình thu chi</h2>{!cal && <label className="pill text"><select aria-label="Kỳ xem" value={span} onChange={(e) => { const s = e.target.value as keyof typeof SPANS; localStorage.setItem(SPAN, s); setSpan(s) }}>{Object.entries(SPANS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select><Icon n="down" size={16} /></label>}</div>
        <div className="switch" role="group" aria-label="Kiểu xem"><button aria-pressed={!cal} aria-label="Xem biểu đồ" onClick={() => setCal(false)}><Icon n="pie" /></button><button aria-pressed={cal} aria-label="Xem lịch" onClick={() => setCal(true)}><Icon n="cal" /></button></div></div>
        {cal ? <Calendar v={v} edit={edit} /> : <>
          <div className="pair">{(['chi', 'thu'] as const).map((k) => <button key={k} aria-pressed={side === k} onClick={() => setSide(k)}><small>{k === 'chi' ? 'Chi' : 'Thu'}</small><b className={k}>{money(data.sum[k])} đ</b></button>)}</div>
          <div className="bal"><span>Chênh lệch</span><b>{money(thu - chi)} đ</b></div>
          {span === 'month' && data.before > 0 && <p className="muted">Chi đến hôm nay {data.now > data.before ? 'tăng' : 'giảm'} {Math.round((Math.abs(data.now - data.before) / data.before) * 100)}% so với cùng kỳ tháng trước ({money(data.before)} đ).</p>}
          {data.sum[side] > 0 ? <Donut data={data.cats} k={side} /> : <p className="muted">Chưa có khoản {side} nào trong kỳ này.</p>}</>}
        <div className="head foot-links"><a className="link" href={cal ? '#baocao/thang' : '#baocao/' + side}>Xem báo cáo</a><a className="link" href="#so">Lịch sử ghi chép</a></div></section>
      <div id="nhac"><Alerts v={v} edit={edit} go={go} /></div>
      <Budgets v={v} go={go} />
      {!!v.txs.length && <section className="card recent"><div className="head"><h2>Ghi chép gần đây</h2><a className="link" href="#so">Xem tất cả</a></div>
        {v.txs.slice(0, 6).map((t) => <TxRow key={t.id} v={v} t={t} date onClick={() => edit(t)} />)}</section>}
    </>
  )
}

/** Trang Khác: thẻ tài khoản Google, mục hay dùng và cài đặt. */
export function More() {
  const c = useCloud(), [cls, label] = useSyncLabel(), mail = c.user?.email
  const row = ([k, n, i]: [string, string, IconName]) => <a className="mrow" key={k} href={'#' + k}><Icon n={i} /><span className="grow">{n}</span><Icon n="right" size={18} /></a>
  const pick = (...ks: string[]) => ks.map((k) => row(FLAT.find(([x]) => x === k)!))
  return <><a className="card me" href="#caidat"><span className="ava">{(mail ?? 'S').slice(0, 1).toUpperCase()}</span><span className="grow"><b>{mail?.split('@')[0] ?? 'Chưa đăng nhập'}</b><small>{mail ?? 'Đăng nhập Google để đồng bộ giữa các máy'}</small><small><i className={'dot ' + cls} />{label}</small></span><Icon n="right" size={18} /></a>
    <section className="mgroup"><div className="head"><h2>Bạn hay dùng</h2><a className="link" href="#tinhnang">Xem tất cả</a></div><div className="card duo">{pick('so', 'hangmuc', 'nhap')}</div></section>
    <section className="mgroup"><h2>Kế hoạch và kiểm soát</h2><div className="card duo">{pick('hanmuc', 'dinhky', 'mau', 'vayno', 'tietkiem')}</div></section>
    <section className="mgroup"><h2>Cài đặt</h2><div className="card duo">{pick('caidat')}{row(['baocao/thang', 'Xuất Excel, in PDF', 'print'])}</div></section></>
}

const DAYS = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy']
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
        <section className="card day" key={d}><div className="head"><h3>{d === today() ? 'Hôm nay' : d === addDays(today(), -1) ? 'Hôm qua' : DAYS[new Date(d + 'T00:00:00Z').getUTCDay()]} <small>{viDate(d)}</small></h3><small>{s.thu > 0 && <span className="thu">{money(s.thu)} đ</span>} {s.chi > 0 && <span className="chi">{money(s.chi)} đ</span>}</small></div>
          {ts.map((t) => <TxRow key={t.id} v={v} t={t} forAcc={acc} onClick={() => edit(t)} />)}</section>) })}
      {list.length > max && <button className="block" onClick={() => setMax(max + 300)}>Xem thêm {list.length - max} giao dịch</button>}
    </>
  )
}

type By = 'month' | 'quarter' | 'cat' | 'acc' | 'payee' | 'event'
const VIEWS: Record<string, [string, string, By, 'thu' | 'chi' | undefined, IconName]> = {
  thang: ['Tình hình thu chi', 'Tháng', 'month', undefined, 'chart'],
  chi: ['Phân tích chi tiêu', 'Hạng mục', 'cat', 'chi', 'spend'], thu: ['Phân tích thu', 'Hạng mục', 'cat', 'thu', 'income'],
  doituong: ['Đối tượng thu/chi', 'Đối tượng', 'payee', undefined, 'user'], sukien: ['Chuyến đi, sự kiện', 'Công trình/Sự kiện', 'event', undefined, 'trip'],
  taikhoan: ['Thu chi theo tài khoản', 'Tài khoản', 'acc', undefined, 'wallet'],
}
export const reportTitle = (k?: string) => VIEWS[k ?? '']?.[0]

/** Trang chính của Báo cáo: tài chính hiện tại, 5 tháng gần nhất và danh sách báo cáo. */
export function ReportHome({ v, go, edit }: P) {
  const ym = today().slice(0, 7)
  const f = useMemo(() => finance(v), [v])
  const m = useMemo(() => {
    const g = new Map(groupBy(v, v.txs, 'month').map((x) => [x.key, x]))
    const months = [-4, -3, -2, -1, 0].map((n): Group => { const k = shiftMonth(ym, n); return g.get(k) ?? { key: k, name: k, thu: 0, chi: 0, n: 0 } })
    return { months }
  }, [v, ym])
  const [prev, cur] = m.months.slice(3), rate = prev.chi ? Math.round((cur.chi / prev.chi - 1) * 100) : null
  const tile = (k: string, n: string, i: IconName) => <a key={k} href={'#' + k}><Icon n={i} /><span>{n}</span></a>
  return <>
    <section className="banner fin"><small>Tài chính hiện tại</small><strong>{money(f.net)} đ</strong>
      <div className="two"><button onClick={() => go('taikhoan')}><small>Tổng có</small><b>{money(f.own)} đ</b><i><Icon n="right" size={16} /></i></button><button onClick={() => go('vayno')}><small>Tổng nợ</small><b>{money(f.owe)} đ</b><i><Icon n="right" size={16} /></i></button></div></section>
    <section className="card"><div className="head"><div><h2>Tình hình thu chi</h2><small>5 tháng gần nhất</small></div><a className="link" href="#baocao/thang">Xem chi tiết</a></div>
      <div className="mini"><MiniBars data={m.months} />{rate !== null && <div><small>Chi tiêu so với tháng {+prev.key.slice(5)}</small><strong className={rate > 0 ? 'chi' : 'thu'}>{rate > 0 ? '↑' : rate < 0 ? '↓' : ''} {Math.abs(rate)}%</strong></div>}</div></section>
    <section className="card"><Calendar v={v} edit={edit} /></section>
    <div className="tilegrid two-col duo">{tile('baocao/chi', 'Phân tích chi tiêu', 'spend')}{tile('baocao/thu', 'Phân tích thu', 'income')}{tile('vayno', 'Theo dõi vay nợ', 'debt')}
      {tile('baocao/doituong', 'Đối tượng thu/chi', 'user')}{tile('baocao/sukien', 'Chuyến đi, sự kiện', 'trip')}{tile('baocao/taikhoan', 'Thu chi theo tài khoản', 'wallet')}</div>
    <Budgets v={v} go={go} />
    <p className="muted">Tổng có là số dư mọi tài khoản, kể cả đã ngừng sử dụng, cộng tiền cho vay chưa thu. Tổng nợ là tiền đi vay chưa trả.</p>
  </>
}

export function Reports({ v, view }: P & { view: string }) {
  const [, head, base, side] = VIEWS[view]
  const [p, setP] = useState<Period>(() => yearPeriod(+(v.txs[0]?.date ?? today()).slice(0, 4)))
  const [print, setPrint] = useState(false)
  const [acc, setAcc] = useState(''), [q4, setQ4] = useState(false)
  const by: By = base === 'month' && q4 ? 'quarter' : base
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
      {base === 'month' && <div className="utabs" role="group" aria-label="Gộp theo"><button aria-pressed={!q4} onClick={() => setQ4(false)}>Theo tháng</button><button aria-pressed={q4} onClick={() => setQ4(true)}>Theo quý</button></div>}
      <>
        <div className="tiles"><Tile name="Thu" n={sum.thu} cls="k-thu" /><Tile name="Chi" n={sum.chi} cls="k-chi" /><Tile name="Chênh lệch" n={sum.thu - sum.chi} /></div>
        {skipped > 0 && <p className="muted">Không tính {skipped} giao dịch điều chỉnh số dư, chuyển khoản hoặc đã đánh dấu không tính vào báo cáo.</p>}
        {!data.length ? <Empty><p>Kỳ này không có số liệu.</p></Empty> : by === 'month' || by === 'quarter'
          ? <section className="card"><ThuChiChart data={data} /></section>
          : side ? <section className="card"><h2>{side === 'chi' ? 'Tổng chi' : 'Tổng thu'}: <span className={side}>{money(sum[side])} đ</span></h2>{sum[side] > 0 && <Donut data={data} k={side} />}<RankBars data={data} k={side} icon={iconOf} /></section>
          : <div className="cols"><section className="card"><h2>Chi</h2><RankBars data={data} k="chi" /></section><section className="card"><h2>Thu</h2><RankBars data={data} k="thu" /></section></div>}
        {!!data.length && by !== 'cat' && <section className="card"><Table heads={[by === 'quarter' ? 'Quý' : head, 'Thu', 'Chi', 'Chênh lệch']} rows={[...data.map((d) => [d.name, d.thu, d.chi, d.thu - d.chi]), ['Cộng', data.reduce((n, d) => n + d.thu, 0), data.reduce((n, d) => n + d.chi, 0), data.reduce((n, d) => n + d.thu - d.chi, 0)]]} foot /></section>}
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
export function Accounts({ v, go, edit, saving }: P & { saving?: boolean }) {
  const [e, setE] = useState<Partial<Account> | null>(null), [adj, setAdj] = useState<Account | null>(null), [menu, setMenu] = useState<Account | null>(null), [choose, setChoose] = useState(false)
  const [showShut, setShowShut] = useState(false)
  const pause = (a: Account) => void attempt(save({ ...a, archived: a.archived ? undefined : true }), a.archived ? 'Đã dùng lại ' + a.name + '.' : 'Đã ngừng sử dụng ' + a.name + '.', () => void attempt(save(a)))
  const n = useMemo(() => { const m = new Map<string, number>(); for (const t of v.txs) for (const a of [t.accountId, t.toAccountId]) if (a) m.set(a, (m.get(a) ?? 0) + 1); return m }, [v])
  const tabs = <nav className="utabs" aria-label="Loại tài khoản"><a href="#taikhoan" aria-current={saving ? undefined : 'page'}>Tài khoản</a><a href="#tietkiem" aria-current={saving ? 'page' : undefined}>Sổ tiết kiệm</a></nav>
  const row = (a: Account) => (
    <div className="acc" key={a.id}><span className="ic big">{KINDS[a.kind][1]}</span>
      <button className="body" onClick={() => go('so/' + a.id)}><b>{a.name}</b><strong className={v.balances.get(a.id)! < 0 ? 'neg' : ''}>{money(v.balances.get(a.id)!)} đ</strong>{a.card && <CardLine v={v} a={a} />}</button>
      {a.card && !a.archived && <button onClick={() => edit(payCard(v, a))}>Trả thẻ</button>}
      <button className="icon plain" onClick={() => setMenu(a)} aria-label={'Tuỳ chọn cho ' + a.name}><Icon n="dots" /></button></div>)
  const f = useMemo(() => finance(v), [v])
  const mine = v.accounts.filter((a) => !a.sav), open = mine.filter((a) => !a.archived), shut = mine.filter((a) => a.archived)
  const act = (name: string, f: () => void) => <button className="line" onClick={() => { setMenu(null); f() }}>{name}</button>
  const dialogs = <>
      {menu && <Dialog title={menu.name} cls="menu" onClose={() => setMenu(null)}><small>{KINDS[menu.kind][0]} · {n.get(menu.id) ?? 0} giao dịch</small>
        {act('Xem giao dịch', () => go('so/' + menu.id))}{!menu.archived && act('Chuyển khoản', () => edit({ type: 'ck', accountId: menu.id }))}{act('Điều chỉnh số dư', () => setAdj(menu))}{act('Sửa', () => setE(menu))}{act(menu.archived ? 'Sử dụng lại' : 'Ngừng sử dụng', () => pause(menu))}</Dialog>}
      {choose && <InUse v={v} onClose={() => setChoose(false)} />}
      {e && <AccForm v={v} a={e} count={n.get(e.id ?? '') ?? 0} onClose={() => setE(null)} />}
      {adj && <Adjust v={v} a={adj} onClose={() => setAdj(null)} />}
  </>
  if (saving) return <>{tabs}<SavingsPage v={v} onMenu={setMenu} />{dialogs}</>
  return (
    <>{tabs}
      <div className="head"><h2>Tổng tiền: <span className={f.all < 0 ? 'neg' : ''}>{money(f.all)} đ</span></h2><button className="primary" onClick={() => setE({ kind: 'cash', initial: 0 })}>Thêm tài khoản</button></div>
      {mine.length > 1 && <button className="block out" onClick={() => setChoose(true)}>Chọn tài khoản đang dùng</button>}
      <section className="card"><h3 className="sec">Đang sử dụng ({money(f.spend)} đ)</h3>{open.map(row)}{!open.length && <Empty><p>Chưa có tài khoản nào.</p></Empty>}</section>
      {!!shut.length && <section className="card"><button className="shut" aria-expanded={showShut} onClick={() => setShowShut(!showShut)}><span className="grow">Ngừng sử dụng ({shut.length}) · {money(shut.reduce((s, a) => s + v.balances.get(a.id)!, 0))} đ</span><Icon n={showShut ? 'up' : 'down'} size={18} /></button>{showShut && shut.map(row)}</section>}
      {dialogs}
    </>
  )
}
/** Tích một lượt những tài khoản còn dùng; bỏ tích là ngừng sử dụng. Tổng ở dưới để so với "Tài khoản chi tiêu" bên MISA. */
function InUse({ v, onClose }: { v: View; onClose: () => void }) {
  const list = v.accounts.filter((a) => !a.sav)
  const [on, setOn] = useState(() => new Set(list.filter((a) => !a.archived).map((a) => a.id))), [q, setQ] = useState('')
  const picked = list.filter((a) => on.has(a.id)), sum = picked.reduce((n, a) => n + v.balances.get(a.id)!, 0)
  const flip = (id: string) => { const n = new Set(on); if (!n.delete(id)) n.add(id); setOn(n) }
  const submit = async () => {
    const changed = list.filter((a) => on.has(a.id) === !!a.archived).map((a) => ({ ...a, archived: on.has(a.id) ? undefined : true }))
    if (!changed.length || await attempt(save(...changed), `Đã cập nhật ${changed.length} tài khoản.`)) onClose()
  }
  return <Dialog title="Tài khoản đang dùng" onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); void submit() }}>
    <input type="search" aria-label="Tìm tài khoản" placeholder="Tìm tài khoản" value={q} onChange={(e) => setQ(e.target.value)} />
    <div className="row"><button type="button" onClick={() => setOn(new Set(list.map((a) => a.id)))}>Chọn hết</button><button type="button" onClick={() => setOn(new Set())}>Bỏ hết</button></div>
    <div className="inuse">{list.filter((a) => norm(a.name).includes(norm(q))).map((a) => <label className="check" key={a.id}><input type="checkbox" checked={on.has(a.id)} onChange={() => flip(a.id)} />
      <span className="grow">{a.name}</span><b className={v.balances.get(a.id)! < 0 ? 'neg' : ''}>{money(v.balances.get(a.id)!)}</b></label>)}</div>
    <p className="sum-line" aria-live="polite">Đang chọn {picked.length} tài khoản: <b className={sum < 0 ? 'neg' : ''}>{money(sum)} đ</b></p>
    <footer><button className="primary">Lưu</button></footer>
  </form></Dialog>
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
    if (!confirm(`Xoá tài khoản “${old.name}” cùng ${txs.length} giao dịch của nó?\nNếu chỉ muốn ẩn đi, hãy chọn “Ngừng sử dụng”.`)) return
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
      {a.id && <label className="check"><input type="checkbox" checked={!!x.archived} onChange={(e) => set({ ...x, archived: e.target.checked })} />Ngừng sử dụng (không tính vào số dư khả dụng, giữ nguyên giao dịch)</label>}
      {err && <p className="err" role="alert">{err}</p>}
      <footer>{a.id && <button type="button" className="danger" onClick={() => void del()}>Xoá{count ? ` cùng ${count} giao dịch` : ''}</button>}<button className="primary">Lưu</button></footer>
    </form></Dialog>)
}
function Adjust({ v, a, onClose }: { v: View; a: Account; onClose: () => void }) {
  const cur = v.balances.get(a.id)!, [n, set] = useState(cur), d = n - cur
  const submit = async () => {
    if (!d || await attempt(save(...adjustment(v, a.id, n)), 'Đã điều chỉnh số dư.')) onClose()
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
      <div className="head"><div className="utabs" role="group" aria-label="Loại hạng mục"><button aria-pressed={type === 'chi'} onClick={() => setType('chi')}>Hạng mục chi</button><button aria-pressed={type === 'thu'} onClick={() => setType('thu')}>Hạng mục thu</button></div>
        <button className="primary" onClick={() => setE({ type })}>Thêm hạng mục</button></div>
      <section className="card">{catTree(v, type).map((c) => <button key={c.id} className={'catrow' + (c.parentId ? ' sub' : '')} onClick={() => setE(c)}><CatIcon name={c.name} parent={v.cat.get(c.parentId ?? '')?.name} />{c.name}{c.excluded && <small>không tính vào báo cáo</small>}</button>)}</section>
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
    const c = v.cat.get(b.categoryId), left = Math.max(0, daysBetween(today(), p.to))
    return <button key={b.id} className="bud" onClick={() => (full ? setE(b) : go('hanmuc'))}><CatIcon name={c?.name ?? ''} parent={v.cat.get(c?.parentId ?? '')?.name} /><span className="grow"><b>{catName(v, b.categoryId)}</b><small>{viDate(p.from).slice(0, 5)} - {viDate(p.to).slice(0, 5)}</small></span><b>{money(b.amount)} đ</b>
      <span className="track"><span className={over ? 'k-over' : near ? 'k-near' : 'k-ok'} style={{ width: `${Math.min(100, (s / (b.amount || 1)) * 100)}%` }} /></span>
      <small className="grow">Còn {left} ngày · đã chi {money(s)} đ</small><small className={over ? 'neg' : 'ink'}>{over ? `Bội chi ${money(s - b.amount)} đ` : `Còn lại ${money(b.amount - s)} đ`}</small></button>
  })}</>
  if (!full) return <section className="card"><div className="head"><h2>Hạn mức chi</h2><button className="link" onClick={() => go('hanmuc')}>Xem tất cả ›</button></div>{list}</section>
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
