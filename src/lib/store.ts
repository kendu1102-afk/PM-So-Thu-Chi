import { openDB, type IDBPDatabase } from 'idb'
import { useSyncExternalStore } from 'react'
import { buildView, type View } from './calc'
import { defaults } from './defaults'
import type { Rec } from './types'

/** Kho dữ liệu trên máy: mọi thay đổi ghi vào IndexedDB trước, đồng bộ lên mạng sau. */
let db: IDBPDatabase
const recs = new Map<string, Rec>()
let dirty = new Set<string>()
let view: View = buildView([])
const subs = new Set<() => void>()
const onDirty = new Set<() => void>()
const channel = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('so-thu-chi')

const emit = () => { view = buildView(recs.values()); subs.forEach((f) => f()) }

export async function open(name = 'so-thu-chi') {
  db = await openDB(name, 1, {
    upgrade(d) { d.createObjectStore('recs', { keyPath: 'id' }); d.createObjectStore('dirty'); d.createObjectStore('meta') },
  })
  await reload()
  if (!recs.size) await write(defaults(), true)
  channel?.addEventListener('message', () => void reload()) // tab khác vừa ghi
  void navigator.storage?.persist?.()
}
async function reload() {
  const [all, keys] = await Promise.all([db.getAll('recs'), db.getAllKeys('dirty')])
  recs.clear()
  for (const r of all) recs.set(r.id, r)
  dirty = new Set(keys as string[])
  emit()
}

async function write(list: Rec[], markDirty: boolean) {
  if (!list.length) return
  const tx = db.transaction(['recs', 'dirty'], 'readwrite')
  for (const r of list) {
    void tx.objectStore('recs').put(r)
    void (markDirty ? tx.objectStore('dirty').put(1, r.id) : tx.objectStore('dirty').delete(r.id))
  }
  await tx.done // chỉ cập nhật màn hình khi đã ghi xong xuống máy
  for (const r of list) { recs.set(r.id, r); markDirty ? dirty.add(r.id) : dirty.delete(r.id) }
  channel?.postMessage(1)
  emit()
  if (markDirty) onDirty.forEach((f) => f())
}

type Loose<T> = T extends Rec ? Omit<T, 'updatedAt'> & { updatedAt?: number } : never
/** Lưu thay đổi của người dùng. */
export const save = (...list: Loose<Rec>[]) =>
  write(list.map((r) => ({ ...r, updatedAt: Math.max(Date.now(), (recs.get(r.id)?.updatedAt ?? 0) + 1) }) as Rec), true)
export const remove = (...list: Rec[]) => save(...list.map((r) => ({ ...r, deleted: true })))
/** Lưu bản ghi đã có sẵn updatedAt (từ planImport). */
export const apply = (list: Rec[]) => write(list, true)

/** Trộn bản ghi từ máy khác hoặc bản sao lưu: bản mới hơn thắng. */
export async function merge(list: Rec[], fromCloud: boolean) {
  const win = list.filter((r) => {
    const l = recs.get(r.id)
    if (!l || r.updatedAt > l.updatedAt) return true
    return fromCloud && r.updatedAt === l.updatedAt && !dirty.has(r.id)
  })
  await write(win, !fromCloud)
  return win.length
}

/** Mã đã tồn tại, kể cả bản ghi đã xoá. */
export const known = (id: string) => recs.has(id)
export const all = () => recs.values()
export const dirtyRecs = () => [...dirty].map((id) => recs.get(id)!).filter(Boolean)
/** Bỏ đánh dấu "chưa đồng bộ", trừ bản ghi vừa bị sửa tiếp trong lúc đang gửi. */
export async function markPushed(sent: Rec[]) {
  const done = sent.filter((r) => recs.get(r.id)?.updatedAt === r.updatedAt)
  const tx = db.transaction('dirty', 'readwrite')
  for (const r of done) void tx.store.delete(r.id)
  await tx.done
  for (const r of done) dirty.delete(r.id)
  subs.forEach((f) => f())
}
export const listenDirty = (f: () => void) => { onDirty.add(f); return () => { onDirty.delete(f) } }
export const getMeta = <T>(k: string): Promise<T | undefined> => db.get('meta', k)
export const setMeta = (k: string, v: unknown) => db.put('meta', v, k)

/** Xoá sạch dữ liệu trên máy này (không đụng tới đám mây), dùng khi đổi tài khoản Google. */
export async function wipeLocal() {
  const tx = db.transaction(['recs', 'dirty', 'meta'], 'readwrite')
  for (const s of ['recs', 'dirty', 'meta']) void tx.objectStore(s).clear()
  await tx.done
  recs.clear(); dirty.clear()
  await write(defaults(), true)
}

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
export const useView = () => useSyncExternalStore(subscribe, () => view)
export const useDirtyCount = () => useSyncExternalStore(subscribe, () => dirty.size)
export const getView = () => view
