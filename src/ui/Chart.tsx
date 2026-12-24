import { useState } from 'react'
import type { Group } from '../lib/calc'
import { money, shortMoney } from '../lib/util'

const nice = (m: number) => { const p = 10 ** Math.floor(Math.log10(m || 1)); return [1, 2, 2.5, 5, 10].map((k) => k * p).find((x) => x >= m)! }
const bar = (x: number, w: number, y: number, base: number) => {
  const h = base - y, r = Math.min(4, h, w / 2)
  return h <= 0 ? '' : `M${x},${base}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${base}Z`
}

/** Cột ghép thu – chi theo tháng hoặc quý. */
export function ThuChiChart({ data }: { data: Group[] }) {
  const [hi, setHi] = useState<number | null>(null)
  const W = 640, H = 220, L = 52, B = 24, T = 10
  const max = nice(Math.max(1, ...data.flatMap((d) => [d.thu, d.chi])))
  const y = (n: number) => T + (H - T - B) * (1 - n / max)
  const step = (W - L) / Math.max(1, data.length), bw = Math.min(20, Math.max(2, step * 0.32))
  const every = Math.ceil(data.length / 12)
  const h = hi === null ? undefined : data[hi]
  return (
    <figure className="chart">
      <figcaption className="legend"><span><i className="k-thu" />Thu</span><span><i className="k-chi" />Chi</span></figcaption>
      <div className="plot" onPointerLeave={() => setHi(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Biểu đồ thu chi theo thời gian, số liệu ở bảng bên dưới">
          {[0, 0.5, 1].map((k) => <g key={k}>
            <line x1={L} x2={W} y1={y(max * k)} y2={y(max * k)} className="grid" />
            <text x={L - 6} y={y(max * k) + 4} textAnchor="end">{shortMoney(max * k)}</text>
          </g>)}
          {data.map((d, i) => {
            const c = L + step * (i + 0.5)
            return <g key={d.key}>
              {hi === i && <rect x={c - step / 2} y={T} width={step} height={H - T - B} className="hover" />}
              <path d={bar(c - bw - 1, bw, y(d.thu), y(0))} className="k-thu" />
              <path d={bar(c + 1, bw, y(d.chi), y(0))} className="k-chi" />
              {i % every === 0 && <text x={c} y={H - 7} textAnchor="middle">{d.key.includes('Q') ? 'Q' + d.name.slice(4, 6) + d.name.slice(-2) : data.length > 12 ? d.name.slice(0, 3) + d.name.slice(5) : d.name.slice(0, 2)}</text>}
              <rect x={c - step / 2} y={0} width={step} height={H} fill="transparent" onPointerEnter={() => setHi(i)} onPointerDown={() => setHi(i)} />
            </g>
          })}
        </svg>
        {h && <div className="tip" style={{ left: `clamp(0px, calc(${((L + step * (hi! + 0.5)) / W) * 100}% - 80px), calc(100% - 170px))` }}>
          <b>{h.key.includes('Q') ? h.name : 'Tháng ' + h.name}</b><span><i className="k-thu" />Thu <em>{money(h.thu)}</em></span><span><i className="k-chi" />Chi <em>{money(h.chi)}</em></span>
          <span>Chênh lệch <em>{money(h.thu - h.chi)}</em></span></div>}
      </div>
    </figure>
  )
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
