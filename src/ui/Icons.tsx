import { iconOf } from '../lib/defaults'
import { norm } from '../lib/util'

const P = {
  home: 'M3 11.5 12 4l9 7.5M5.5 10v10h13V10M10 20v-6h4v6', wallet: 'M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zm0 0V6a2 2 0 0 1 2-2h10v3|M20 11.5h-4.5a2 2 0 0 0 0 4H20',
  plus: 'M12 5v14M5 12h14', chart: 'M4 4v16h16|M7.500 15l4-5 3 3 4.500-6', grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', close: 'M6 6l12 12M18 6 6 18', back: 'M20 12H5M11 5l-7 7 7 7',
  history: 'M4 5v5h5M4.6 10A8 8 0 1 1 4 13|M12 8v5l3 2', cal: 'M5 6h14v14H5zM5 10h14M9 3.5V7M15 3.5V7', check: 'M5 12.500l4.500 4.500L19.500 7', edit: 'M4.500 19.500l1-4.500L16 4.500l3.500 3.500L9 18.500zM13.500 7l3.500 3.500', pie: 'M11 4.500a8 8 0 1 0 8.500 8.500H11zM14.500 3.500v6h6a6 6 0 0 0-6-6', copy: 'M9 9h11v11H9zM15 9V4H4v11h5', list: 'M4 5h5v5H4zM4 14h5v5H4z|M13 6h7M13 9.500h5M13 15h7M13 18.500h5', note: 'M5 6h14M5 10.5h14M5 15h9', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6', eyeoff: 'M4 4l16 16M9.5 6A9 9 0 0 1 12 5.5c6 0 9.500 6.500 9.500 6.500a17 17 0 0 1-3 3.700M6 7.700A17 17 0 0 0 2.500 12S6 18.500 12 18.500a9 9 0 0 0 3.800-.8',
  sync: 'M20 11a8 8 0 0 0-14.500-3.500L4 9M4 4.500V9h4.500M4 13a8 8 0 0 0 14.500 3.500L20 15M20 19.500V15h-4.500', bell: 'M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15zM10 20.500h4', dots: 'M12 5.500v.01M12 12v.01M12 18.500v.01',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4.500 20.500c0-4 3.300-6 7.500-6s7.500 2 7.500 6', trip: 'M12 21s-7-6-7-11.500a7 7 0 0 1 14 0C19 15 12 21 12 21z|M12 7a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5',
  spend: 'M4 20V9M4 9 1.800 11.500M4 9l2.200 2.500|M10 20v-5M15 20V11M20 20V6', income: 'M4 6v11M4 17l-2.200-2.500M4 17l2.200-2.500|M10 20v-5M15 20V11M20 20V6', debt: 'M4 8h14M14.500 4.500 18 8l-3.500 3.500|M20 16H6M9.500 12.500 6 16l3.500 3.500',
  repeat: 'M5 11V9a3 3 0 0 1 3-3h11M16 3l3 3-3 3|M19 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3', save: 'M4 9l8-5 8 5zM6 9v8M18 9v8M4 20h16|M10 12v5M14 12v5', tpl: 'M7 4h10v16H7z|M10 8.500h4M10 12h4M10 15.500h2', excel: 'M12 4v11M7.500 10.500 12 15l4.500-4.500|M4.500 19.500h15',
  target: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17|M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 12v.01', tag: 'M4 4h8l8 8-8 8-8-8zM8 8v.01', print: 'M7 9V4h10v5M7 17H4V9h16v8h-3|M7 14h10v6H7z', search: 'M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13M15.500 15.500 20 20',
} as const
export type IconName = keyof typeof P
export const Icon = ({ n, size = 24 }: { n: IconName; size?: number }) =>
  <svg className="i" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={n === 'dots' ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[n].split('|').map((d, i) => <path key={i} d={d} className={i ? 'a' : undefined} />)}</svg>

const TINTS = ['#fde7c7', '#ffdcdc', '#d3f1e4', '#e5dcfb', '#cfeafd', '#ffe1cf', '#e2efc9', '#fbd9ec']
/** Biểu tượng hạng mục: ô vuông bo góc, màu cố định theo tên. */
export function CatIcon({ name, parent, big }: { name: string; parent?: string; big?: boolean }) {
  const own = iconOf(name), s = norm(name)
  let h = 0
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return <span className={'ic' + (big ? ' big' : '')} style={{ background: TINTS[h % TINTS.length] }}>{own === '🏷️' && parent ? iconOf(parent) : own}</span>
}
