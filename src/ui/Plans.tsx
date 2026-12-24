import { useEffect, useMemo, useState } from 'react'
import { catName, debts, type Debt, type View } from '../lib/calc'
import { useCloud } from '../lib/cloud'
import { defaults } from '../lib/defaults'
import { cardInfo, dueId, dueRules, interest, nextDate, occurrences, ruleOk, ruleTx, savingInfo } from '../lib/plans'
import { apply, known, remove, save } from '../lib/store'
import type { Account, Due, Rule, Tx } from '../lib/types'
import { addDays, addMonths, daysBetween, money, newId, norm, nowTime, today, viDate } from '../lib/util'
import { attempt, CatSelect, Dialog, Empty, KINDS, MoneyInput } from './common'
import { Icon } from './Icons'
import { TxRow, type P } from './Pages'

/** Số ngày báo trước. */
const SOON = 7
const when = (d: string) => { const n = daysBetween(today(), d); return n < 0 ? `quá hạn ${-n} ngày` : n === 0 ? 'hôm nay' : n === 1 ? 'ngày mai' : `còn ${n} ngày` }

/** Hạng mục hệ thống theo tên; nếu người dùng đã xoá thì tạo lại. */
async function ensureCat(v: View, type: 'thu' | 'chi', name: string): Promise<string | undefined> {
  const c = v.categories.find((x) => x.type === type && norm(x.name) === norm(name))
  if (c) return c.id
  const d = defaults().find((x) => x.t === 'cat' && x.type === type && x.name === name)!
  return (await attempt(save(d))) ? d.id : undefined
}

/** Mở Google Lịch với sự kiện điền sẵn: điện thoại sẽ reo kể cả khi không mở app. */
const Calendar = ({ title, date }: { title: string; date: string }) => (
  <a className="btn" target="_blank" rel="noreferrer" href={'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' +
    encodeURIComponent(title) + `&dates=${date.replace(/-/g, '')}/${addDays(date, 1).replace(/-/g, '')}`}>Nhắc bằng Google Lịch</a>)

/* ---------- Thu chi định kỳ ---------- */

/**
 * Tự ghi các kỳ đến hạn. Khi có đăng nhập thì chờ đồng bộ xong mới ghi, vì quy tắc có thể
 * đã bị sửa hoặc xoá ở máy khác.
 */
export function useAutoRules(v: View) {
  const c = useCloud(), [day, setDay] = useState(today())
  useEffect(() => {
    const f = () => setDay(today())
    document.addEventListener('visibilitychange', f)
    const t = setInterval(f, 60_000)
    return () => { document.removeEventListener('visibilitychange', f); clearInterval(t) }
  }, [])
  const ready = !c.configured || (c.authReady && !c.user) || (!c.conflict && c.status === 'synced')
  useEffect(() => {
    if (!ready) return
    const list = dueRules(v, day, known).filter((x) => x.rule.auto).map((x) => ruleTx(x.rule, x.date))
    if (list.length) void attempt(apply(list), `Đã tự ghi ${list.length} giao dịch định kỳ.`)
  }, [v, day, ready])
}
const recordRule = (r: Rule, date: string) => attempt(save(ruleTx(r, date)), 'Đã ghi giao dịch.')
/** Bỏ qua = để lại dấu đã xoá với đúng mã của kỳ đó, nên không máy nào nhắc lại. */
const skipRule = (r: Rule, date: string) => attempt(save({ ...ruleTx(r, date), deleted: true }), 'Đã bỏ qua kỳ này.')

const FREQ = { day: 'ngày', week: 'tuần', month: 'tháng', year: 'năm' } as const
const freqName = (r: Rule) => (r.every > 1 ? `${r.every} ${FREQ[r.freq]} một lần` : `Hằng ${FREQ[r.freq]}`)
const ruleName = (v: View, r: Rule) => r.note || (r.type === 'ck' ? 'Chuyển khoản' : catName(v, r.categoryId))

export function RulesPage({ v }: P) {
  const [e, setE] = useState<Partial<Rule> | null>(null)
  const rules = [...v.rules].sort((a, b) => Number(!!a.paused) - Number(!!b.paused) || (nextDate(a, today()) ?? '9').localeCompare(nextDate(b, today()) ?? '9'))
  return (
    <>
      <div className="head"><p className="muted">Tiền nhà, lương, trả góp… lặp lại đều đặn. Đến ngày, app tự ghi khi bạn mở app.</p><button className="primary" onClick={() => setE({})}>Thêm khoản định kỳ</button></div>
      <Pending v={v} />
      <section className="card">{!rules.length && <Empty><p>Chưa có khoản định kỳ nào.</p></Empty>}
        {rules.map((r) => { const ok = ruleOk(v, r), next = nextDate(r, today()); return (
          <button className="tx" key={r.id} onClick={() => setE(r)}><span className="ic">🔁</span>
            <span className="body"><b>{ruleName(v, r)}</b><small>{[freqName(r), v.acc.get(r.accountId)?.name, r.auto ? 'tự ghi' : 'chỉ nhắc'].filter(Boolean).join(' · ')}</small>
              <small className={ok ? '' : 'neg'}>{!ok ? '⚠ Tài khoản đã bị xoá, chọn lại tài khoản' : r.paused ? 'Đang tạm dừng' : next ? 'Kỳ tới ' + viDate(next) : 'Đã kết thúc'}</small></span>
            <span className={'amt ' + (r.type === 'ck' ? '' : r.type)}>{r.type === 'ck' ? '' : r.type === 'thu' ? '+' : '−'}{money(r.amount)}</span></button>) })}
      </section>
      {e && <RuleForm v={v} r={e} onClose={() => setE(null)} />}
    </>
  )
}

function RuleForm({ v, r, onClose }: { v: View; r: Partial<Rule>; onClose: () => void }) {
  const accounts = v.accounts.filter((a) => !a.archived || a.id === r.accountId)
  const [x, set] = useState<Partial<Rule>>({ type: 'chi', amount: 0, accountId: accounts[0]?.id, time: '08:00', freq: 'month', every: 1, start: today(), auto: true, ...r })
  const [err, setErr] = useState('')
  const up = (p: Partial<Rule>) => { set({ ...x, ...p }); setErr('') }
  const old = r.id ? (r as Rule) : undefined
  const moved = !old || old.freq !== x.freq || old.every !== x.every || old.start !== x.start
  const resumed = !!old?.paused && !x.paused
  // Đổi lịch hoặc chạy lại thì chỉ tính từ hôm nay, không ghi bù quá khứ
  const activeFrom = !old ? x.start! : moved || resumed ? today() : old.activeFrom
  const back = !old && x.start && x.every ? occurrences({ freq: x.freq!, every: x.every, start: x.start, end: x.end, activeFrom }, today()).length : 0
  const submit = async () => {
    if (!x.amount) return setErr('Chưa nhập số tiền.')
    if (!x.start) return setErr('Chưa chọn ngày bắt đầu.')
    if (!x.every || x.every < 1) return setErr('Số lần lặp phải từ 1 trở lên.')
    if (x.end && x.end < x.start) return setErr('Ngày kết thúc phải sau ngày bắt đầu.')
    if (!x.accountId || !v.acc.has(x.accountId)) return setErr('Chọn tài khoản.')
    if (x.type === 'ck' && (!v.acc.has(x.toAccountId ?? '') || x.toAccountId === x.accountId)) return setErr('Chọn tài khoản nhận khác tài khoản chuyển.')
    const rec: Rule = {
      t: 'rule', id: old?.id ?? newId('q'), updatedAt: 0, type: x.type!, amount: x.amount, accountId: x.accountId, time: x.time || '08:00', freq: x.freq!, every: x.every, start: x.start,
      end: x.end || undefined, activeFrom, auto: !!x.auto, paused: x.paused || undefined, toAccountId: x.type === 'ck' ? x.toAccountId : undefined,
      categoryId: x.type === 'ck' ? undefined : x.categoryId || undefined, payee: x.payee?.trim() || undefined, event: x.event?.trim() || undefined, note: x.note?.trim() || undefined,
    }
    if (await attempt(save(rec), 'Đã lưu khoản định kỳ.')) onClose()
  }
  const acc = (k: 'accountId' | 'toAccountId', n: string) => <label>{n}<select value={v.acc.has(x[k] ?? '') ? x[k] : ''} onChange={(e) => up({ [k]: e.target.value })}><option value="">Chọn tài khoản</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
  return (
    <Dialog title={old ? 'Sửa khoản định kỳ' : 'Thêm khoản định kỳ'} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <div className="seg" role="group" aria-label="Loại">{([['chi', 'Chi tiền'], ['thu', 'Thu tiền'], ['ck', 'Chuyển khoản']] as const).map(([k, n]) => <button type="button" key={k} aria-pressed={x.type === k} onClick={() => up({ type: k, categoryId: x.type === k ? x.categoryId : undefined })}>{n}</button>)}</div>
      <label>Số tiền mỗi kỳ<MoneyInput value={x.amount ?? 0} onChange={(amount) => up({ amount })} /></label>
      <label>Diễn giải<input value={x.note ?? ''} maxLength={500} placeholder="Ví dụ: Tiền thuê nhà" onChange={(e) => up({ note: e.target.value })} /></label>
      {x.type !== 'ck' && <label>Hạng mục<CatSelect v={v} type={x.type!} value={x.categoryId} onChange={(categoryId) => up({ categoryId })} /></label>}
      <div className="two">{acc('accountId', x.type === 'ck' ? 'Từ tài khoản' : 'Tài khoản')}{x.type === 'ck' && acc('toAccountId', 'Đến tài khoản')}</div>
      <div className="two"><label>Lặp lại mỗi<input type="number" min={1} max={365} value={x.every || ''} onChange={(e) => up({ every: Math.floor(+e.target.value) })} /></label>
        <label>Đơn vị<select value={x.freq} onChange={(e) => up({ freq: e.target.value as Rule['freq'] })}>{Object.entries(FREQ).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label></div>
      <div className="two"><label>Bắt đầu từ<input type="date" value={x.start ?? ''} onChange={(e) => up({ start: e.target.value })} /></label>
        <label>Kết thúc (không bắt buộc)<input type="date" value={x.end ?? ''} onChange={(e) => up({ end: e.target.value })} /></label></div>
      {x.type !== 'ck' && <div className="two"><label>{x.type === 'thu' ? 'Thu từ ai' : 'Chi cho ai'}<input value={x.payee ?? ''} maxLength={200} onChange={(e) => up({ payee: e.target.value })} /></label><label>Công trình/Sự kiện<input value={x.event ?? ''} maxLength={200} onChange={(e) => up({ event: e.target.value })} /></label></div>}
      <label className="check"><input type="checkbox" checked={!!x.auto} onChange={(e) => up({ auto: e.target.checked })} /><span>Tự ghi khi đến ngày<small>Bỏ chọn nếu số tiền hay thay đổi: app chỉ nhắc, bạn bấm mới ghi.</small></span></label>
      {old && <label className="check"><input type="checkbox" checked={!!x.paused} onChange={(e) => up({ paused: e.target.checked })} />Tạm dừng</label>}
      {back > 0 && <p className="note">{x.auto ? `Lưu xong, app ghi ngay ${back} kỳ đã đến ngày` : `Có ${back} kỳ đã đến ngày cần xác nhận`} (từ {viDate(x.start!)} đến hôm nay).</p>}
      {old && moved && <p className="note">Lịch mới tính từ hôm nay. Các giao dịch đã ghi trước đó giữ nguyên.</p>}
      {err && <p className="err" role="alert">{err}</p>}
      <footer>{old && <button type="button" className="danger" onClick={() => { void attempt(remove(old), 'Đã xoá khoản định kỳ, giao dịch cũ vẫn giữ.', () => void attempt(save(old))); onClose() }}>Xoá</button>}<button className="primary">Lưu</button></footer>
    </form></Dialog>)
}

function Pending({ v }: { v: View }) {
  const list = useMemo(() => dueRules(v, today(), known).filter((x) => !x.rule.auto), [v])
  if (!list.length) return null
  return <section className="card"><h2>Khoản định kỳ chờ ghi</h2>{list.slice(0, 20).map(({ rule: r, date }) => (
    <div className="plan" key={r.id + date}><span className="body"><b>{ruleName(v, r)}</b><small>{viDate(date)} · {money(r.amount)} đ</small></span>
      <button className="primary" onClick={() => void recordRule(r, date)}>Ghi</button><button onClick={() => void skipRule(r, date)}>Bỏ qua</button></div>))}
    {list.length > 20 && <p className="muted">Còn {list.length - 20} kỳ nữa.</p>}</section>
}

/* ---------- Vay nợ ---------- */

type Kind = Due['kind']
const SIDES: [Kind, string, string, 'thu' | 'chi', string][] = [
  ['lent', 'Họ còn nợ mình', 'Thu nợ', 'thu', 'Thu nợ của '], ['borrowed', 'Mình còn nợ họ', 'Trả nợ', 'chi', 'Trả nợ cho '],
]
export function DebtPage({ v, edit }: P) {
  const all = useMemo(() => debts(v), [v])
  const [open, setOpen] = useState(''), [due, setDue] = useState<{ d: Debt; kind: Kind } | null>(null)
  const start = async (type: 'thu' | 'chi', name: string, d?: Debt, amount?: number) => {
    const categoryId = await ensureCat(v, type, name)
    if (categoryId) edit({ type, categoryId, payee: d?.payee, amount })
  }
  return (
    <>
      <div className="head"><p className="muted">Nhớ ghi tên người khi cho vay hoặc đi vay, app tự cộng trừ theo tên.</p><div className="row"><button onClick={() => void start('chi', 'Cho vay')}>Cho vay</button><button onClick={() => void start('thu', 'Đi vay')}>Đi vay</button></div></div>
      {SIDES.map(([kind, title, act, type]) => {
        const list = all.filter((d) => d[kind] !== 0).map((d) => ({ d, at: v.dues.get(dueId(kind, d.name))?.date })).sort((a, b) => (a.at ?? '9').localeCompare(b.at ?? '9'))
        return <section className="card" key={kind}><div className="head"><h2>{title}</h2><strong>{money(list.reduce((n, x) => n + x.d[kind], 0))} đ</strong></div>
          {!list.length && <p className="muted">Không có khoản nào.</p>}
          {list.map(({ d, at }) => { const k = kind + d.key; return <div key={k}>
            <div className="plan"><button className="body" aria-expanded={open === k} onClick={() => setOpen(open === k ? '' : k)}><b>{d.name}</b>
              <small className={at && at <= today() && d[kind] > 0 ? 'neg' : ''}>{d[kind] < 0 ? 'Đã trả dư, kiểm tra lại' : at ? `Hạn ${viDate(at)} (${when(at)})` : 'Chưa đặt hạn'}</small></button>
              <strong className={d[kind] < 0 ? 'neg' : ''}>{money(d[kind])}</strong>
              <button onClick={() => setDue({ d, kind })}>{at ? 'Đổi hạn' : 'Đặt hạn'}</button>{d[kind] > 0 && <button className="primary" onClick={() => void start(type, act, d, d[kind])}>{act}</button>}</div>
            {open === k && d.txs.filter((t) => (kind === 'lent') === /cho vay|thu no/.test(norm(catName(v, t.categoryId)))).map((t) => <TxRow key={t.id} v={v} t={t} onClick={() => edit(t)} />)}</div> })}
        </section>
      })}
      {due && <DueForm v={v} {...due} onClose={() => setDue(null)} />}
    </>
  )
}
function DueForm({ v, d, kind, onClose }: { v: View; d: Debt; kind: Kind; onClose: () => void }) {
  const old = v.dues.get(dueId(kind, d.name)), [date, set] = useState(old?.date ?? addMonths(today(), 1))
  const title = SIDES.find((s) => s[0] === kind)![4] + d.name
  return <Dialog title={'Hạn: ' + title} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); if (date) void attempt(save({ t: 'due', id: dueId(kind, d.name), kind, payee: d.name, date }), 'Đã đặt hạn.').then((ok) => ok && onClose()) }}>
    <p>Còn nợ: <b>{money(d[kind])} đ</b></p><label>Ngày đến hạn<input type="date" required value={date} onChange={(e) => set(e.target.value)} /></label>
    <p className="muted">App nhắc ở trang Tổng quan trước {SOON} ngày. Muốn điện thoại reo cả khi không mở app thì thêm vào Google Lịch.</p>
    <footer>{old && <button type="button" className="danger" onClick={() => { void attempt(remove(old), 'Đã bỏ hạn.'); onClose() }}>Bỏ hạn</button>}{date && <Calendar title={`${title} (${money(d[kind])} đ)`} date={date} />}<button className="primary">Lưu</button></footer></form></Dialog>
}

/* ---------- Sổ tiết kiệm ---------- */

export function SavingsPage({ v, onMenu }: { v: View; onMenu: (a: Account) => void }) {
  const dots = (a: Account) => <button className="icon plain" onClick={() => onMenu(a)} aria-label={'Tuỳ chọn cho ' + a.name}><Icon n="dots" /></button>
  const [form, setForm] = useState(false), [end, setEnd] = useState<Account | null>(null)
  const all = v.accounts.filter((a) => a.kind === 'saving' && a.sav)
  const open = all.filter((a) => !a.archived).map((a) => ({ a, i: savingInfo(v, a) })).sort((x, y) => x.i.end.localeCompare(y.i.end))
  const shut = all.filter((a) => a.archived)
  return (
    <>
      <div className="head"><p className="muted">Mỗi sổ là một tài khoản riêng nên tiền gửi vẫn nằm trong tổng số dư.</p><button className="primary" onClick={() => setForm(true)}>Thêm sổ tiết kiệm</button></div>
      <div className="tiles"><div className="tile"><span>Tổng tiền gửi</span><strong>{money(open.reduce((n, x) => n + x.i.principal, 0))} đ</strong></div><div className="tile"><span>Lãi dự kiến các kỳ này</span><strong>{money(open.reduce((n, x) => n + x.i.interest, 0))} đ</strong></div><div className="tile"><span>Số sổ đang gửi</span><strong>{open.length}</strong></div></div>
      <section className="card">{!open.length && <Empty><p>Chưa có sổ tiết kiệm nào.</p></Empty>}
        {open.map(({ a, i }) => <div className="plan" key={a.id}><span className="body"><b>{a.name}</b>
          <small>{String(a.sav!.rate).replace('.', ',')}%/năm · {a.sav!.months} tháng · gửi {viDate(a.sav!.start)}</small>
          <small className={i.end <= today() ? 'neg' : ''}>Đáo hạn {viDate(i.end)} ({when(i.end)}) · lãi dự kiến {money(i.interest)} đ</small></span>
          <strong>{money(i.principal)}</strong><Calendar title={`Đáo hạn sổ tiết kiệm ${a.name}`} date={i.end} /><button className={i.end <= today() ? 'primary' : ''} onClick={() => setEnd(a)}>Tất toán / Gửi tiếp</button>{dots(a)}</div>)}</section>
      {!!shut.length && <section className="card"><h2>Đã tất toán</h2>{shut.map((a) => <div className="plan" key={a.id}><span className="body"><b>{a.name}</b><small>Gửi {viDate(a.sav!.start)}</small></span><strong>{money(v.balances.get(a.id)!)}</strong>{dots(a)}</div>)}</section>}
      {form && <SavingForm v={v} onClose={() => setForm(false)} />}{end && <SavingEnd v={v} a={end} onClose={() => setEnd(null)} />}
    </>
  )
}
const spend = (v: View) => v.accounts.filter((a) => !a.archived && a.kind !== 'saving')
const Rate = ({ value, onChange }: { value: string; onChange: (s: string) => void }) => <label>Lãi suất (%/năm)<input inputMode="decimal" placeholder="Ví dụ: 5,2" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ''))} /></label>
const Months = ({ value, onChange }: { value: number; onChange: (n: number) => void }) => <label>Kỳ hạn (tháng)<input type="number" min={1} max={120} value={value || ''} onChange={(e) => onChange(Math.floor(+e.target.value))} /></label>
const num = (s: string) => Number(s.replace(',', '.'))
const badTerm = (rate: string, months: number) => !rate || !(num(rate) >= 0 && num(rate) <= 100) ? 'Lãi suất phải từ 0 đến 100.' : !(months >= 1 && months <= 120) ? 'Kỳ hạn phải từ 1 đến 120 tháng.' : ''

function SavingForm({ v, onClose }: { v: View; onClose: () => void }) {
  const [name, setName] = useState(''), [amount, setAmount] = useState(0), [rate, setRate] = useState(''), [months, setMonths] = useState(12), [start, setStart] = useState(today()), [from, setFrom] = useState(''), [err, setErr] = useState('')
  const ok = !badTerm(rate, months) && amount > 0 && start
  const submit = async () => {
    const e = !name.trim() ? 'Chưa nhập tên sổ.' : v.accounts.some((a) => norm(a.name) === norm(name)) ? 'Đã có tài khoản tên này.' : !amount ? 'Chưa nhập số tiền gửi.' : !start ? 'Chưa chọn ngày gửi.' : badTerm(rate, months)
    if (e) return setErr(e)
    const id = newId('a')
    const acc = { t: 'acc' as const, id, name: name.trim(), kind: 'saving' as const, initial: from ? 0 : amount, sav: { rate: num(rate), months, start } }
    const tx = { t: 'tx' as const, id: newId('t'), type: 'ck' as const, date: start, time: '08:00', amount, accountId: from, toAccountId: id, note: 'Gửi tiết kiệm' }
    if (await attempt(from ? save(acc, tx) : save(acc), 'Đã thêm sổ tiết kiệm.')) onClose()
  }
  return <Dialog title="Thêm sổ tiết kiệm" onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); void submit() }}>
    <label>Tên sổ<input autoFocus value={name} maxLength={100} placeholder="Ví dụ: Tiết kiệm 12 tháng" onChange={(e) => setName(e.target.value)} /></label>
    <label>Số tiền gửi<MoneyInput value={amount} onChange={setAmount} /></label>
    <div className="two"><Rate value={rate} onChange={setRate} /><Months value={months} onChange={setMonths} /></div>
    <label>Ngày gửi<input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
    <label>Tiền lấy từ<select value={from} onChange={(e) => setFrom(e.target.value)}><option value="">Đã gửi từ trước, không trừ tài khoản nào</option>{spend(v).map((a) => <option key={a.id} value={a.id}>{a.name} ({money(v.balances.get(a.id)!)} đ)</option>)}</select></label>
    {ok && <p className="note">Đáo hạn {viDate(addMonths(start, months))}, lãi dự kiến {money(interest(amount, num(rate), start, addMonths(start, months)))} đ (trả cuối kỳ, tính theo số ngày thực tế trên 365).</p>}
    {err && <p className="err" role="alert">{err}</p>}<footer><button className="primary">Lưu</button></footer></form></Dialog>
}

function SavingEnd({ v, a, onClose }: { v: View; a: Account; onClose: () => void }) {
  const i = savingInfo(v, a), early = i.end > today()
  const [mode, setMode] = useState<'close' | 'renew'>('close'), [lai, setLai] = useState(early ? 0 : i.interest), [to, setTo] = useState(spend(v)[0]?.id ?? '')
  const [rate, setRate] = useState(String(a.sav!.rate).replace('.', ',')), [months, setMonths] = useState(a.sav!.months), [err, setErr] = useState('')
  const renew = mode === 'renew', date = renew ? i.end : today()
  const submit = async () => {
    if (!to && !renew) return setErr('Chọn tài khoản nhận tiền.')
    const e = renew ? badTerm(rate, months) : ''
    if (e) return setErr(e)
    const categoryId = lai ? await ensureCat(v, 'thu', 'Tiền lãi') : undefined
    if (lai && !categoryId) return
    const recs: (Omit<Tx, 'updatedAt'>)[] = []
    // to = '' khi gửi tiếp nghĩa là nhập lãi vào gốc
    if (lai) recs.push({ t: 'tx', id: newId('t'), type: 'thu', date, time: nowTime(), amount: lai, accountId: to || a.id, categoryId, note: 'Lãi tiết kiệm ' + a.name })
    if (!renew && i.principal > 0) recs.push({ t: 'tx', id: newId('t'), type: 'ck', date, time: nowTime(), amount: i.principal, accountId: a.id, toAccountId: to, note: 'Tất toán ' + a.name })
    const acc: Account = renew ? { ...a, sav: { rate: num(rate), months, start: i.end } } : { ...a, archived: true }
    if (await attempt(save(...recs, { ...acc, updatedAt: undefined }), renew ? 'Đã gửi tiếp kỳ mới.' : 'Đã tất toán sổ.')) onClose()
  }
  return <Dialog title={a.name} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); void submit() }}>
    <div className="seg" role="group" aria-label="Cách xử lý"><button type="button" aria-pressed={!renew} onClick={() => { setMode('close'); setTo(spend(v)[0]?.id ?? '') }}>Tất toán</button><button type="button" aria-pressed={renew} disabled={early} onClick={() => { setMode('renew'); setTo('') }}>Gửi tiếp kỳ mới</button></div>
    <p>Tiền gốc: <b>{money(i.principal)} đ</b>, đáo hạn {viDate(i.end)}</p>
    {early && <p className="note">Chưa đến ngày đáo hạn. Rút trước hạn thường chỉ được lãi không kỳ hạn, hãy nhập đúng số ngân hàng trả.</p>}
    <label>Tiền lãi thực nhận<MoneyInput value={lai} onChange={setLai} /></label>
    <label>{renew ? 'Tiền lãi' : 'Tiền về tài khoản'}<select value={to} onChange={(e) => setTo(e.target.value)}>{renew && <option value="">Nhập vào gốc</option>}{spend(v).map((x) => <option key={x.id} value={x.id}>{renew ? 'Chuyển về ' : ''}{x.name}</option>)}</select></label>
    {renew && <><div className="two"><Rate value={rate} onChange={setRate} /><Months value={months} onChange={setMonths} /></div><p className="muted">Kỳ mới bắt đầu từ {viDate(i.end)}.</p></>}
    {err && <p className="err" role="alert">{err}</p>}<footer><button className="primary">{renew ? 'Gửi tiếp' : 'Tất toán'}</button></footer></form></Dialog>
}

/** Tình trạng thẻ tín dụng, hiện dưới tên tài khoản. */
export function CardLine({ v, a }: { v: View; a: Account }) {
  const i = cardInfo(v, a, today())
  return <small className={i.toPay > 0 && i.due <= today() ? 'neg' : ''}>{i.toPay > 0 ? `Sao kê ${viDate(i.statement)}: cần trả ${money(i.toPay)} đ trước ${viDate(i.due)} (${when(i.due)})` : `Đã trả đủ kỳ sao kê ${viDate(i.statement)}`}{a.card!.limit > 0 ? ` · còn dùng được ${money(i.left)} đ` : ''}</small>
}

/* ---------- Mẫu ghi chép ---------- */

export function TemplatesPage({ v, edit }: P) {
  return <><p className="muted">Mẫu hiện ở đầu phiếu ghi giao dịch, bấm một cái là điền xong. Tạo mẫu bằng cách đánh dấu “Lưu làm mẫu” khi ghi giao dịch.</p>
    <section className="card">{!v.templates.length && <Empty><p>Chưa có mẫu nào.</p><button className="primary" onClick={() => edit({})}>Ghi giao dịch</button></Empty>}
      {v.templates.map((m) => <div className="plan" key={m.id}><span className="body"><b>{m.name}</b><small>{[money(m.amount) + ' đ', m.type === 'ck' ? 'Chuyển khoản' : catName(v, m.categoryId), v.acc.get(m.accountId)?.name].filter(Boolean).join(' · ')}</small></span>
        <button className="primary" onClick={() => edit({ type: m.type, amount: m.amount, accountId: v.acc.has(m.accountId) ? m.accountId : undefined, toAccountId: m.toAccountId, categoryId: m.categoryId, payee: m.payee, event: m.event, note: m.note })}>Dùng</button>
        <button className="danger" onClick={() => void attempt(remove(m), 'Đã xoá mẫu.', () => void attempt(save(m)))}>Xoá</button></div>)}</section></>
}

/* ---------- Nhắc ở trang Tổng quan ---------- */

/** Các khoản đến hạn trong vài ngày tới: nợ, sổ tiết kiệm, thẻ tín dụng. */
export function useSoon(v: View) {
  const limit = addDays(today(), SOON)
  return useMemo(() => [
    ...debts(v).flatMap((d) => SIDES.filter(([k]) => d[k] > 0).map(([k, , , , pre]) => ({ at: v.dues.get(dueId(k, d.name))?.date ?? '9', text: pre + d.name, n: d[k], page: 'vayno', icon: '🤝' }))),
    ...v.accounts.filter((a) => a.sav && !a.archived).map((a) => { const i = savingInfo(v, a); return { at: i.end, text: 'Đáo hạn ' + a.name, n: i.principal, page: 'tietkiem', icon: KINDS.saving[1] } }),
    ...v.accounts.filter((a) => a.card && !a.archived).map((a) => { const i = cardInfo(v, a, today()); return { at: i.toPay > 0 ? i.due : '9', text: 'Trả thẻ ' + a.name, n: i.toPay, page: 'taikhoan', icon: KINDS.credit[1] } }),
  ].filter((x) => x.at <= limit).sort((a, b) => a.at.localeCompare(b.at)), [v, limit])
}
export function Alerts({ v, go }: P) {
  const list = useSoon(v)
  return <>
    {!!list.length && <section className="card"><h2>Sắp đến hạn</h2>{list.map((x) => <button className="tx" key={x.page + x.text} onClick={() => go(x.page)}><span className="ic">{x.icon}</span>
      <span className="body"><b>{x.text}</b><small className={x.at <= today() ? 'neg' : ''}>{viDate(x.at)} · {when(x.at)}</small></span><span className="amt">{money(x.n)}</span></button>)}</section>}
    <Pending v={v} />
  </>
}
