/** Chuẩn hoá để so khớp tên: bỏ dấu, chữ thường, gộp khoảng trắng. */
export function norm(s: unknown): string {
  return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim()
}
export const clean = (s: unknown) => String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()

function cyrb53(str: string, seed: number): number {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return 4294967296 * (2097151 & h2) + (h1 >>> 0)
}
/** Mã ổn định theo nội dung: hai máy cùng nhập một file sẽ ra cùng mã, không bị trùng khi đồng bộ. */
export const hashId = (prefix: string, s: string) => prefix + cyrb53(s, 1).toString(36) + cyrb53(s, 2).toString(36)
export const newId = (prefix: string) => prefix + crypto.randomUUID().replace(/-/g, '')

export const accountIdFor = (name: string) => hashId('a', norm(name))
export const categoryIdFor = (type: string, name: string, parent = '') =>
  hashId('c', `${type}|${norm(parent)}|${norm(name)}`)

const nf = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })
export const money = (n: number) => nf.format(n === 0 ? 0 : n)
export function shortMoney(n: number): string {
  const a = Math.abs(n)
  const f = (v: number) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(v)
  if (a >= 1e9) return f(n / 1e9) + ' tỷ'
  if (a >= 1e6) return f(n / 1e6) + ' tr'
  if (a >= 1e3) return f(n / 1e3) + ' N'
  return f(n)
}
const p2 = (n: number) => String(n).padStart(2, '0')
export const today = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
export const nowTime = (d = new Date()) => `${p2(d.getHours())}:${p2(d.getMinutes())}`
export const viDate = (s: string) => s.split('-').reverse().join('/')
const utc = (s: string) => Date.parse(s + 'T00:00:00Z')
export const addDays = (s: string, n: number) => new Date(utc(s) + n * 864e5).toISOString().slice(0, 10)
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / 864e5)
/** Cộng tháng, giữ ngày; ngày 31 rơi vào tháng ngắn thì lấy ngày cuối tháng. */
export function addMonths(s: string, n: number): string {
  const ym = shiftMonth(s.slice(0, 7), n), [y, m] = ym.split('-').map(Number)
  return `${ym}-${p2(Math.min(+s.slice(8), new Date(Date.UTC(y, m, 0)).getUTCDate()))}`
}
export function shiftMonth(ym: string, by: number): string {
  const [y, m] = ym.split('-').map(Number)
  const k = y * 12 + (m - 1) + by
  return `${Math.floor(k / 12)}-${p2((k % 12) + 1)}`
}
