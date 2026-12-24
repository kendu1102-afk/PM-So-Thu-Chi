import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { initCloud } from './lib/cloud'
import { open, useView } from './lib/store'
import { Toasts } from './ui/common'
import { Icon, type IconName } from './ui/Icons'
import { Import } from './ui/Import'
import { Accounts, Budgets, Categories, FEATURES, Features, Home, Ledger, More, ReportHome, Reports, reportTitle } from './ui/Pages'
import { DebtPage, RulesPage, TemplatesPage, useAutoRules } from './ui/Plans'
import { Settings, useSyncLabel } from './ui/Settings'
import { TxForm, type Draft } from './ui/TxForm'
import './style.css'

const MAIN: [string, string, IconName][] = [['', 'Tổng quan', 'home'], ['taikhoan', 'Tài khoản', 'wallet'], ['baocao', 'Báo cáo', 'pie'], ['khac', 'Khác', 'grid']]
const ALL: [string, string, IconName][] = [...MAIN, ['tinhnang', 'Tất cả tính năng', 'grid'], ...FEATURES.flatMap(([, x]) => x)]
const SIDE = ['so', 'hangmuc', 'hanmuc', 'dinhky', 'mau', 'vayno', 'tietkiem', 'nhap', 'caidat', 'tinhnang']

function App() {
  const v = useView()
  const [hash, setHash] = useState(location.hash.slice(1))
  const [draft, setDraft] = useState<Draft | null>(null)
  const [cls, label] = useSyncLabel()
  useAutoRules(v)
  useEffect(() => { const f = () => { setHash(location.hash.slice(1)); scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  const go = (p: string) => { location.hash = p }
  const [page, arg] = hash.split('/')
  const p = { v, edit: setDraft, go }
  const at = hash.startsWith('baocao/') && reportTitle(arg) ? 'baocao' : page
  const tab = MAIN.some(([k]) => k === at) ? at : at === 'tietkiem' ? 'taikhoan' : 'khac'
  const root = MAIN.some(([k]) => k === page) && !arg || page === 'tietkiem'
  const title = (page === 'baocao' && reportTitle(arg)) || (page === 'so' && v.acc.get(arg ?? '')?.name) || ALL.find(([k]) => k === page)?.[1] || 'Tổng quan'
  const link = ([k, n, i]: [string, string, IconName]) => <a key={k} href={'#' + k} aria-current={hash === k || (k === tab && root) ? 'page' : undefined}><Icon n={i} />{n}</a>
  const add = () => setDraft({ accountId: page === 'so' && arg ? arg : undefined })
  const tabLink = ([k, n, i]: [string, string, IconName], rec: boolean) => <a key={k} href={'#' + k} aria-current={!rec && tab === k ? 'page' : undefined}><Icon n={i} />{n}</a>
  const bar = (rec: boolean) => <nav className="bottom" aria-label="Chính" onClick={rec ? (e) => (e.target as Element).closest('a') && setDraft(null) : undefined}>{MAIN.slice(0, 2).map((x) => tabLink(x, rec))}
    <button type="button" onClick={rec ? undefined : add} aria-current={rec ? 'page' : undefined}><span><Icon n="plus" size={24} /></span>Ghi chép</button>{MAIN.slice(2).map((x) => tabLink(x, rec))}</nav>
  return (
    <div className="app">
      <nav className="side" aria-label="Chính"><a className="brand" href="#">Sổ Thu Chi</a>
        <button className="primary block" onClick={add}>+ Ghi chép</button>
        {MAIN.slice(0, 3).map(link)}{SIDE.map((k) => link(ALL.find(([x]) => x === k)!))}</nav>
      <main className={page === '' ? 'home' : undefined}>
        <header className={'top' + (root ? ' root' : '')}>{!root && <button className="icon plain" onClick={() => (history.length > 1 ? history.back() : go(tab))} aria-label="Quay lại"><Icon n="back" /></button>}<h1>{title}</h1>
          <a href="#caidat" className="sync" title={label}><span className={'dot ' + cls} /><span>{label}</span></a></header>
        {page === 'so' ? <Ledger key={arg ?? ''} {...p} preset={arg} /> : page === 'baocao' ? (reportTitle(arg) ? <Reports key={arg} {...p} view={arg} /> : <ReportHome {...p} />) : page === 'taikhoan' ? <Accounts {...p} />
          : page === 'dinhky' ? <RulesPage {...p} /> : page === 'vayno' ? <DebtPage {...p} /> : page === 'tietkiem' ? <Accounts {...p} saving /> : page === 'mau' ? <TemplatesPage {...p} />
          : page === 'nhap' ? <Import {...p} /> : page === 'hanmuc' ? <Budgets {...p} full /> : page === 'hangmuc' ? <Categories {...p} /> : page === 'caidat' ? <Settings {...p} />
            : page === 'khac' ? <More /> : page === 'tinhnang' ? <Features /> : <Home {...p} />}
      </main>
      {bar(false)}
      {draft && <TxForm key={draft.id ?? 'moi'} nav={bar(true)} onCopy={setDraft} v={v} draft={Object.fromEntries(Object.entries(draft).filter(([, x]) => x !== undefined))} onClose={() => setDraft(null)} go={go} />}
      <Toasts />
    </div>
  )
}

const root = createRoot(document.getElementById('root')!)
open().then(() => {
  root.render(<StrictMode><App /></StrictMode>)
  void initCloud()
  if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js')
}, (e) => root.render(<p style={{ padding: 24 }}>Trình duyệt không cho app lưu dữ liệu (có thể do chế độ ẩn danh). Hãy mở bằng cửa sổ thường. Chi tiết: {String(e)}</p>))
