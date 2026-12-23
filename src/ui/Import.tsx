import { useMemo, useRef, useState } from 'react'
import type { Sheet } from '../lib/excel'
import { planImport } from '../lib/importer'
import { all, apply } from '../lib/store'
import { money, viDate } from '../lib/util'
import { attempt, Dialog, toast } from './common'
import type { P } from './Pages'

export function Import({ v, go }: P) {
  const [sheets, setSheets] = useState<Sheet[]>([]), [skipped, setSkipped] = useState<string[]>([])
  const [on, setOn] = useState<Record<number, boolean>>({}), [target, setTarget] = useState<Record<number, string>>({})
  const [mirror, setMirror] = useState(false), [restore, setRestore] = useState(false)
  const [busy, setBusy] = useState(false), [over, setOver] = useState(false), [done, setDone] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  async function read(files: FileList | null) {
    if (!files?.length) return
    setBusy(true); setDone(null)
    const ok: Sheet[] = [], bad: string[] = []
    try {
      const { parseWorkbook } = await import('../lib/excel')
      for (const f of files) {
        try {
          const r = parseWorkbook(await f.arrayBuffer(), f.name)
          ok.push(...r.sheets); bad.push(...r.skipped)
          if (!r.sheets.length && !r.skipped.length) bad.push(f.name + ' (file trống)')
        } catch (e) { console.error(e); bad.push(f.name + ' (không mở được, có thể file hỏng hoặc có mật khẩu)') }
      }
    } catch { toast('Không tải được bộ đọc Excel. Kiểm tra mạng rồi thử lại.', { bad: true }) }
    setSheets(ok); setSkipped(bad); setOn({}); setTarget({}); setBusy(false)
    if (input.current) input.current.value = ''
  }
  const chosen = useMemo(() => sheets.map((s, i) => ({ s, i })).filter(({ i }) => on[i] !== false), [sheets, on])
  const plan = useMemo(() => sheets.length ? planImport(chosen.map((c) => c.s), all(), { mirror, restore, target: Object.fromEntries(chosen.map((c, k) => [k, target[c.i] ?? ''])) }) : null, [v, chosen, mirror, restore, target, sheets]) // eslint-disable-line
  const res = new Map(chosen.map((c, k) => [c.i, plan!.results[k]]))
  const sum = (k: 'added' | 'removed' | 'wasDeleted' | 'existing') => plan?.results.reduce((n, r) => n + r[k], 0) ?? 0

  async function commit() {
    if (!plan) return
    if (sum('removed') && !confirm(`Sẽ xoá ${sum('removed')} giao dịch không còn trong file. Tiếp tục?`)) return
    setBusy(true)
    if (await attempt(apply(plan.changes))) {
      setDone(`Đã nhập ${sum('added')} giao dịch mới${sum('removed') ? `, xoá ${sum('removed')} giao dịch không còn trong file` : ''}${sum('existing') ? `, bỏ qua ${sum('existing')} giao dịch đã có` : ''}.`)
      setSheets([]); setSkipped([])
    }
    setBusy(false)
  }

  return (
    <>
      <section className={'drop' + (over ? ' over' : '')} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void read(e.dataTransfer.files) }}>
        <h2>Chọn file Excel xuất từ Sổ Thu Chi MISA</h2>
        <p className="muted">Chọn được nhiều file một lúc (.xlsx, .xls, .csv). Mỗi sheet là một tài khoản. App cho xem trước rồi mới ghi, và không nhập trùng khi bạn đưa lại file cũ.</p>
        <input ref={input} type="file" id="file" multiple accept=".xlsx,.xls,.csv" onChange={(e) => void read(e.target.files)} />
        <button className="primary" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Đang xử lý…' : 'Chọn file'}</button>
      </section>
      {done && <section className="card ok"><h2>{done}</h2><div className="row"><button className="primary" onClick={() => go('so')}>Xem sổ giao dịch</button><button onClick={() => go('baocao')}>Xem báo cáo</button></div></section>}
      {!!skipped.length && <section className="card warn"><h2>Bỏ qua {skipped.length} mục không nhận ra</h2>
        <p>Bảng cần có dòng tiêu đề với cột <b>Ngày</b> và cột <b>Số tiền thu</b>, <b>Số tiền chi</b> (hoặc <b>Số tiền</b> kèm <b>Loại</b>).</p><ul>{skipped.map((s) => <li key={s}>{s}</li>)}</ul></section>}
      {plan && !!sheets.length && <>
        <h2>Xem trước</h2>
        {sheets.map((s, i) => {
          const r = res.get(i)
          const bad = r?.appBalance !== undefined && Math.abs(r.appBalance - r.closing!) >= 0.5
          return (
            <section className="card sheet" key={i}>
              <label className="check"><input type="checkbox" checked={on[i] !== false} onChange={(e) => setOn({ ...on, [i]: e.target.checked })} /><b>{s.account}</b></label>
              <small className="muted">{s.file}{s.from && s.to ? ` · ${viDate(s.from)} – ${viDate(s.to)}` : ''}</small>
              {r && <>
                <label>Nhập vào tài khoản<select value={target[i] ?? ''} onChange={(e) => setTarget({ ...target, [i]: e.target.value })}>
                  <option value="">{target[i] ? 'Tự động theo tên sheet' : r.isNew ? `Tạo mới “${r.account}”` : `${r.account} (đã có)`}</option>{v.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
                <dl><div><dt>Thêm mới</dt><dd>{r.added}</dd></div><div><dt>Đã có</dt><dd>{r.existing}</dd></div>
                  {r.removed > 0 && <div><dt>Xoá</dt><dd className="neg">{r.removed}</dd></div>}
                  <div><dt>Tổng thu trong file</dt><dd>{money(r.thu)}</dd></div><div><dt>Tổng chi trong file</dt><dd>{money(r.chi)}</dd></div>
                  {r.closing !== undefined && <><div><dt>Số dư cuối theo file</dt><dd>{money(r.closing)}</dd></div>
                    <div><dt>Số dư trong app sau nhập</dt><dd>{money(r.appBalance!)} {bad ? <span className="neg">⚠ lệch {money(r.appBalance! - r.closing)}</span> : <span className="good">✓ khớp</span>}</dd></div></>}</dl>
                {r.wasDeleted > 0 && <p className="note">{r.wasDeleted} giao dịch bạn đã xoá trong app nên không nhập lại.</p>}
                {r.suspects > 0 && <p className="note">⚠ {r.suspects} giao dịch giống khoản đã ghi tay trong app (cùng ngày, cùng số tiền). Kiểm tra để tránh ghi hai lần.</p>}
              </>}
              {s.warnings.map((w) => <p className="note" key={w}>⚠ {w}</p>)}
            </section>)
        })}
        <section className="card">
          <label className="check"><input type="checkbox" checked={mirror} onChange={(e) => setMirror(e.target.checked)} /><span>Làm cho khớp hẳn với file<small>Dùng khi bạn đã sửa hoặc xoá giao dịch bên MISA. Giao dịch nhập từ lần trước mà file mới không còn sẽ bị xoá. Khoản ghi tay trong app vẫn giữ.</small></span></label>
          {(sum('wasDeleted') > 0 || restore) && <label className="check"><input type="checkbox" checked={restore} onChange={(e) => setRestore(e.target.checked)} /><span>Nhập lại cả những giao dịch đã xoá trong app</span></label>}
        </section>
        <div className="sticky"><button onClick={() => { setSheets([]); setSkipped([]) }}>Huỷ</button>
          <button className="primary" disabled={busy || !plan.changes.length} onClick={() => void commit()}>{plan.changes.length ? `Nhập ${sum('added')} giao dịch` : 'Không có gì mới để nhập'}</button></div>
      </>}
      {busy && <Dialog title="Đang xử lý" onClose={() => {}}><p>Vui lòng chờ, đừng đóng trang.</p></Dialog>}
    </>
  )
}
