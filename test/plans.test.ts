import { expect, it } from 'vitest'
import { buildView, debts, finance, frequentCats, groupBy, spentUntil, statement, totals } from '../src/lib/calc'
import { defaults } from '../src/lib/defaults'
import { cardInfo, dueRules, interest, nextDate, occurrences, ruleTx, savingInfo } from '../src/lib/plans'
import type { Rec, Rule, Tx } from '../src/lib/types'
import { accountIdFor, addMonths, daysBetween } from '../src/lib/util'

const R: Rule = { t: 'rule', id: 'q1', updatedAt: 1, type: 'chi', amount: 5e6, accountId: accountIdFor('Tiền mặt'), time: '08:00', freq: 'month', every: 1, start: '2027-01-31', activeFrom: '2027-01-31', auto: true }

it('ngày đến kỳ: cuối tháng, năm nhuận, mỗi 2 tuần, ngày kết thúc', () => {
  expect(occurrences(R, '2027-04-30')).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'])
  expect(occurrences({ ...R, freq: 'year', start: '2028-02-29', activeFrom: '2028-02-29' }, '2030-01-01')).toEqual(['2028-02-29', '2029-02-28'])
  expect(occurrences({ ...R, freq: 'week', every: 2, start: '2026-12-23', activeFrom: '2026-12-23', end: '2027-01-10' }, '2027-12-31')).toEqual(['2026-12-23', '2027-01-06'])
  expect(occurrences({ ...R, activeFrom: '2027-03-01' }, '2027-03-31')).toEqual(['2027-03-31'])
  expect(occurrences(R, '2027-01-30')).toEqual([])
  expect(nextDate(R, '2027-01-31')).toBe('2027-02-28')
  expect(nextDate({ ...R, end: '2027-02-01' }, '2027-01-31')).toBeUndefined()
})
it('mỗi kỳ chỉ ghi một lần; kỳ đã xoá không ghi lại; tạm dừng thì thôi', () => {
  const recs: Rec[] = [...defaults(), R]
  const go = (rs: Rec[]) => dueRules(buildView(rs), '2027-03-01', (id) => rs.some((r) => r.id === id)).map((x) => ruleTx(x.rule, x.date))
  const first = go(recs)
  expect(first.map((t) => t.date)).toEqual(['2027-01-31', '2027-02-28'])
  expect(go(recs)).toEqual(first) // máy thứ hai ra đúng cùng mã
  expect(go([...recs, ...first])).toEqual([])
  expect(go([...recs, first[0], { ...first[1], deleted: true }])).toEqual([])
  expect(go([...defaults(), { ...R, paused: true }])).toEqual([])
  expect(go([...defaults(), { ...R, accountId: 'mat' }])).toEqual([])
})
it('sổ tiết kiệm: đáo hạn và lãi', () => {
  expect(daysBetween('2026-01-15', addMonths('2026-01-15', 12))).toBe(365)
  expect(interest(100e6, 5.2, '2026-01-15', '2027-01-15')).toBe(5_200_000)
  expect(interest(100e6, 6, '2026-08-31', addMonths('2026-08-31', 6))).toBe(Math.round(100e6 * 0.06 * 181 / 365))
  const a = { t: 'acc' as const, id: 's', name: 'S', kind: 'saving' as const, initial: 100e6, updatedAt: 1, sav: { rate: 5.2, months: 12, start: '2026-01-15' } }
  expect(savingInfo(buildView([a]), a)).toEqual({ principal: 100e6, end: '2027-01-15', interest: 5_200_000 })
  expect(debts(buildView([a]))).toEqual([])
})
it('thẻ tín dụng: số cần trả theo sao kê, đã trả một phần, ngày 31', () => {
  const card = { t: 'acc' as const, id: 'the', name: 'Thẻ', kind: 'credit' as const, initial: 0, updatedAt: 1, card: { limit: 20e6, statement: 20, due: 5 } }
  const t = (id: string, type: 'thu' | 'chi', date: string, amount: number): Tx => ({ t: 'tx', id, type, date, time: '08:00', amount, accountId: 'the', updatedAt: 1 })
  const v = buildView([card, t('1', 'chi', '2026-12-10', 3e6), t('2', 'chi', '2026-12-20', 1e6), t('3', 'chi', '2026-12-22', 5e5), t('4', 'thu', '2026-12-23', 1.5e6)])
  expect(cardInfo(v, card, '2026-12-24')).toEqual({ statement: '2026-12-20', due: '2027-01-05', owed: 3e6, toPay: 2.5e6, left: 17e6 })
  expect(cardInfo(v, card, '2026-12-19')).toMatchObject({ statement: '2026-11-20', due: '2026-12-05' })
  expect(cardInfo(v, { ...card, card: { limit: 0, statement: 31, due: 15 } }, '2027-03-01')).toMatchObject({ statement: '2027-02-28', due: '2027-03-15' })
})
it('bảng đối chiếu: đầu kỳ + thu - chi = cuối kỳ, có và không chọn tài khoản', () => {
  const a = (id: string, initial: number) => ({ t: 'acc' as const, id, name: id, kind: 'cash' as const, initial, updatedAt: 1 })
  const t = (id: string, type: Tx['type'], date: string, amount: number, accountId: string, toAccountId?: string): Tx => ({ t: 'tx', id, type, date, time: '08:00', amount, accountId, toAccountId, updatedAt: 1 })
  const v = buildView([a('A', 1000), a('B', 50), t('1', 'thu', '2026-01-05', 500, 'A'), t('2', 'ck', '2026-04-02', 300, 'A', 'B'), t('3', 'chi', '2026-05-01', 200, 'A'), t('4', 'chi', '2026-07-01', 1, 'A')])
  expect(statement(v, '2026-04-01', '2026-06-30', 'A')).toMatchObject({ opening: 1500, thu: 0, chi: 500, otherChi: 300, closing: 1000 })
  expect(statement(v, '2026-04-01', '2026-06-30', 'B')).toMatchObject({ opening: 50, thu: 300, chi: 0, closing: 350 })
  const all = statement(v, '2026-04-01', '2026-06-30')
  expect(all).toMatchObject({ opening: 1550, thu: 0, chi: 200, closing: 1350 })
  expect(all.rows).toHaveLength(1)
  expect(statement(v, '0000-01-01', '9999-12-31', 'A').closing).toBe(v.balances.get('A'))
  expect(groupBy(v, v.txs, 'quarter').map((g) => [g.name, g.thu, g.chi])).toEqual([['Quý 1/2026', 500, 0], ['Quý 2/2026', 0, 200], ['Quý 3/2026', 0, 1]])
})

it('giao dịch đánh dấu không tính vào báo cáo vẫn trừ số dư; hạng mục hay dùng và chi cùng kỳ', () => {
  const recs: Rec[] = [
    { t: 'acc', id: 'a', name: 'A', kind: 'cash', initial: 0, updatedAt: 1 },
    { t: 'cat', id: 'c1', name: 'Ăn', type: 'chi', updatedAt: 1 },
    { t: 'cat', id: 'c2', name: 'Xe', type: 'chi', updatedAt: 1 },
    ...(['c1', 'c2', 'c2'].map((c, i): Rec => ({ t: 'tx', id: 't' + i, type: 'chi', date: `2026-03-0${i + 1}`, time: '08:00', amount: 100, accountId: 'a', categoryId: c, excluded: i === 2, updatedAt: 1 }))),
  ]
  const v = buildView(recs)
  expect(v.balances.get('a')).toBe(-300)
  expect(totals(v, v.txs).chi).toBe(200)
  expect(spentUntil(v, '2026-03', '01')).toBe(100)
  expect(frequentCats(v, 'chi', '2026-01-01').map((c) => c.id)).toEqual(['c2', 'c1'])
})

it('tài chính cộng như MISA: tài khoản ngừng dùng chỉ nằm trong tổng, nợ ròng trừ khỏi số dư khả dụng', () => {
  const v = buildView([
    ...defaults(),
    { t: 'acc', id: 'a', name: 'A', kind: 'cash', initial: 100, updatedAt: 1 },
    { t: 'acc', id: 'b', name: 'B', kind: 'cash', initial: -900, archived: true, updatedAt: 1 },
    ...([['Cho vay', 'chi', 30], ['Đi vay', 'thu', 50]] as const).map(([n, type, amount], i): Rec => ({ t: 'tx', id: 'v' + i, type, date: '2026-03-01', time: '08:00', amount, accountId: 'a', payee: 'P' + i,
      categoryId: defaults().find((c) => c.t === 'cat' && c.type === type && c.name === n)!.id, updatedAt: 1 })),
  ])
  const f = finance(v)
  expect([f.spend, f.all, f.own, f.owe]).toEqual([120, -780, -750, 50])
  expect(f.net).toBe(f.all - 20)
  expect(f.avail).toBe(f.spend - 20)
})
