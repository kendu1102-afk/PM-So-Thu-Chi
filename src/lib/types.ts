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
  kind: 'cash' | 'bank' | 'credit' | 'ewallet' | 'project' | 'saving' | 'other'
  initial: number
  archived?: boolean
  /** Chỉ có ở sổ tiết kiệm (kind = 'saving'); tiền gốc chính là số dư tài khoản. */
  sav?: { rate: number; months: number; start: string }
  /** Thẻ tín dụng: hạn mức, ngày sao kê và ngày đến hạn trả hằng tháng. */
  card?: { limit: number; statement: number; due: number }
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
  /** Vẫn tính vào số dư nhưng không cộng vào báo cáo thu chi (chỉ riêng giao dịch này). */
  excluded?: boolean
  /** Tên sheet/tài khoản gốc nếu giao dịch đến từ file Excel. */
  src?: string
}
export interface Budget extends Base {
  t: 'bud'
  categoryId: string
  amount: number
}
/** Thu chi lặp lại. Mỗi kỳ có mã giao dịch tính từ mã quy tắc và ngày, nên nhiều máy cùng ghi vẫn chỉ ra một. */
export interface Rule extends Base {
  t: 'rule'
  type: Tx['type']
  amount: number
  accountId: string
  toAccountId?: string
  categoryId?: string
  payee?: string
  event?: string
  note?: string
  time: string
  freq: 'day' | 'week' | 'month' | 'year'
  every: number
  start: string
  end?: string
  /** Không ghi các kỳ trước ngày này: đặt khi đổi lịch hoặc chạy lại sau khi tạm dừng. */
  activeFrom: string
  /** true: tự ghi khi đến ngày; false: chỉ nhắc, chờ người dùng bấm. */
  auto: boolean
  paused?: boolean
}
/** Hạn trả của một người theo một chiều nợ; số tiền còn nợ luôn tính từ giao dịch. */
export interface Due extends Base {
  t: 'due'
  kind: 'lent' | 'borrowed'
  payee: string
  date: string
}
/** Mẫu ghi chép: điền sẵn một giao dịch hay lặp lại nhưng không theo lịch. */
export interface Template extends Base {
  t: 'tpl'
  name: string
  type: Tx['type']
  amount: number
  accountId: string
  toAccountId?: string
  categoryId?: string
  payee?: string
  event?: string
  note?: string
}
export type Rec = Account | Category | Tx | Budget | Rule | Due | Template
