/** Mọi bản ghi dùng chung phần đầu này để đồng bộ: bản có updatedAt lớn hơn thắng. */
interface Base {
  id: string
  updatedAt: number
  /** Xoá mềm: giữ lại dấu vết để máy khác biết và để nhập lại Excel không làm sống lại. */
  deleted?: boolean
}
export interface Account extends Base {
  t: 'acc'
  name: string
  kind: 'cash' | 'bank' | 'credit' | 'ewallet' | 'project' | 'other'
  initial: number
  archived?: boolean
}
export interface Category extends Base {
  t: 'cat'
  name: string
  type: 'thu' | 'chi'
  parentId?: string
  /** Vẫn tính vào số dư nhưng không cộng vào tổng thu/chi của báo cáo (chuyển khoản nội bộ...). */
  excluded?: boolean
}
export interface Tx extends Base {
  t: 'tx'
  type: 'thu' | 'chi' | 'ck'
  date: string // YYYY-MM-DD
  time: string // HH:MM
  amount: number
  accountId: string
  toAccountId?: string
  categoryId?: string
  payee?: string
  event?: string
  note?: string
  /** Tên sheet/tài khoản gốc nếu giao dịch đến từ file Excel. */
  src?: string
}
export interface Budget extends Base {
  t: 'bud'
  categoryId: string
  amount: number
}
export type Rec = Account | Category | Tx | Budget
