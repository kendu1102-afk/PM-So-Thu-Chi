import { useRef, useState } from 'react'
import { signIn, signOut, switchOwner, useCloud } from '../lib/cloud'
import { all, merge, useDirtyCount } from '../lib/store'
import type { Rec } from '../lib/types'
import { money, today } from '../lib/util'
import { attempt, download, toast } from './common'
import type { P } from './Pages'

export function useSyncLabel(): [string, string] {
  const c = useCloud(), n = useDirtyCount()
  if (!c.configured) return ['off', 'Chưa bật đồng bộ']
  if (!c.user) return ['off', 'Chưa đăng nhập']
  if (c.conflict) return ['bad', 'Cần chọn sổ']
  if (c.status === 'error') return ['bad', 'Lỗi đồng bộ']
  if (c.status === 'offline') return ['wait', n ? `Chờ mạng (${money(n)})` : 'Ngoại tuyến']
  if (c.status === 'synced' && !n) return ['ok', 'Đã đồng bộ']
  return ['wait', n ? `Đang gửi ${money(n)}…` : 'Đang kết nối…']
}

export function Settings({ v }: P) {
  const c = useCloud(), [cls, label] = useSyncLabel()
  const [busy, setBusy] = useState(false), file = useRef<HTMLInputElement>(null)
  const xlsx = async () => {
    setBusy(true)
    try {
      const m = await import('../lib/excel')
      const last = v.txs[0]?.date ?? today(), first = v.txs[v.txs.length - 1]?.date ?? today()
      download(m.exportWorkbook(v, first, last > today() ? last : today()) as BlobPart, m.exportName(), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    } catch (e) { toast('Không xuất được: ' + (e as Error).message, { bad: true }) }
    setBusy(false)
  }
  const restore = async (f?: File) => {
    if (!f) return
    try {
      const d = JSON.parse(await f.text())
      const ok = (r: Rec) => r && typeof r.id === 'string' && typeof r.updatedAt === 'number' && ['acc', 'cat', 'tx', 'bud', 'rule', 'due', 'tpl'].includes(r.t)
      if (d.app !== 'so-thu-chi' || !Array.isArray(d.records) || !d.records.every(ok)) throw new Error('không phải file sao lưu của app này')
      await attempt(merge(d.records, false).then((n) => toast(`Đã khôi phục ${money(n)} mục.`)))
    } catch (e) { toast('Không đọc được file: ' + (e as Error).message, { bad: true }) }
    if (file.current) file.current.value = ''
  }
  return (
    <>
      <section className="card"><h2>Đồng bộ qua tài khoản Google</h2>
        {!c.configured ? <p>Chức năng đồng bộ chưa được cấu hình. Làm theo <a href="https://github.com/kendu1102-afk/PM-So-Thu-Chi/blob/main/docs/CAI-DAT-DONG-BO.md" target="_blank" rel="noreferrer">hướng dẫn cài đặt</a> một lần, sau đó máy nào đăng nhập cũng dùng được. Hiện dữ liệu chỉ nằm trên máy này.</p>
          : !c.user ? <><p>Đăng nhập để dùng chung một sổ trên điện thoại và máy tính.</p><button className="primary" onClick={() => void signIn()}>Đăng nhập bằng Google</button></>
            : c.conflict ? <><p><b>Máy này đang giữ sổ của một tài khoản Google khác.</b> Để không trộn hai sổ, app đã tạm dừng đồng bộ.</p>
              <div className="row"><button onClick={() => void signOut()}>Đăng xuất, giữ sổ hiện tại</button>
                <button className="danger" onClick={() => { if (confirm(`Xoá sổ hiện có trên máy này và tải sổ của ${c.user!.email}?\nPhần chưa đồng bộ của sổ cũ sẽ mất.`)) void attempt(switchOwner()) }}>Dùng sổ của {c.user.email}</button></div></>
              : <><p>{c.user.email}</p><p><span className={'dot ' + cls} /> {label}</p><button onClick={() => void signOut()}>Đăng xuất</button></>}
        {c.msg && <p className="err" role="alert">{c.msg}</p>}
      </section>
      <section className="card"><h2>Xuất và sao lưu</h2>
        <p className="muted">File Excel có bố cục như bảng kê của MISA, mỗi tài khoản một sheet. File sao lưu dùng để khôi phục toàn bộ sổ.</p>
        <div className="row"><button disabled={busy || !v.accounts.length} onClick={() => void xlsx()}>Xuất Excel</button>
          <button onClick={() => download(JSON.stringify({ app: 'so-thu-chi', version: 1, records: [...all()] }), `sao-luu-so-thu-chi-${today()}.json`, 'application/json')}>Tải file sao lưu</button>
          <button onClick={() => file.current?.click()}>Khôi phục từ file sao lưu</button>
          <input ref={file} type="file" accept=".json" hidden onChange={(e) => void restore(e.target.files?.[0])} /></div>
      </section>
    </>
  )
}
