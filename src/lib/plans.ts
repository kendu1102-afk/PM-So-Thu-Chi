import { delta, type View } from './calc'
import type { Account, Rule, Tx } from './types'
import { addDays, addMonths, categoryIdFor, daysBetween, hashId, newId, norm, nowTime, shiftMonth, today } from './util'

/** Các ngày đến kỳ của một quy tắc, tính tới hết ngày `to`. */
export function occurrences(r: Pick<Rule, 'freq' | 'every' | 'start' | 'end' | 'activeFrom'>, to: string): string[] {
  const out: string[] = [], every = Math.max(1, Math.floor(r.every) || 1)
  const last = r.end && r.end < to ? r.end : to
  for (let k = 0; k < 20_000; k++) {
    // Luôn tính từ ngày bắt đầu: ngày 31 về 28/2 rồi tháng sau vẫn trở lại 31
    const d = r.freq === 'day' ? addDays(r.start, k * every) : r.freq === 'week' ? addDays(r.start, k * every * 7)
      : addMonths(r.start, k * every * (r.freq === 'year' ? 12 : 1))
    if (d > last) break
    if (d >= r.activeFrom) out.push(d)
  }
  return out
}
export function nextDate(r: Rule, after: string): string | undefined {
  return occurrences({ ...r, activeFrom: addDays(after, 1) > r.activeFrom ? addDays(after, 1) : r.activeFrom }, addMonths(after, 12 * Math.max(1, r.every) + 12))[0]
}
export const ruleTxId = (ruleId: string, date: string) => hashId('r', ruleId + '|' + date)
export const ruleOk = (v: View, r: Rule) => v.acc.has(r.accountId) && (r.type !== 'ck' || v.acc.has(r.toAccountId ?? ''))

export function ruleTx(r: Rule, date: string): Tx {
  const tx: Tx = {
    t: 'tx', id: ruleTxId(r.id, date), type: r.type, date, time: r.time, amount: r.amount, accountId: r.accountId,
    toAccountId: r.toAccountId, categoryId: r.categoryId, payee: r.payee, event: r.event, note: r.note,
    // Mốc cố định theo ngày đến kỳ: người dùng đã sửa hoặc xoá ở máy khác thì bản đó luôn thắng bản tự ghi
    updatedAt: Date.parse(date + 'T00:00:00Z'),
  }
  return tx
}

/** Các kỳ đã đến hạn mà chưa ghi cũng chưa bị bỏ qua. */
export function dueRules(v: View, today: string, known: (id: string) => boolean) {
  return v.rules.filter((r) => !r.paused && ruleOk(v, r))
    .flatMap((r) => occurrences(r, today).filter((d) => !known(ruleTxId(r.id, d))).map((date) => ({ rule: r, date })))
}

export const dueId = (kind: 'lent' | 'borrowed', name: string) => hashId('d', kind + '|' + norm(name))

/** Lãi cuối kỳ theo số ngày thực tế trên 365 ngày, làm tròn đến đồng. */
export const interest = (principal: number, rate: number, from: string, to: string) =>
  Math.round((principal * rate * Math.max(0, daysBetween(from, to))) / 36500)
export function savingInfo(v: View, a: Account) {
  const s = a.sav!, principal = v.balances.get(a.id) ?? 0, end = addMonths(s.start, s.months)
  return { principal, end, interest: interest(principal, s.rate, s.start, end) }
}

/** Ngày `day` của tháng, tháng ngắn thì lấy ngày cuối tháng. */
const dayIn = (ym: string, day: number) => addMonths('2000-01-' + String(day).padStart(2, '0'), (+ym.slice(0, 4) - 2000) * 12 + +ym.slice(5) - 1)
/** Kỳ sao kê gần nhất của thẻ: số phải trả = dư nợ cuối ngày sao kê trừ các khoản đã trả sau đó. */
export function cardInfo(v: View, a: Account, today: string) {
  const c = a.card!, ym = today.slice(0, 7)
  let statement = dayIn(ym, c.statement)
  if (statement > today) statement = dayIn(shiftMonth(ym, -1), c.statement)
  const sm = statement.slice(0, 7)
  const due = c.due > c.statement ? dayIn(sm, c.due) : dayIn(shiftMonth(sm, 1), c.due)
  let after = 0, paid = 0
  for (const t of v.txs) {
    if (t.date <= statement) continue
    const d = delta(t, a.id)
    after += d
    if (d > 0) paid += d
  }
  const balance = v.balances.get(a.id) ?? 0
  return { statement, due, owed: Math.max(0, -balance), toPay: Math.max(0, -(balance - after) - paid), left: c.limit + balance }
}

/** Giao dịch đưa số dư trong sổ về đúng số thực tế; rỗng nếu đã khớp. */
export function adjustment(v: View, accountId: string, actual: number) {
  const d = actual - (v.balances.get(accountId) ?? 0)
  if (!d) return []
  const type: 'thu' | 'chi' = d > 0 ? 'thu' : 'chi', id = categoryIdFor(type, 'Điều chỉnh số dư')
  return [...(v.cat.has(id) ? [] : [{ t: 'cat' as const, id, name: 'Điều chỉnh số dư', type, excluded: true }]),
    { t: 'tx' as const, id: newId('t'), type, date: today(), time: nowTime(), amount: Math.abs(d), accountId, categoryId: id, note: 'Điều chỉnh số dư theo thực tế' }]
}
