import { expect, it } from 'vitest'
import { buildView, debts } from '../src/lib/calc'
import { defaults } from '../src/lib/defaults'
import { dueRules, interest, nextDate, occurrences, ruleTx, savingInfo } from '../src/lib/plans'
import type { Rec, Rule } from '../src/lib/types'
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
