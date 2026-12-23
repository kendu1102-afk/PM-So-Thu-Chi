import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { buildView, debts, groupBy, totals } from '../src/lib/calc'
import { defaults } from '../src/lib/defaults'
import { exportWorkbook, parseDate, parseMoney, parseWorkbook } from '../src/lib/excel'
import { planImport, type Options } from '../src/lib/importer'
import type { Account, Rec, Tx } from '../src/lib/types'

const OPT: Options = { mirror: false, restore: false, target: {} }
type L = [string, string, number, number, string, string?, string?, string?, string?]

/** Dựng file đúng bố cục "Bảng Kê Thu Chi" của MISA (số liệu giả): dòng mới nhất ở trên. */
function misa(sheets: Record<string, L[]>, open = 0, drop: number[] = []) {
  const wb = XLSX.utils.book_new()
  for (const [name, lines] of Object.entries(sheets)) {
    let bal = open
    const rows = lines.map((l) => { bal += l[2] - l[3]; return [l[0], l[1], l[2], l[3], bal, l[4], l[5] ?? '', l[6] ?? '', l[7] ?? '', l[8] ?? ''] })
      .reverse().map((r, i) => [i + 1, ...r]).filter((r) => !drop.includes(r[0] as number))
    const sum = (k: number) => lines.reduce((n, l) => n + (l[k] as number), 0)
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      [], ['', '', 'SỔ THU CHI'], ['', '', 'Giải pháp Tài chính Cá nhân'], ['Bảng Kê Thu Chi'],
      ['Từ ngày 01/01/2025 đến ngày 31/12/2025'], [],
      ['Tổng thu', '', sum(2), '', 'Số dư đầu kì', '', open], ['Tổng chi', '', sum(3), '', 'Số dư cuối kì', '', bal], [], ['Đơn vị tiền tệ: VND'],
      ['STT', 'Ngày', 'Giờ', 'Số tiền thu', 'Số tiền chi', 'Số dư', 'Hạng mục cha', 'Hạng mục con', 'Chi cho ai', 'Chuyến đi/Sự kiện', 'Diễn giải'],
      ...rows, ['TỔNG : ', '', '', sum(2)], ['ai-do@example.com, 07/02/2025 21:38'],
    ]), name)
  }
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
}
const LINES: L[] = [
  ['03/01/2025', '08:00', 10_000_000, 0, 'Tạm ứng công trình', '', '', '', 'Ứng đợt 1'],
  ['05/01/2025', '09:30', 0, 2_500_000, 'công việc', 'Vật tư', 'Cô Lan', 'Đường A', 'Xi măng'],
  ['05/01/2025', '09:30', 0, 50_000, 'Ăn uống', 'Cafe'],
  ['05/01/2025', '09:30', 0, 50_000, 'Ăn uống', 'Cafe'], // trùng y hệt nhưng là 2 giao dịch
  ['06/01/2025', '10:00', 0, 0, 'công việc', '', '', '', 'Quạt'],
  ['07/01/2025', '11:00', 0, 1_000_000, 'Chuyển khoản'],
]
const run = (recs: Rec[], file: ArrayBuffer, o: Partial<Options> = {}) => {
  const p = planImport(parseWorkbook(file, 'f.xlsx').sheets, recs, { ...OPT, ...o })
  const m = new Map(recs.map((r) => [r.id, r]))
  p.changes.forEach((r) => m.set(r.id, r))
  const out = [...m.values()]
  return { r: p.results, recs: out, v: buildView(out) }
}
const base = () => defaults() as Rec[]

describe('đọc ô', () => {
  it('số tiền', () => {
    expect(['1.000.000', '1,000,000', '1.234,5', '-20.000 đ', '(500)', '0', '', 'abc'].map(parseMoney))
      .toEqual([1e6, 1e6, 1234.5, -20000, -500, 0, undefined, undefined])
  })
  it('ngày kiểu Việt Nam, ngày Excel, ngày sai', () => {
    expect(parseDate('03/01/2025')).toEqual({ date: '2025-01-03', time: undefined })
    expect(parseDate('2025-01-03 14:05')?.time).toBe('14:05')
    expect(parseDate(45660.5)).toEqual({ date: '2025-01-03', time: '12:00' })
    expect(parseDate('31/02/2025')).toBeUndefined()
  })
})

describe('nhập file MISA', () => {
  it('nhập đủ dòng, đúng tài khoản, hạng mục, số dư', () => {
    const { r, v } = run(base(), misa({ 'CT đường A': LINES }, 1_000_000))
    expect(r[0]).toMatchObject({ isNew: true, rows: 6, added: 6, existing: 0, thu: 1e7, chi: 3_600_000, closing: 7_400_000, appBalance: 7_400_000 })
    const a = v.accounts.find((x) => x.name === 'CT đường A')!
    expect([a.initial, a.kind, v.balances.get(a.id)]).toEqual([1e6, 'project', 7_400_000])
    const xm = v.txs.find((t) => t.note === 'Xi măng')!
    expect(xm).toMatchObject({ date: '2025-01-05', time: '09:30', amount: 2.5e6, payee: 'Cô Lan', event: 'Đường A' })
    // "công việc" khớp hạng mục có sẵn "Công việc", không tạo bản thứ hai
    expect(v.categories.filter((c) => c.name.toLowerCase() === 'công việc')).toHaveLength(1)
    // chuyển khoản ảnh hưởng số dư nhưng không đội tổng chi
    expect(totals(v, v.txs)).toEqual({ thu: 1e7, chi: 2_600_000 })
  })
  it('nhập lại cùng file không trùng; file mới chỉ thêm phần mới', () => {
    const one = run(base(), misa({ A: LINES }))
    const two = run(one.recs, misa({ A: LINES }))
    expect(two.r[0]).toMatchObject({ added: 0, existing: 6 })
    const three = run(two.recs, misa({ A: [...LINES, ['09/01/2025', '07:00', 0, 30_000, 'Ăn uống']] }))
    expect(three.r[0]).toMatchObject({ added: 1, existing: 6 })
    expect(three.r[0].appBalance).toBe(three.r[0].closing)
  })
  it('hai máy nhập cùng file ra cùng mã giao dịch', () => {
    const ids = () => run(base(), misa({ A: LINES })).v.txs.map((t) => t.id)
    expect(ids()).toEqual(ids())
    expect(new Set(ids()).size).toBe(6)
  })
  it('đổi tên tài khoản và sửa giao dịch trong app rồi nhập lại: giữ nguyên bản sửa', () => {
    const one = run(base(), misa({ A: LINES }))
    const recs = one.recs.map((r) => r.t === 'acc' && r.name === 'A' ? { ...r, name: 'Tên mới' } : r.t === 'tx' && r.note === 'Xi măng' ? { ...r, note: 'Xi măng PCB40' } : r)
    const two = run(recs, misa({ A: LINES }))
    expect(two.r[0]).toMatchObject({ account: 'Tên mới', isNew: false, added: 0 })
    expect(two.v.txs.some((t) => t.note === 'Xi măng PCB40')).toBe(true)
  })
  it('đã xoá trong app thì không sống lại, trừ khi chọn khôi phục', () => {
    const one = run(base(), misa({ A: LINES }))
    const recs = one.recs.map((r) => (r.t === 'tx' && r.note === 'Xi măng' ? { ...r, deleted: true } : r))
    expect(run(recs, misa({ A: LINES })).r[0]).toMatchObject({ added: 0, wasDeleted: 1 })
    expect(run(recs, misa({ A: LINES }), { restore: true }).r[0]).toMatchObject({ added: 1, appBalance: 6_400_000 })
  })
  it('đồng bộ theo file: xoá dòng MISA đã sửa/xoá, giữ giao dịch ghi tay', () => {
    const one = run(base(), misa({ A: LINES }))
    const acc = one.v.accounts.find((a) => a.name === 'A')!
    const manual: Tx = { t: 'tx', id: 'tay', type: 'chi', date: '2025-01-06', time: '12:00', amount: 7000, accountId: acc.id, updatedAt: 5 }
    const changed = LINES.map((l): L => (l[8] === 'Xi măng' ? [l[0], l[1], 0, 2_600_000, 'công việc', 'Vật tư', '', '', 'Xi măng'] : l))
    const two = run([...one.recs, manual], misa({ A: changed }), { mirror: true })
    expect(two.r[0]).toMatchObject({ added: 1, removed: 1 })
    expect(two.v.txs.filter((t) => t.note === 'Xi măng').map((t) => t.amount)).toEqual([2_600_000])
    expect(two.v.txs.some((t) => t.id === 'tay')).toBe(true)
  })
  it('phát hiện file bị thiếu dòng', () => {
    const s = parseWorkbook(misa({ A: LINES }, 0, [5]), 'f.xlsx').sheets[0]
    expect(s.warnings.join()).toMatch(/STT nhảy từ 4 đến 6, thiếu 1 dòng/)
    expect(s.warnings.join()).toMatch(/Tổng chi ghi ở đầu file/)
  })
  it('nhập năm sau trước, năm trước sau: số dư vẫn đúng', () => {
    const y1 = LINES.slice(0, 4), y2 = LINES.slice(4)
    const close1 = 5000 + 10_000_000 - 2_600_000
    const a = run(base(), misa({ A: y2 }, close1))
    const b = run(a.recs, misa({ A: y1 }, 5000))
    const id = b.v.accounts.find((x) => x.name === 'A')!.id
    expect(b.v.balances.get(id)).toBe(close1 - 1_000_000)
  })
  it('nhiều sheet, và báo khi giống giao dịch ghi tay', () => {
    const one = run(base(), misa({ A: LINES, B: LINES }))
    expect(one.r.map((x) => x.added)).toEqual([6, 6])
    const cash = one.v.accounts.find((a) => a.name === 'Tiền mặt')!
    const m: Tx = { t: 'tx', id: 'x', type: 'chi', date: '2025-01-05', time: '20:00', amount: 50_000, accountId: cash.id, updatedAt: 5 }
    expect(run([...base(), m], misa({ 'Tiền mặt': LINES })).r[0].suspects).toBe(1)
  })
  it('bảng tự lập: CSV có cột Loại, Số tiền, Tài khoản', () => {
    const csv = 'Ngày,Loại,Số tiền,Tài khoản,Danh mục,Ghi chú\n03/04/2025,Chi,"120.000",Ví,Ăn uống,phở\n04/04/2025,Thu,"5.000.000",Vietcombank,Lương,\nkhông rõ,Chi,99,Ví,Khác,\n'
    const { sheets } = parseWorkbook(new TextEncoder().encode(csv), 'so.csv')
    expect(sheets.map((s) => [s.account, s.rows[0].date, s.rows[0].type, s.rows[0].amount]))
      .toEqual([['Ví', '2025-04-03', 'chi', 120000], ['Vietcombank', '2025-04-04', 'thu', 5e6]])
    expect(sheets[0].warnings[0]).toMatch(/Dòng 4/)
  })
  it('file không phải bảng thu chi thì báo bỏ qua', () => {
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Tên', 'Tuổi'], ['x', 1]]), 'S')
    const r = parseWorkbook(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), 'k.xlsx')
    expect([r.sheets.length, r.skipped.length]).toEqual([0, 1])
  })
})

describe('xuất Excel', () => {
  const src = () => {
    const one = run(base(), misa({ A: LINES, B: LINES }, 100))
    const [a, b] = ['A', 'B'].map((n) => one.v.accounts.find((x) => x.name === n)!.id)
    const ck: Tx = { t: 'tx', id: 'tck', type: 'ck', date: '2025-02-01', time: '08:00', amount: 700, accountId: a, toAccountId: b, updatedAt: 5 }
    return [...one.recs, ck]
  }
  it('xuất rồi nhập lại vào chính app: không trùng gì', () => {
    const recs = src()
    const back = run(recs, exportWorkbook(buildView(recs), '2000-01-01', '2099-12-31').buffer as ArrayBuffer)
    expect(back.r.reduce((n, r) => n + r.added, 0)).toBe(0)
  })
  it('nhập vào app trống: số dư từng tài khoản giữ nguyên', () => {
    const recs = src(), v = buildView(recs)
    const back = run(base(), exportWorkbook(v, '2000-01-01', '2099-12-31').buffer as ArrayBuffer)
    for (const a of v.accounts) expect([a.name, back.v.balances.get(back.v.accounts.find((x) => x.name === a.name)!.id)]).toEqual([a.name, v.balances.get(a.id)])
    expect(totals(back.v, back.v.txs)).toEqual(totals(v, v.txs))
  })
})

describe('báo cáo', () => {
  it('gộp hạng mục cha/con và công nợ', () => {
    const { v, recs } = run(base(), misa({ A: LINES }))
    const g = groupBy(v, v.txs, 'cat').find((x) => x.name === 'Ăn uống')!
    expect([g.chi, g.n, g.children![0].chi]).toEqual([100_000, 2, 100_000])
    const cat = (n: string) => v.categories.find((c) => c.name === n)!.id
    const acc = (v.accounts[0] as Account).id
    const t = (id: string, c: string, type: 'thu' | 'chi', amount: number): Tx => ({ t: 'tx', id, type, date: '2025-01-01', time: '00:00', amount, accountId: acc, categoryId: cat(c), payee: 'Anh Ba', updatedAt: 1 })
    expect(debts(buildView([...recs, t('1', 'Cho vay', 'chi', 500), t('2', 'Thu nợ', 'thu', 200), t('3', 'Đi vay', 'thu', 90)])))
      .toMatchObject([{ name: 'Anh Ba', lent: 300, borrowed: 90 }])
  })
})
