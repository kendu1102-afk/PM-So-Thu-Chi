import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { catName, groupBy, statement, type View } from '../lib/calc'
import { money, today, viDate } from '../lib/util'
import { Dialog, inPeriod, periodName, type Period } from './common'

/**
 * Bản in dùng chính chức năng in của trình duyệt ("Lưu dưới dạng PDF"),
 * nên giữ đúng dấu tiếng Việt mà không cần thư viện PDF.
 */
export function PrintDialog({ v, p, acc, onClose }: { v: View; p: Period; acc?: string; onClose: () => void }) {
  const [title, setTitle] = useState('BÁO CÁO THU CHI'), [detail, setDetail] = useState(true), [sign, setSign] = useState(true), [go, setGo] = useState(false)
  useEffect(() => {
    if (!go) return
    const old = document.title
    document.title = `Bao_cao_thu_chi_${today()}` // tên file PDF gợi ý
    const done = () => { document.title = old; setGo(false) }
    addEventListener('afterprint', done, { once: true })
    const t = setTimeout(() => window.print(), 50)
    return () => { clearTimeout(t); removeEventListener('afterprint', done); document.title = old }
  }, [go])
  const n = v.txs.filter((t) => inPeriod(p, t.date) && (!acc || t.accountId === acc || t.toAccountId === acc)).length
  return <>
    <Dialog title="In hoặc lưu PDF" onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); setGo(true) }}>
      <p>{periodName(p)} · {acc ? v.acc.get(acc)?.name : 'Mọi tài khoản'} · {n} giao dịch</p>
      <label>Tiêu đề<input value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={detail} onChange={(e) => setDetail(e.target.checked)} />Kèm bảng chi tiết từng giao dịch</label>
      <label className="check"><input type="checkbox" checked={sign} onChange={(e) => setSign(e.target.checked)} />Kèm chỗ ký tên</label>
      <p className="muted">Ở cửa sổ in, chọn máy in “Lưu dưới dạng PDF” để tạo file.</p>
      <footer><button className="primary">Mở bản in</button></footer></form></Dialog>
    {go && createPortal(<Sheet v={v} p={p} acc={acc} title={title} detail={detail} sign={sign} />, document.body)}
  </>
}

function Sheet({ v, p, acc, title, detail, sign }: { v: View; p: Period; acc?: string; title: string; detail: boolean; sign: boolean }) {
  const s = statement(v, p.from, p.to, acc)
  const groups = groupBy(v, s.rows.map((r) => r.tx), 'cat')
  const m = (n: number) => (n ? money(n) : '')
  const range = p.mode === 'all' ? (s.rows.length ? [s.rows[0].tx.date, s.rows[s.rows.length - 1].tx.date] : []) : [p.from, p.to]
  return (
    <div className="print">
      <h1>{title}</h1>
      <p className="c">{range.length ? `Từ ngày ${viDate(range[0])} đến ngày ${viDate(range[1])}` : periodName(p)}</p>
      <p className="c">Tài khoản: {acc ? v.acc.get(acc)?.name : 'Tất cả'} · Đơn vị tính: đồng</p>
      <h2>1. Tổng hợp</h2>
      <table><tbody>
        <tr><td>Số dư đầu kỳ</td><td className="n">{money(s.opening)}</td></tr><tr><td>Tổng thu trong kỳ</td><td className="n">{money(s.thu)}</td></tr>
        <tr><td>Tổng chi trong kỳ</td><td className="n">{money(s.chi)}</td></tr><tr className="foot"><td>Số dư cuối kỳ (đầu kỳ + thu − chi)</td><td className="n">{money(s.closing)}</td></tr></tbody></table>
      {(s.otherThu > 0 || s.otherChi > 0) && <p>Trong đó chuyển khoản nội bộ và điều chỉnh số dư: thu {money(s.otherThu)}, chi {money(s.otherChi)}. Các khoản này không có trong mục 2.</p>}
      <h2>2. Theo hạng mục</h2>
      <table><thead><tr><th>Hạng mục</th><th>Số giao dịch</th><th>Thu</th><th>Chi</th></tr></thead><tbody>
        {groups.flatMap((g) => [<tr key={g.key} className="b"><td>{g.name}</td><td className="n">{g.n}</td><td className="n">{m(g.thu)}</td><td className="n">{m(g.chi)}</td></tr>,
          ...(g.children ?? []).map((c) => <tr key={g.key + c.key}><td className="in">{c.name}</td><td className="n">{c.n}</td><td className="n">{m(c.thu)}</td><td className="n">{m(c.chi)}</td></tr>)])}
        <tr className="foot"><td>Cộng</td><td className="n">{groups.reduce((n, g) => n + g.n, 0)}</td><td className="n">{money(groups.reduce((n, g) => n + g.thu, 0))}</td><td className="n">{money(groups.reduce((n, g) => n + g.chi, 0))}</td></tr></tbody></table>
      {detail && <><h2>3. Chi tiết giao dịch</h2>
        <table className="d"><thead><tr><th>STT</th><th>Ngày</th><th>Diễn giải</th><th>Hạng mục</th><th>Đối tượng / Công trình</th>{!acc && <th>Tài khoản</th>}<th>Thu</th><th>Chi</th></tr></thead><tbody>
          {s.rows.map(({ tx: t, thu, chi }, i) => <tr key={t.id}><td className="n">{i + 1}</td><td>{viDate(t.date)}</td><td>{t.note}</td>
            <td>{t.type === 'ck' ? `Chuyển khoản ${t.accountId === acc ? 'đến ' + (v.acc.get(t.toAccountId!)?.name ?? '?') : 'từ ' + (v.acc.get(t.accountId)?.name ?? '?')}` : catName(v, t.categoryId)}</td>
            <td>{[t.payee, t.event].filter(Boolean).join(' / ')}</td>{!acc && <td>{v.acc.get(t.accountId)?.name}</td>}<td className="n">{m(thu)}</td><td className="n">{m(chi)}</td></tr>)}
          <tr className="foot"><td colSpan={acc ? 5 : 6}>Cộng</td><td className="n">{money(s.thu)}</td><td className="n">{money(s.chi)}</td></tr></tbody></table></>}
      {sign && <div className="signs"><div><b>Người lập</b><i>(Ký, ghi rõ họ tên)</i></div><div><span>Ngày … tháng … năm ……</span><b>Người kiểm tra</b><i>(Ký, ghi rõ họ tên)</i></div></div>}
    </div>
  )
}
