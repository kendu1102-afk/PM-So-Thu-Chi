import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { deleteApp, initializeApp } from 'firebase/app'
import { connectFirestoreEmulator, doc, getDoc, getDocs, collection, initializeFirestore, serverTimestamp, setDoc, setLogLevel } from 'firebase/firestore'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import type { Tx } from '../src/lib/types'

/** Chạy với Firestore Emulator và firestore.rules thật: npm run test:sync */
const P = 'demo-so-thu-chi'
const apps: ReturnType<typeof initializeApp>[] = []
let k = 0
function client(uid?: string) {
  const app = initializeApp({ projectId: P, apiKey: 'x' }, 'app' + k++)
  apps.push(app)
  const db = initializeFirestore(app, {})
  connectFirestoreEmulator(db, '127.0.0.1', 8080, uid ? { mockUserToken: { sub: uid, user_id: uid } } : undefined)
  return db
}
async function device(name: string, uid: string) {
  vi.resetModules()
  const store = await import('../src/lib/store')
  const { startSync } = await import('../src/lib/sync')
  await store.open(name)
  const st = { status: '', msg: '' }
  const start = () => startSync(client(uid), uid, store, (s, m) => { st.status = s; st.msg = m ?? '' })
  return { store, st, start }
}
const until = async (f: () => boolean) => vi.waitFor(() => { if (!f()) throw new Error('chờ quá lâu') }, { timeout: 15000, interval: 50 })
const tx = (id: string, amount: number): Omit<Tx, 'updatedAt'> => ({ t: 'tx', id, type: 'chi', date: '2025-01-01', time: '08:00', amount, accountId: 'a' })
const amounts = (d: Awaited<ReturnType<typeof device>>) => Object.fromEntries(d.store.getView().txs.map((t) => [t.id, t.amount]))

beforeAll(async () => {
  setLogLevel('silent')
  const r = await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${P}:securityRules`, {
    method: 'PUT', body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: readFileSync('firestore.rules', 'utf8') }] } }),
  })
  if (!r.ok) throw new Error(await r.text())
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${P}/databases/(default)/documents`, { method: 'DELETE' })
})
afterAll(async () => { await Promise.all(apps.map((a) => deleteApp(a))) })

it('hai máy cùng tài khoản: thêm, sửa, xoá đều sang máy kia', async () => {
  const a = await device('may-a', 'u1'), b = await device('may-b', 'u1')
  await a.store.save(tx('t1', 100), tx('t2', 200))
  const stopA = a.start(), stopB = b.start()
  await until(() => amounts(b).t2 === 200)
  await b.store.save(tx('t1', 150))
  await until(() => amounts(a).t1 === 150)
  await a.store.remove(...a.store.getView().txs.filter((t) => t.id === 't2'))
  await until(() => !('t2' in amounts(b)))
  await until(() => a.st.status === 'synced' && b.st.status === 'synced' && !a.store.dirtyRecs().length && !b.store.dirtyRecs().length)

  // Cả hai mất mạng, cùng sửa một giao dịch: bản sửa sau thắng ở cả hai máy
  stopA(); stopB()
  await a.store.save(tx('t1', 1), tx('t3', 3))
  await new Promise((r) => setTimeout(r, 5))
  await b.store.save(tx('t1', 2), tx('t4', 4))
  const s2 = [b.start(), a.start()]
  await until(() => JSON.stringify([amounts(a).t1, amounts(a).t4, amounts(b).t1, amounts(b).t3]) === '[2,4,2,3]')
  s2.forEach((f) => f())
}, 40000)

it('nhập nhiều giao dịch một lần rồi máy mới tải về đủ', async () => {
  const a = await device('lon-a', 'u2'), b = await device('lon-b', 'u2')
  await a.store.save(...Array.from({ length: 1500 }, (_, i) => tx('n' + i, i)))
  const s1 = a.start()
  await until(() => a.st.status === 'synced' && !a.store.dirtyRecs().length)
  const s2 = b.start()
  await until(() => b.store.getView().txs.length === 1500)
  s1(); s2()
}, 60000)

it('luật bảo mật: người khác và người chưa đăng nhập bị chặn, bản cũ không đè bản mới', async () => {
  const mine = client('u1'), other = client('u9'), anon = client()
  const p = 'users/u1/records/t1'
  for (const db of [other, anon]) {
    await expect(getDoc(doc(db, p))).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(getDocs(collection(db, 'users/u1/records'))).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(setDoc(doc(db, p), { j: '{}', u: 9e15, s: serverTimestamp() })).rejects.toMatchObject({ code: 'permission-denied' })
  }
  expect((await getDoc(doc(mine, p))).exists()).toBe(true)
  await expect(setDoc(doc(mine, p), { j: '{}', u: 5, s: serverTimestamp() })).rejects.toMatchObject({ code: 'permission-denied' })
  await expect(setDoc(doc(mine, 'users/u1/records/moi'), { j: '{}', u: 5, s: serverTimestamp(), la: 1 })).rejects.toMatchObject({ code: 'permission-denied' })
}, 20000)
