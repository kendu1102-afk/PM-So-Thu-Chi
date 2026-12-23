import type { Account, Category, Rec, Tx } from './types'
import type { Sheet } from './excel'
import { delta, stamp } from './calc'
import { isExcludedName } from './defaults'
import { accountIdFor, categoryIdFor, hashId, norm } from './util'

export interface Options {
  /** Đồng bộ theo file: giao dịch từng nhập từ sheet này, nằm trong kỳ của file mà file không còn, sẽ bị xoá. */
  mirror: boolean
  /** Nhập lại cả giao dịch đã bị xoá trong app. */
  restore: boolean
  /** Ghép sheet (theo chỉ số) vào tài khoản có sẵn thay vì tài khoản cùng tên. */
  target: Record<number, string>
}
export interface Result {
  account: string
  isNew: boolean
  rows: number
  added: number
  existing: number
  wasDeleted: number
  removed: number
  suspects: number // giống một giao dịch ghi tay sẵn có: cùng tài khoản, ngày, loại, số tiền
  thu: number
  chi: number
  closing?: number
  appBalance?: number
}

/** Tính trước toàn bộ thay đổi mà không ghi gì, để cho người dùng xem rồi mới xác nhận. */
export function planImport(sheets: Sheet[], current: Iterable<Rec>, opt: Options, now = Date.now()) {
  const recs = new Map<string, Rec>()
  for (const r of current) recs.set(r.id, r)
  const touched = new Set<string>()
  const put = (r: Rec) => {
    recs.set(r.id, { ...r, updatedAt: Math.max(now, (recs.get(r.id)?.updatedAt ?? 0) + 1) } as Rec)
    touched.add(r.id)
  }
  const live = <T extends Rec>(r: Rec | undefined, t: T['t']) => (r && !r.deleted && r.t === t ? (r as T) : undefined)
  const txByAcc = new Map<string, Map<string, Tx>>()
  const index = (t: Tx) => {
    for (const a of [t.accountId, t.toAccountId]) if (a) {
      if (!txByAcc.has(a)) txByAcc.set(a, new Map())
      t.deleted ? txByAcc.get(a)!.delete(t.id) : txByAcc.get(a)!.set(t.id, t)
    }
  }
  const catByName = new Map<string, string>()
  const catKey = (c: Category) => `${c.type}|${c.parentId ?? ''}|${norm(c.name)}`
  const accByName = new Map<string, string>()
  for (const r of recs.values()) {
    if (r.deleted) continue
    if (r.t === 'tx') index(r)
    else if (r.t === 'cat') catByName.set(catKey(r), r.id)
    else if (r.t === 'acc') accByName.set(norm(r.name), r.id)
  }

  const category = (type: 'thu' | 'chi', name: string, parent?: { id: string; name: string }): string => {
    const id = categoryIdFor(type, name, parent?.name)
    if (live<Category>(recs.get(id), 'cat')) return id
    const same = catByName.get(`${type}|${parent?.id ?? ''}|${norm(name)}`)
    if (same) return same
    const c: Category = { t: 'cat', id, type, name, updatedAt: 0 }
    if (parent) c.parentId = parent.id
    if (isExcludedName(name)) c.excluded = true
    put(c)
    catByName.set(catKey(c), id)
    return id
  }

  const results = sheets.map((s, i): Result => {
    const src = norm(s.account)
    let accId = opt.target[i] || accountIdFor(s.account)
    if (!live<Account>(recs.get(accId), 'acc')) accId = accByName.get(src) ?? accountIdFor(s.account)
    let acc = live<Account>(recs.get(accId), 'acc')
    const isNew = !acc
    if (!acc) {
      put({ t: 'acc', id: accId, name: s.account, kind: guessKind(src), initial: s.opening ?? 0, updatedAt: 0 })
      accByName.set(src, accId)
      acc = recs.get(accId) as Account
    }
    const mine = () => [...(txByAcc.get(accId)?.values() ?? [])]
    const before = mine()
    const oldestApp = before.reduce((m, t) => (stamp(t) < m ? stamp(t) : m), '9')
    const oldestFile = s.rows.reduce((m, r) => (stamp(r) < m ? stamp(r) : m), '9')
    if (!isNew && s.opening !== undefined && oldestFile < oldestApp && acc.initial !== s.opening) put({ ...acc, initial: s.opening })

    const manual = new Map<string, number>()
    for (const t of before) if (!t.src && t.type !== 'ck') {
      const k = `${t.date}|${t.type}|${t.amount}`
      manual.set(k, (manual.get(k) ?? 0) + 1)
    }
    const res: Result = { account: (recs.get(accId) as Account).name, isNew, rows: s.rows.length, added: 0, existing: 0, wasDeleted: 0, removed: 0, suspects: 0, thu: 0, chi: 0, closing: s.closing }
    const seen = new Map<string, number>(), inFile = new Set<string>()
    for (const r of s.rows) {
      res[r.type] += r.amount
      const key = [src, r.date, r.time, r.type, r.amount, norm(r.parent), norm(r.child), norm(r.payee), norm(r.event), norm(r.note)].join('|')
      const n = seen.get(key) ?? 0 // hai dòng giống hệt nhau vẫn là hai giao dịch
      seen.set(key, n + 1)
      let id = hashId('m', key + '#' + n)
      if (r.id) id = recs.has(r.id.split(':')[0]) ? r.id.split(':')[0] : r.id
      inFile.add(id)
      const old = recs.get(id)
      if (old && !old.deleted) { res.existing++; continue }
      if (old && !opt.restore) { res.wasDeleted++; continue }
      const mk = `${r.date}|${r.type}|${r.amount}`
      const m = manual.get(mk) ?? 0
      if (m > 0) { res.suspects++; manual.set(mk, m - 1) }
      if (old?.t === 'tx') { // khôi phục nguyên trạng, kể cả phần đã sửa trong app
        const back = { ...old, accountId: live<Account>(recs.get(old.accountId), 'acc') ? old.accountId : accId }
        delete back.deleted
        put(back)
      } else {
        const tx: Tx = { t: 'tx', id, type: r.type, date: r.date, time: r.time, amount: r.amount, accountId: accId, src, updatedAt: 0 }
        if (r.parent || r.child) {
          const name = r.parent || r.child
          const pid = category(r.type, name)
          tx.categoryId = r.parent && r.child ? category(r.type, r.child, { id: pid, name }) : pid
        }
        if (r.payee) tx.payee = r.payee
        if (r.event) tx.event = r.event
        if (r.note) tx.note = r.note
        put(tx)
      }
      index(recs.get(id) as Tx)
      res.added++
    }
    if (opt.mirror && s.rows.length) {
      const dates = s.rows.map((r) => r.date).sort()
      const from = s.from ?? dates[0], to = s.to ?? dates[dates.length - 1]
      for (const t of before) if (t.src === src && t.date >= from && t.date <= to && !inFile.has(t.id)) {
        put({ ...t, deleted: true })
        index(recs.get(t.id) as Tx)
        res.removed++
      }
    }
    return Object.assign(res, { accId })
  })

  // Đối chiếu sau cùng: số dư app tính tới thời điểm dòng cuối của file so với số dư file
  results.forEach((res, i) => {
    const s = sheets[i], id = (res as Result & { accId: string }).accId
    if (s.closing === undefined) return
    const last = s.rows.reduce((m, r) => (stamp(r) > m ? stamp(r) : m), '')
    res.appBalance = [...(txByAcc.get(id)?.values() ?? [])]
      .reduce((n, t) => (stamp(t) <= last ? n + delta(t, id) : n), (recs.get(id) as Account).initial)
  })
  return { results, changes: [...touched].map((id) => recs.get(id)!) }
}

function guessKind(n: string): Account['kind'] {
  if (/tien mat|^vi$|^vi tien/.test(n)) return 'cash'
  if (/momo|zalopay|vnpay|viettel ?pay|vi dien tu/.test(n)) return 'ewallet'
  if (/the tin dung|credit|visa/.test(n)) return 'credit'
  if (/bank|ngan hang|\batm\b|vietcom|bidv|agri|vietin|techcom/.test(n)) return 'bank'
  if (/cong trinh|\bct\b|\bcty\b|bdtx|duong|cau|\bgoi\b|\bdt ?\d|\bql ?\d/.test(n)) return 'project'
  return 'other'
}
