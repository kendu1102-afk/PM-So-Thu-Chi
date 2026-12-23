import * as XLSX from 'xlsx'
import type { View } from './calc'
import { delta, stamp } from './calc'
import { clean, norm, today, viDate } from './util'

/** Một dòng đọc được từ file, chưa gắn với dữ liệu trong app. */
export interface Row {
  line: number // số dòng trong Excel để người dùng dò lại
  stt?: number
  date: string
  time: string
  type: 'thu' | 'chi'
  amount: number
  balance?: number
  parent: string
  child: string
  payee: string
  event: string
  note: string
  id?: string // cột "Mã" khi file do chính app này xuất ra
}
export interface Sheet {
  file: string
  sheet: string
  account: string
  rows: Row[]
  from?: string
  to?: string
  /** Tổng thu/chi MISA ghi ở đầu bảng, để đối chiếu với tổng cộng từ các dòng. */
  headThu?: number
  headChi?: number
  opening?: number
  closing?: number
  warnings: string[]
}

const COLS: Record<string, string[]> = {
  stt: ['stt', 'so thu tu'],
  date: ['ngay', 'ngay thang', 'ngay giao dich', 'thoi gian', 'date'],
  time: ['gio', 'time'],
  thu: ['so tien thu', 'thu', 'tien thu', 'thu vao'],
  chi: ['so tien chi', 'chi', 'tien chi', 'chi ra'],
  amount: ['so tien', 'gia tri', 'amount'],
  kind: ['loai', 'loai giao dich', 'thu/chi'],
  balance: ['so du', 'ton', 'so du luy ke'],
  parent: ['hang muc cha', 'hang muc', 'danh muc', 'nhom', 'hang muc chi', 'hang muc thu'],
  child: ['hang muc con', 'danh muc con'],
  account: ['tai khoan', 'vi', 'tu tai khoan', 'ten tai khoan'],
  payee: ['chi cho ai', 'thu tu ai', 'doi tuong', 'nguoi nhan', 'chi cho ai/thu tu ai'],
  event: ['chuyen di/su kien', 'su kien', 'chuyen di'],
  note: ['dien giai', 'ghi chu', 'noi dung', 'mo ta'],
  id: ['ma'],
}

export function parseMoney(x: unknown): number | undefined {
  if (typeof x === 'number') return Number.isFinite(x) ? x : undefined
  let s = String(x ?? '').replace(/[^\d.,()-]/g, '')
  if (!/\d/.test(s)) return undefined
  const neg = /^\(.*\)$/.test(s) || s.startsWith('-')
  s = s.replace(/[()-]/g, '')
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '')
  else {
    const i = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','))
    if (i >= 0) s = s.slice(0, i).replace(/[.,]/g, '') + '.' + s.slice(i + 1)
  }
  const n = Number(s)
  return Number.isFinite(n) ? (neg ? -n : n) : undefined
}

const p2 = (n: number | string) => String(n).padStart(2, '0')
export function parseDate(x: unknown): { date: string; time?: string } | undefined {
  if (typeof x === 'number') {
    if (x < 20000 || x > 80000) return undefined
    const d = XLSX.SSF.parse_date_code(x)
    return { date: `${d.y}-${p2(d.m)}-${p2(d.d)}`, time: x % 1 ? `${p2(d.H)}:${p2(d.M)}` : undefined }
  }
  const s = String(x ?? '').trim()
  let y: number, m: number, d: number
  let k = s.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/) // kiểu Việt Nam: ngày trước tháng sau
  if (k) [d, m, y] = [+k[1], +k[2], +k[3]]
  else if ((k = s.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/))) [y, m, d] = [+k[1], +k[2], +k[3]]
  else return undefined
  const chk = new Date(Date.UTC(y, m - 1, d))
  if (chk.getUTCMonth() !== m - 1 || chk.getUTCDate() !== d) return undefined
  return { date: `${y}-${p2(m)}-${p2(d)}`, time: parseTime(s.slice(k.index! + k[0].length)) }
}
function parseTime(x: unknown): string | undefined {
  if (typeof x === 'number') { const t = Math.round((x % 1) * 1440) % 1440; return `${p2(Math.floor(t / 60))}:${p2(t % 60)}` }
  const k = String(x ?? '').match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPpSsCc][Mm]?)?/)
  if (!k) return undefined
  let h = +k[1]
  const half = k[3]?.toUpperCase()
  if (half && /^(P|C)/.test(half) && h < 12) h += 12
  if (half && /^(A|S)/.test(half) && h === 12) h = 0
  return h < 24 && +k[2] < 60 ? `${p2(h)}:${k[2]}` : undefined
}

export function parseWorkbook(data: ArrayBuffer | Uint8Array, file: string): { sheets: Sheet[]; skipped: string[] } {
  const csv = /\.csv$/i.test(file)
  // raw với CSV: nếu không, thư viện hiểu 03/01/2025 thành 1 tháng 3 kiểu Mỹ
  const wb = csv
    ? XLSX.read(new TextDecoder().decode(data), { type: 'string', raw: true })
    : XLSX.read(data, { type: 'array', cellFormula: false, cellHTML: false })
  const sheets: Sheet[] = [], skipped: string[] = []
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name]
    if (!ws?.['!ref']) continue
    const top = XLSX.utils.decode_range(ws['!ref']).s.r
    const g = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: '', blankrows: true })
    const found = parseGrid(g, name, file, top)
    if (found.length) sheets.push(...found)
    else if (g.some((r) => r.some((c) => c !== ''))) skipped.push(`${file} › ${name}`)
  }
  return { sheets, skipped }
}

export function parseGrid(g: unknown[][], sheetName: string, file: string, top = 0): Sheet[] {
  // 1. Tìm dòng tiêu đề cột
  let hr = -1
  let col: Record<string, number> = {}
  for (let i = 0; i < Math.min(g.length, 40); i++) {
    const c: Record<string, number> = {}
    g[i].forEach((cell, j) => {
      const s = norm(cell)
      if (s) for (const k in COLS) if (!(k in c) && COLS[k].includes(s)) c[k] = j
    })
    if ('date' in c && ('thu' in c || 'chi' in c || 'amount' in c)) { hr = i; col = c; break }
  }
  if (hr < 0) return []

  // 2. Phần đầu bảng: kỳ báo cáo, tổng thu/chi, số dư đầu/cuối kỳ
  const head: Partial<Sheet> = {}
  for (const row of g.slice(0, hr)) row.forEach((cell, j) => {
    const s = norm(cell)
    const next = () => { for (const x of row.slice(j + 1)) { if (x === '') continue; return parseMoney(x) } }
    const p = s.match(/tu ngay.*?(\d{1,2}\/\d{1,2}\/\d{4}).*?den ngay.*?(\d{1,2}\/\d{1,2}\/\d{4})/)
    if (p) { head.from = parseDate(p[1])?.date; head.to = parseDate(p[2])?.date }
    else if (s === 'tong thu') head.headThu = next()
    else if (s === 'tong chi') head.headChi = next()
    else if (/^so du dau k[iy]$/.test(s)) head.opening = next()
    else if (/^so du cuoi k[iy]$/.test(s)) head.closing = next()
  })

  // 3. Các dòng giao dịch
  const generic = /^(sheet|trang tinh|trang)\s*\d*$/i.test(sheetName.trim())
  const fallback = clean(generic ? file.replace(/\.[^.]+$/, '') : sheetName)
  const groups = new Map<string, Sheet>()
  const groupOf = (name: string) => {
    const key = norm(name)
    let s = groups.get(key)
    if (!s) groups.set(key, (s = { file, sheet: sheetName, account: name, rows: [], warnings: [], ...head }))
    return s
  }
  const lost: string[] = []
  for (let i = hr + 1; i < g.length; i++) {
    const r = g[i]
    const at = (k: string) => (k in col ? r[col[k]] : '')
    const line = top + i + 1
    let thu = parseMoney(at('thu')) ?? 0
    let chi = parseMoney(at('chi')) ?? 0
    if ('amount' in col && !('thu' in col) && !('chi' in col)) {
      const a = parseMoney(at('amount')) ?? 0
      const k = norm(at('kind'))
      const isThu = k ? /^(thu|khoan thu|di vay|income)/.test(k) : a > 0
      if (isThu) thu = Math.abs(a); else chi = Math.abs(a)
    }
    if (thu < 0) { chi -= thu; thu = 0 }
    if (chi < 0) { thu -= chi; chi = 0 }
    const d = parseDate(at('date'))
    const stt = parseMoney(at('stt'))
    if (!d) {
      // Dòng tổng cộng và dòng chân trang không có ngày thì bỏ; dòng có tiền mà sai ngày thì phải báo
      const label = r.map(norm).find(Boolean) ?? ''
      if ((thu || chi) && !/^(tong|cong)/.test(label)) lost.push(`Dòng ${line}: có số tiền nhưng ngày không đọc được, đã bỏ qua.`)
      continue
    }
    const base = {
      line, stt, date: d.date, time: parseTime(at('time')) ?? d.time ?? '00:00',
      balance: parseMoney(at('balance')), parent: clean(at('parent')), child: clean(at('child')),
      payee: clean(at('payee')), event: clean(at('event')), note: clean(at('note')), id: clean(at('id')) || undefined,
    }
    const s = groupOf(clean(at('account')) || fallback)
    if (thu && chi) {
      s.rows.push({ ...base, type: 'thu', amount: thu, balance: undefined }, { ...base, type: 'chi', amount: chi })
    } else s.rows.push({ ...base, type: thu ? 'thu' : 'chi', amount: thu || chi })
  }
  if (!groups.size && 'balance' in col) groupOf(fallback) // tài khoản có thật nhưng chưa phát sinh
  const out = [...groups.values()]
  if (out[0]) out[0].warnings.push(...lost)
  for (const s of out) check(s, out.length === 1)
  return out
}

const sign = (r: Row) => (r.type === 'thu' ? r.amount : -r.amount)
const near = (a: number, b: number) => Math.abs(a - b) < 0.5

/** Kiểm tra số dư chạy từng dòng và suy ra số dư đầu/cuối kỳ. */
function check(s: Sheet, single: boolean) {
  const { rows } = s
  if (!rows.length) return
  const desc = rows[0].date + rows[0].time >= rows[rows.length - 1].date + rows[rows.length - 1].time
  const old = desc ? [...rows].reverse() : rows // cũ → mới
  if (old.every((r) => r.balance !== undefined)) {
    for (let i = 1; i < old.length; i++) {
      const gap = old[i].balance! - (old[i - 1].balance! + sign(old[i]))
      if (!near(gap, 0)) {
        const [a, b] = [old[i - 1], old[i]].sort((x, y) => x.line - y.line)
        const missing = a.stt && b.stt ? Math.abs(b.stt - a.stt) - 1 : 0
        s.warnings.push(`Số dư không khớp giữa dòng ${a.line} và ${b.line}` +
          (missing > 0 ? ` (STT nhảy từ ${a.stt} đến ${b.stt}, thiếu ${missing} dòng)` : '') +
          `: lệch ${gap.toLocaleString('vi-VN')} đ.`)
      }
    }
    s.opening = old[0].balance! - sign(old[0])
    s.closing = old[old.length - 1].balance!
  }
  if (single) {
    const sum = (t: string) => rows.reduce((n, r) => n + (r.type === t ? r.amount : 0), 0)
    for (const [t, h] of [['thu', s.headThu], ['chi', s.headChi]] as const)
      if (h !== undefined && !near(h, sum(t)))
        s.warnings.push(`Tổng ${t} ghi ở đầu file là ${h.toLocaleString('vi-VN')} đ nhưng cộng các dòng được ${sum(t).toLocaleString('vi-VN')} đ.`)
  }
}

/** Xuất theo đúng bố cục "Bảng Kê Thu Chi" của MISA, mỗi tài khoản một sheet, thêm cột Mã để nhập lại không trùng. */
export function exportWorkbook(v: View, from: string, to: string, accountId?: string): Uint8Array {
  const wb = XLSX.utils.book_new()
  const used = new Set<string>()
  for (const a of v.accounts.filter((x) => !accountId || x.id === accountId)) {
    const mine = v.txs.filter((t) => t.accountId === a.id || t.toAccountId === a.id).sort((x, y) => (stamp(x) < stamp(y) ? -1 : stamp(x) > stamp(y) ? 1 : x.id < y.id ? -1 : 1))
    let bal = a.initial + mine.filter((t) => t.date < from).reduce((n, t) => n + delta(t, a.id), 0)
    const open = bal
    let thu = 0, chi = 0
    const lines = mine.filter((t) => t.date >= from && t.date <= to).map((t) => {
      const d = delta(t, a.id)
      const isThu = t.type === 'thu' || (t.type === 'ck' && t.toAccountId === a.id)
      bal += d
      if (isThu) thu += t.amount; else chi += t.amount
      const c = t.categoryId ? v.cat.get(t.categoryId) : undefined
      const p = c?.parentId ? v.cat.get(c.parentId) : undefined
      const other = t.type === 'ck' ? v.acc.get((isThu ? t.accountId : t.toAccountId) ?? '')?.name ?? '' : ''
      return [viDate(t.date), t.time, isThu ? t.amount : 0, isThu ? 0 : t.amount, bal,
        t.type === 'ck' ? 'Chuyển khoản' : (p ?? c)?.name ?? '', p ? c!.name : '', t.payee ?? other, t.event ?? '', t.note ?? '',
        t.type === 'ck' ? `${t.id}:${isThu ? 'vao' : 'ra'}` : t.id]
    }).reverse()
    const ws = XLSX.utils.aoa_to_sheet([
      [], ['', '', 'SỔ THU CHI'], [], ['Bảng Kê Thu Chi'], [`Từ ngày ${viDate(from)} đến ngày ${viDate(to)}`], [],
      ['Tổng thu', '', thu, '', 'Số dư đầu kì', '', open], ['Tổng chi', '', chi, '', 'Số dư cuối kì', '', bal], [], ['Đơn vị tiền tệ: VND'],
      ['STT', 'Ngày', 'Giờ', 'Số tiền thu', 'Số tiền chi', 'Số dư', 'Hạng mục cha', 'Hạng mục con', 'Chi cho ai', 'Chuyến đi/Sự kiện', 'Diễn giải', 'Mã'],
      ...lines.map((l, i) => [i + 1, ...l]),
    ])
    for (const k in ws) if (ws[k]?.t === 'n' && !/^A\d/.test(k)) ws[k].z = '#,##0'
    ws['!cols'] = [6, 11, 7, 15, 15, 16, 20, 20, 18, 18, 40, 10].map((wch, i) => ({ wch, hidden: i === 11 }))
    const base = a.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 28).trim() || 'Tài khoản'
    let name = base
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} ${i}`
    used.add(name.toLowerCase())
    XLSX.utils.book_append_sheet(wb, ws, name)
  }
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true }))
}
export const exportName = () => `So_thu_chi_${today()}.xlsx`
