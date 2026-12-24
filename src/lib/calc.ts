import type { Account, Budget, Category, Due, Rec, Rule, Template, Tx } from './types'
import { norm } from './util'

export interface View {
  accounts: Account[]
  categories: Category[]
  txs: Tx[] // mới nhất trước
  budgets: Budget[]
  rules: Rule[]
  templates: Template[]
  dues: Map<string, Due>
  acc: Map<string, Account>
  cat: Map<string, Category>
  balances: Map<string, number>
}
export const stamp = (t: { date: string; time: string }) => t.date + ' ' + t.time

/** Ảnh hưởng của một giao dịch lên số dư một tài khoản. */
export function delta(tx: Tx, accountId: string): number {
  if (tx.type === 'ck') return (tx.toAccountId === accountId ? tx.amount : 0) - (tx.accountId === accountId ? tx.amount : 0)
  if (tx.accountId !== accountId) return 0
  return tx.type === 'thu' ? tx.amount : -tx.amount
}

export function buildView(recs: Iterable<Rec>): View {
  const v: View = { accounts: [], categories: [], txs: [], budgets: [], rules: [], templates: [], dues: new Map(), acc: new Map(), cat: new Map(), balances: new Map() }
  for (const r of recs) {
    if (r.deleted) continue
    if (r.t === 'acc') { v.accounts.push(r); v.acc.set(r.id, r) }
    else if (r.t === 'cat') { v.categories.push(r); v.cat.set(r.id, r) }
    else if (r.t === 'tx') v.txs.push(r)
    else if (r.t === 'bud') v.budgets.push(r)
    else if (r.t === 'rule') v.rules.push(r)
    else if (r.t === 'tpl') v.templates.push(r)
    else if (r.t === 'due') v.dues.set(r.id, r)
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'vi')
  v.accounts.sort(byName)
  v.categories.sort(byName)
  v.templates.sort(byName)
  v.txs.sort((a, b) => { const x = stamp(a), y = stamp(b); return x < y ? 1 : x > y ? -1 : a.id < b.id ? 1 : -1 })
  for (const a of v.accounts) v.balances.set(a.id, a.initial)
  const add = (id: string | undefined, n: number) => { if (id && v.balances.has(id)) v.balances.set(id, v.balances.get(id)! + n) }
  for (const t of v.txs) {
    if (t.type === 'ck') { add(t.accountId, -t.amount); add(t.toAccountId, t.amount) }
    else add(t.accountId, t.type === 'thu' ? t.amount : -t.amount)
  }
  return v
}

/** Giao dịch có được cộng vào tổng thu/chi của báo cáo không. */
export function counted(v: View, t: Tx): t is Tx & { type: 'thu' | 'chi' } {
  if (t.type === 'ck' || t.excluded) return false
  const c = t.categoryId ? v.cat.get(t.categoryId) : undefined
  return !(c?.excluded || (c?.parentId && v.cat.get(c.parentId)?.excluded))
}

export function totals(v: View, txs: Tx[]) {
  let thu = 0, chi = 0
  for (const t of txs) if (counted(v, t)) t.type === 'thu' ? (thu += t.amount) : (chi += t.amount)
  return { thu, chi }
}

/** Chi từ ngày 1 đến `day` của tháng `ym`. */
export const spentUntil = (v: View, ym: string, day: string) => totals(v, v.txs.filter((t) => t.date >= ym + '-01' && t.date <= ym + '-' + day)).chi

/** Hạng mục ghi nhiều nhất từ ngày `since`, để bấm chọn nhanh. */
export function frequentCats(v: View, type: 'thu' | 'chi', since: string, max = 6): Category[] {
  const n = new Map<string, number>()
  for (const t of v.txs) if (t.type === type && t.date >= since && t.categoryId && v.cat.has(t.categoryId)) n.set(t.categoryId, (n.get(t.categoryId) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, max).map(([id]) => v.cat.get(id)!)
}

export function catName(v: View, id?: string): string {
  const c = id ? v.cat.get(id) : undefined
  if (!c) return 'Chưa phân loại'
  const p = c.parentId ? v.cat.get(c.parentId) : undefined
  return p ? `${p.name} › ${c.name}` : c.name
}

export function quarterOf(date: string) {
  const q = Math.ceil(+date.slice(5, 7) / 3), y = date.slice(0, 4)
  return { key: `${y}-Q${q}`, name: `Quý ${q}/${y}` }
}

/**
 * Bảng đối chiếu dòng tiền: đầu kỳ + thu - chi = cuối kỳ, tính trên mọi giao dịch làm đổi số dư,
 * kể cả chuyển khoản và điều chỉnh. Không chọn tài khoản thì chuyển khoản nội bộ tự triệt tiêu nên bỏ ra.
 */
export function statement(v: View, from: string, to: string, accountId?: string) {
  const ids = accountId ? [accountId] : v.accounts.map((a) => a.id)
  const flow = (t: Tx) => ids.reduce((n, id) => n + delta(t, id), 0)
  let opening = ids.reduce((n, id) => n + (v.acc.get(id)?.initial ?? 0), 0)
  let thu = 0, chi = 0, otherThu = 0, otherChi = 0
  const rows: { tx: Tx; thu: number; chi: number }[] = []
  for (const tx of [...v.txs].reverse()) {
    if (tx.date > to) continue
    const d = flow(tx)
    if (tx.date < from) { opening += d; continue }
    if (accountId ? tx.accountId !== accountId && tx.toAccountId !== accountId : tx.type === 'ck' && !d) continue
    const r = { tx, thu: d > 0 ? d : 0, chi: d < 0 ? -d : 0 }
    thu += r.thu; chi += r.chi
    if (!counted(v, tx)) { otherThu += r.thu; otherChi += r.chi }
    rows.push(r)
  }
  return { rows, opening, thu, chi, otherThu, otherChi, closing: opening + thu - chi }
}

export interface Group { key: string; name: string; thu: number; chi: number; n: number; children?: Group[] }
export function groupBy(v: View, txs: Tx[], by: 'cat' | 'acc' | 'payee' | 'event' | 'month' | 'quarter'): Group[] {
  const m = new Map<string, Group & { sub: Map<string, Group> }>()
  for (const t of txs) {
    if (!counted(v, t)) continue
    let key: string, name: string, sub: Category | undefined
    if (by === 'cat') {
      const c = t.categoryId ? v.cat.get(t.categoryId) : undefined
      const p = c?.parentId ? v.cat.get(c.parentId) : undefined
      key = t.type + (p ?? c)?.id; name = (p ?? c)?.name ?? 'Chưa phân loại'
      if (p) sub = c
    } else if (by === 'acc') { key = t.accountId; name = v.acc.get(key)?.name ?? '?' }
    else if (by === 'month') { key = t.date.slice(0, 7); name = key.slice(5) + '/' + key.slice(0, 4) }
    else if (by === 'quarter') { const q = quarterOf(t.date); key = q.key; name = q.name }
    else { const s = t[by]; if (!s) continue; key = norm(s); name = s }
    let g = m.get(key)
    if (!g) m.set(key, (g = { key, name, thu: 0, chi: 0, n: 0, sub: new Map() }))
    g[t.type] += t.amount; g.n++
    if (sub) {
      let s = g.sub.get(sub.id)
      if (!s) g.sub.set(sub.id, (s = { key: sub.id, name: sub.name, thu: 0, chi: 0, n: 0 }))
      s[t.type] += t.amount; s.n++
    }
  }
  const size = (a: Group, b: Group) => b.thu + b.chi - (a.thu + a.chi)
  const out = [...m.values()].map(({ sub, ...g }): Group => ({ ...g, children: [...sub.values()].sort(size) }))
  return by === 'month' || by === 'quarter' ? out.sort((a, b) => (a.key < b.key ? -1 : 1)) : out.sort(size)
}

export interface Debt { key: string; name: string; payee?: string; lent: number; borrowed: number; txs: Tx[] }
/** Công nợ theo người, dựa trên 4 hạng mục Cho vay / Thu nợ / Đi vay / Trả nợ. */
export function debts(v: View): Debt[] {
  const m = new Map<string, Debt>()
  for (const t of v.txs) {
    if (t.type === 'ck') continue
    const c = t.categoryId ? v.cat.get(t.categoryId) : undefined
    if (!c) continue
    const root = c.parentId ? v.cat.get(c.parentId) ?? c : c
    const names = [norm(c.name), norm(root.name)]
    const has = (s: string) => names.includes(s)
    const name = t.payee || '(Không ghi tên)'
    const d = m.get(norm(name)) ?? { key: norm(name), name, payee: t.payee, lent: 0, borrowed: 0, txs: [] }
    if (has('cho vay')) d.lent += t.amount
    else if (has('thu no')) d.lent -= t.amount
    else if (has('di vay')) d.borrowed += t.amount
    else if (has('tra no')) d.borrowed -= t.amount
    else continue
    d.txs.push(t)
    m.set(norm(name), d)
  }
  return [...m.values()].filter((d) => d.lent || d.borrowed)
}

/**
 * Tài chính hiện tại, cộng như Sổ Thu Chi MISA: tổng có = mọi tài khoản (kể cả đã ngừng dùng) + tiền cho vay chưa thu,
 * tổng nợ = tiền đi vay chưa trả. Số dư khả dụng chỉ lấy tài khoản đang dùng.
 */
export function finance(v: View) {
  const add = (l: Account[]) => l.reduce((n, a) => n + (v.balances.get(a.id) ?? 0), 0)
  let lent = 0, owe = 0
  for (const d of debts(v)) { lent += Math.max(0, d.lent); owe += Math.max(0, d.borrowed) }
  const all = add(v.accounts), open = v.accounts.filter((a) => !a.archived)
  const saving = add(open.filter((a) => a.sav)), spend = add(open) - saving
  return { all, spend, saving, lent, owe, own: all + lent, net: all + lent - owe, avail: spend + saving + lent - owe }
}
