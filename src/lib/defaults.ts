import type { Account, Category } from './types'
import { accountIdFor, categoryIdFor, norm } from './util'

const CHI: Record<string, string[]> = {
  'Ăn uống': ['Đi chợ/siêu thị', 'Ăn tiệm', 'Cafe'],
  'Dịch vụ sinh hoạt': ['Điện', 'Nước', 'Internet', 'Điện thoại di động', 'Gas'],
  'Đi lại': ['Xăng xe', 'Sửa chữa, bảo dưỡng xe', 'Taxi/thuê xe', 'Gửi xe'],
  'Con cái': ['Học phí', 'Sách vở', 'Sữa'],
  'Trang phục': [],
  'Hiếu hỉ': ['Cưới xin', 'Ma chay', 'Thăm hỏi', 'Biếu tặng'],
  'Sức khỏe': ['Khám chữa bệnh', 'Thuốc men'],
  'Nhà cửa': ['Mua sắm đồ đạc', 'Sửa chữa nhà cửa', 'Thuê nhà'],
  'Hưởng thụ': ['Du lịch', 'Vui chơi giải trí'],
  'Phát triển bản thân': [],
  'Công việc': ['Vật tư', 'Nhân công', 'Máy thi công', 'Nhiên liệu', 'Vận chuyển'],
  'Ngân hàng': ['Phí chuyển khoản'],
  'Cho vay': [],
  'Trả nợ': [],
  'Khác': [],
}
const THU = ['Lương', 'Thưởng', 'Được cho/tặng', 'Tiền lãi', 'Tạm ứng công trình', 'Đi vay', 'Thu nợ', 'Khác']

/** Tiền đi vòng giữa các tài khoản: nếu cộng vào thu/chi thì báo cáo bị đội lên hai lần. */
export const isExcludedName = (name: string) => /^(chuyen khoan|dieu chinh so du)/.test(norm(name))

/** updatedAt = 1 nên bất kỳ sửa đổi nào trên đám mây cũng thắng bộ mặc định của máy mới. */
export function defaults(): (Account | Category)[] {
  const out: (Account | Category)[] = [
    { t: 'acc', id: accountIdFor('Tiền mặt'), name: 'Tiền mặt', kind: 'cash', initial: 0, updatedAt: 1 },
  ]
  for (const [parent, subs] of Object.entries(CHI)) {
    const id = categoryIdFor('chi', parent)
    out.push({ t: 'cat', id, name: parent, type: 'chi', updatedAt: 1 })
    for (const s of subs)
      out.push({ t: 'cat', id: categoryIdFor('chi', s, parent), name: s, type: 'chi', parentId: id, updatedAt: 1 })
  }
  for (const n of THU) out.push({ t: 'cat', id: categoryIdFor('thu', n), name: n, type: 'thu', updatedAt: 1 })
  for (const type of ['thu', 'chi'] as const)
    out.push({ t: 'cat', id: categoryIdFor(type, 'Điều chỉnh số dư'), name: 'Điều chỉnh số dư', type, excluded: true, updatedAt: 1 })
  return out
}

const ICONS: [RegExp, string][] = [
  [/chuyen khoan|ngan hang/, '🏦'], [/dieu chinh/, '⚖️'], [/an uong|an tiem|an sang|an trua|an toi/, '🍜'], [/cafe|ca phe/, '☕'],
  [/cho\/|sieu thi/, '🛒'], [/xang|nhien lieu|dau/, '⛽'], [/may thi cong|may xuc/, '🚜'], [/vat tu/, '🧱'], [/nhan cong/, '👷'],
  [/van chuyen/, '🚚'], [/cong viec|cong trinh/, '🏗️'], [/dien thoai/, '📱'], [/dien/, '💡'], [/nuoc/, '🚰'], [/internet/, '🌐'], [/gas/, '🔥'],
  [/dich vu/, '🧾'], [/di lai|xe/, '🚗'], [/con cai|sua/, '🧒'], [/hoc|sach|phat trien/, '📚'], [/trang phuc|quan ao/, '👕'],
  [/hieu|cuoi|ma chay|tang|bieu/, '🎁'], [/suc khoe|kham|thuoc/, '💊'], [/nha/, '🏠'], [/huong thu|giai tri|du lich/, '🎬'],
  [/luong/, '💼'], [/thuong/, '🏅'], [/lai/, '📈'], [/cho vay|di vay|tra no|thu no/, '🤝'],
]
export const iconOf = (name: string) => ICONS.find(([re]) => re.test(norm(name)))?.[1] ?? '🏷️'
