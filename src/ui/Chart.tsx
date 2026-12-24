import { useState } from 'react'
import type { Group } from '../lib/calc'
import { money, shortMoney } from '../lib/util'

const nice = (m: number) => { const p = 10 ** Math.floor(Math.log10(m || 1)); return [1, 2, 2.5, 5, 10].map((k) => k * p).find((x) => x >= m)! }
const bar = (x: number, w: number, y: number, base: number) => {
  const h = base - y, r = Math.min(4, h, w / 2)
  return h <= 0 ? '' : `M${x},${base}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${base}Z`
}

/** Thu vẽ lên trên, chi vẽ xuống dưới trục 0, theo tháng hoặc quý. */
export function ThuChiChart({ data }: { data: Group[] }) {
  const [hi, setHi] = useState<number | null>(null)
  const W = 640, H = 260, L = 76, B = 26, T = 10
  const top = Math.max(...data.map((d) => d.thu)), low = Math.max(...data.map((d) => d.chi)), step0 = nice(Math.max(1, top, low) / 3)
  const up = Math.max(1, Math.ceil(top / step0)), dn = Math.max(1, Math.ceil(low / step0))
  const y = (n: number) => T + ((H - T - B) * (up * step0 - n)) / ((up + dn) * step0)
  const step = (W - L) / Math.max(1, data.length), bw = Math.min(26, Math.max(2, step * 0.55))
  const every = Math.ceil(data.length / 12)
  const h = hi === null ? undefined : data[hi]
  return (
    <figure className="chart">
      <div className="plot" onPointerLeave={() => setHi(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Biểu đồ thu chi theo thời gian, số liệu ở bảng bên dưới">
          {Array.from({ length: up + dn + 1 }, (_, k) => (up - k) * step0).map((n) => <g key={n}>
            <line x1={L} x2={W} y1={y(n)} y2={y(n)} className={n ? 'grid' : 'grid axis'} /><text x={L - 6} y={y(n) + 4} textAnchor="end">{shortMoney(n)}</text></g>)}
          {data.map((d, i) => {
            const c = L + step * (i + 0.5)
            return <g key={d.key}>
              {hi === i && <rect x={c - step / 2} y={T} width={step} height={H - T - B} className="hover" />}
              <path d={bar(c - bw / 2, bw, y(d.thu), y(0))} className="k-thu" />
              <rect x={c - bw / 2} y={y(0)} width={bw} height={y(-d.chi) - y(0)} rx={Math.min(3, bw / 2)} className="k-chi" />
              {i % every === 0 && <text x={c} y={H - 7} textAnchor="middle">{d.key.includes('Q') ? 'Q' + d.name.slice(4, 6) + d.name.slice(-2) : data.length > 12 ? d.name.slice(0, 3) + d.name.slice(5) : +d.name.slice(0, 2)}</text>}
              <rect x={c - step / 2} y={0} width={step} height={H} fill="transparent" onPointerEnter={() => setHi(i)} onPointerDown={() => setHi(i)} />
            </g>
          })}
        </svg>
        {h && <div className="tip" style={{ left: `clamp(0px, calc(${((L + step * (hi! + 0.5)) / W) * 100}% - 80px), calc(100% - 170px))` }}>
          <b>{h.key.includes('Q') ? h.name : 'Tháng ' + h.name}</b><span><i className="k-thu" />Thu <em>{money(h.thu)}</em></span><span><i className="k-chi" />Chi <em>{money(h.chi)}</em></span>
          <span>Chênh lệch <em>{money(h.thu - h.chi)}</em></span></div>}
      </div>
      <figcaption className="legend"><span><i className="k-thu" />Thu</span><span><i className="k-chi" />Chi</span></figcaption>
    </figure>
  )
}

/** Cột chồng nhỏ cho 5 tháng gần nhất ở trang Báo cáo. */
export function MiniBars({ data }: { data: Group[] }) {
  const max = Math.max(1, ...data.map((d) => d.thu + d.chi))
  return <div className="minibars" role="img" aria-label={data.map((d) => `Tháng ${+d.key.slice(5)}: thu ${money(d.thu)}, chi ${money(d.chi)}`).join('; ')}>{data.map((d) =>
    <span key={d.key}><span className="bar"><i className="k-thu" style={{ height: `${(d.thu / max) * 100}%` }} /><i className="k-chi" style={{ height: `${(d.chi / max) * 100}%` }} /></span><small>{+d.key.slice(5)}</small></span>)}</div>
}

const COLORS = ['#f7b53c', '#e5484d', '#33b38c', '#9a7fe8', '#1ba5f2', '#f5793b']
/** Vành khuyên 5 hạng mục lớn nhất, phần còn lại gộp vào "Còn lại". */
export function Donut({ data, k }: { data: Group[]; k: 'thu' | 'chi' }) {
  const all = data.filter((d) => d[k] > 0).sort((a, b) => b[k] - a[k]), sum = all.reduce((n, d) => n + d[k], 0) || 1
  const list = (all.length > 6 ? [...all.slice(0, 5).map((d) => ({ name: d.name, n: d[k] })), { name: 'Còn lại', n: all.slice(5).reduce((n, d) => n + d[k], 0) }] : all.map((d) => ({ name: d.name, n: d[k] })))
  const C = 2 * Math.PI * 40
  let at = 0
  return <div className="donut"><svg viewBox="0 0 120 120" aria-hidden="true">{list.map((d, i) => { const len = (d.n / sum) * C, o = at; at += len
    return <circle key={d.name} cx="60" cy="60" r="40" fill="none" stroke={COLORS[i]} strokeWidth="24" strokeDasharray={`${Math.max(0.5, len - (list.length > 1 ? 1 : 0))} ${C}`} strokeDashoffset={-o} transform="rotate(-90 60 60)" />
  })}</svg>
    <ul>{list.map((d, i) => <li key={d.name}><i style={{ background: COLORS[i] }} /><span>{d.name}</span><b>{((d.n / sum) * 100).toFixed(1).replace('.', ',')}%</b></li>)}</ul></div>
}

/** Thanh ngang xếp hạng: tên, số tiền và tỷ lệ ghi trực tiếp nên không cần chú giải. */
export function RankBars({ data, k, icon, onPick }: { data: Group[]; k: 'thu' | 'chi'; icon?: (n: string) => string; onPick?: (g: Group) => void }) {
  const [open, setOpen] = useState<string | null>(null)
  const list = data.filter((d) => d[k] > 0).sort((a, b) => b[k] - a[k])
  const sum = list.reduce((n, d) => n + d[k], 0), max = list[0]?.[k] || 1
  const row = (d: Group, sub: boolean) => {
    const more = !sub && !!d.children?.some((c) => c[k] > 0)
    const body = <>
      <span className="nm">{!sub && icon ? icon(d.name) + ' ' : ''}{d.name}{more ? (open === d.key ? ' ▾' : ' ▸') : ''}</span>
      <span className="num">{money(d[k])}<small>{((d[k] / sum) * 100).toFixed(1).replace('.', ',')}%</small></span>
      <span className="track"><span className={'k-' + k} style={{ width: `${(d[k] / max) * 100}%` }} /></span>
    </>
    return more || onPick
      ? <button className={'rank' + (sub ? ' sub' : '')} onClick={() => (more ? setOpen(open === d.key ? null : d.key) : onPick?.(d))} aria-expanded={more ? open === d.key : undefined}>{body}</button>
      : <div className={'rank' + (sub ? ' sub' : '')}>{body}</div>
  }
  if (!list.length) return <p className="muted">Không có khoản {k} nào trong kỳ này.</p>
  return <div>{list.map((d) => <div key={d.key}>{row(d, false)}
    {open === d.key && d.children?.filter((c) => c[k] > 0).map((c) => <div key={c.key}>{row(c, true)}</div>)}</div>)}</div>
}
