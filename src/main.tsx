import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { initCloud } from './lib/cloud'
import { open, useView } from './lib/store'
import { Toasts } from './ui/common'
import { Import } from './ui/Import'
import { Accounts, Budgets, Categories, Home, Ledger, Reports } from './ui/Pages'
import { DebtPage, RulesPage, SavingsPage, TemplatesPage, useAutoRules } from './ui/Plans'
import { Settings, useSyncLabel } from './ui/Settings'
import { TxForm, type Draft } from './ui/TxForm'
import './style.css'

const NAV = [
  ['', 'Tổng quan', '🏠'], ['so', 'Giao dịch', '📒'], ['baocao', 'Báo cáo', '📊'], ['taikhoan', 'Tài khoản', '👛'],
  ['dinhky', 'Thu chi định kỳ', '🔁'], ['vayno', 'Vay nợ', '🤝'], ['tietkiem', 'Sổ tiết kiệm', '🐷'],
  ['mau', 'Mẫu ghi chép', '📝'], ['nhap', 'Nhập Excel', '📥'], ['hanmuc', 'Hạn mức chi', '🎯'], ['hangmuc', 'Hạng mục', '🏷️'], ['caidat', 'Đồng bộ và sao lưu', '⚙️'],
] as const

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
  const more = page === 'khac' || !NAV.slice(0, 3).some(([k]) => k === page)
  const title = NAV.find(([k]) => k === page)?.[1] ?? 'Khác'
  return (
    <div className="app">
      <nav className="side" aria-label="Chính"><a className="brand" href="#">Sổ Thu Chi</a>
        {NAV.map(([k, n, i]) => <a key={k} href={'#' + k} aria-current={page === k ? 'page' : undefined}><span>{i}</span>{n}</a>)}</nav>
      <main>
        <header className="top"><h1>{title}</h1><a href="#caidat" className="sync"><span className={'dot ' + cls} />{label}</a>
          <button className="primary add-d" onClick={() => setDraft({ accountId: page === 'so' && arg ? arg : undefined })}>Ghi giao dịch</button></header>
        {page === 'so' ? <Ledger key={arg ?? ''} {...p} preset={arg} /> : page === 'baocao' ? <Reports {...p} /> : page === 'taikhoan' ? <Accounts {...p} />
          : page === 'dinhky' ? <RulesPage {...p} /> : page === 'vayno' ? <DebtPage {...p} /> : page === 'tietkiem' ? <SavingsPage {...p} /> : page === 'mau' ? <TemplatesPage {...p} />
          : page === 'nhap' ? <Import {...p} /> : page === 'hanmuc' ? <Budgets {...p} full /> : page === 'hangmuc' ? <Categories {...p} /> : page === 'caidat' ? <Settings {...p} />
            : page === 'khac' ? <section className="card menu">{NAV.slice(3).map(([k, n, i]) => <a key={k} href={'#' + k}><span>{i}</span>{n}</a>)}</section> : <Home {...p} />}
      </main>
      <nav className="bottom" aria-label="Chính">
        {NAV.slice(0, 2).map(([k, n, i]) => <a key={k} href={'#' + k} aria-current={page === k ? 'page' : undefined}><span>{i}</span>{n}</a>)}
        <button onClick={() => setDraft({})} aria-label="Ghi giao dịch">+</button>
        <a href="#baocao" aria-current={page === 'baocao' ? 'page' : undefined}><span>📊</span>Báo cáo</a>
        <a href="#khac" aria-current={more ? 'page' : undefined}><span>☰</span>Khác</a>
      </nav>
      {draft && <TxForm key={draft.id ?? 'moi'} onCopy={setDraft} v={v} draft={Object.fromEntries(Object.entries(draft).filter(([, x]) => x !== undefined))} onClose={() => setDraft(null)} />}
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
