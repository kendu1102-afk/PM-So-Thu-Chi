import {
  collection, doc, onSnapshot, orderBy, query, serverTimestamp, Timestamp, where, writeBatch, type Firestore,
} from 'firebase/firestore'
import type { Rec } from './types'

/** Phần kho mà bộ đồng bộ cần; tách ra để kiểm thử hai máy cùng lúc. */
export interface LocalStore {
  dirtyRecs(): Rec[]
  markPushed(sent: Rec[]): Promise<void>
  merge(list: Rec[], fromCloud: boolean): Promise<number>
  listenDirty(f: () => void): () => void
  getMeta<T>(k: string): Promise<T | undefined>
  setMeta(k: string, v: unknown): Promise<unknown>
}
export type Status = 'connecting' | 'syncing' | 'synced' | 'offline' | 'error'

const BATCH = 400
/** Đọc lùi lại vài giây để không sót bản ghi được ghi gần như cùng lúc từ máy khác. */
const OVERLAP = 10

/**
 * Đồng bộ hai chiều. Tải về: chỉ nghe các bản ghi mới hơn mốc lần trước nên mỗi lần mở app
 * không phải đọc lại toàn bộ sổ. Gửi lên: các bản ghi đánh dấu dirty; firestore.rules từ chối
 * bản cũ đè bản mới.
 */
export function startSync(fs: Firestore, uid: string, st: LocalStore, onStatus: (s: Status, msg?: string) => void): () => void {
  const col = collection(fs, 'users', uid, 'records')
  let stopped = false, ready = false, pushing = false, fails = 0
  let unsub = () => {}
  let timer: ReturnType<typeof setTimeout> | undefined
  let chain: Promise<unknown> = Promise.resolve()

  const later = (ms: number) => { clearTimeout(timer); if (!stopped) timer = setTimeout(() => void push(), ms) }
  const fail = (e: unknown) => {
    if (stopped) return
    const code = (e as { code?: string }).code ?? ''
    onStatus(code === 'unavailable' ? 'offline' : 'error', explain(code))
  }

  async function push() {
    if (stopped || !ready || pushing) return
    pushing = true
    try {
      for (;;) {
        const list = st.dirtyRecs().slice(0, BATCH)
        if (!list.length || stopped) break
        onStatus('syncing')
        const b = writeBatch(fs)
        for (const r of list) b.set(doc(col, r.id), { j: JSON.stringify(r), u: r.updatedAt, s: serverTimestamp() })
        await b.commit()
        await st.markPushed(list)
      }
      fails = 0
      if (!stopped) onStatus('synced')
    } catch (e) {
      fail(e)
      later(Math.min(300_000, 3000 * 2 ** fails++))
    } finally { pushing = false }
    if (!stopped && !fails && st.dirtyRecs().length) later(0) // có thay đổi mới trong lúc đang gửi
  }

  async function listen() {
    onStatus('connecting')
    const cur = await st.getMeta<{ s: number; n: number }>('cursor')
    if (stopped) return
    const q = cur
      ? query(col, where('s', '>', new Timestamp(cur.s - OVERLAP, cur.n)), orderBy('s'))
      : query(col, orderBy('s'))
    unsub = onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
      if (snap.metadata.fromCache) { if (!snap.metadata.hasPendingWrites) onStatus('offline'); return }
      const recs: Rec[] = []
      let max: Timestamp | undefined
      for (const c of snap.docChanges({ includeMetadataChanges: true })) {
        if (c.type === 'removed' || c.doc.metadata.hasPendingWrites) continue
        const d = c.doc.data()
        recs.push(JSON.parse(d.j))
        if (!max || d.s.valueOf() > max.valueOf()) max = d.s
      }
      chain = chain.then(async () => {
        if (stopped) return
        await st.merge(recs, true)
        const old = await st.getMeta<{ s: number; n: number }>('cursor')
        // Chỉ dời mốc sau khi đã ghi xuống máy
        if (max && (!old || max.seconds > old.s || (max.seconds === old.s && max.nanoseconds > old.n)))
          await st.setMeta('cursor', { s: max.seconds, n: max.nanoseconds })
        ready = true
        await push()
      }).catch(fail)
    }, (e) => { fail(e); if (!stopped) setTimeout(() => { if (!stopped) void listen().catch(fail) }, 30_000) })
  }

  const offDirty = st.listenDirty(() => later(400))
  void listen().catch(fail)
  return () => { stopped = true; clearTimeout(timer); unsub(); offDirty() }
}

export function explain(code: string): string {
  if (code.includes('resource-exhausted')) return 'Đã hết hạn mức miễn phí trong ngày của Firebase. Dữ liệu vẫn còn trên máy và sẽ tự gửi tiếp vào ngày mai.'
  if (code.includes('permission-denied')) return 'Firebase từ chối truy cập. Kiểm tra lại firestore.rules đã được đăng (Publish) chưa.'
  if (code.includes('unauthorized-domain')) return 'Địa chỉ web này chưa được thêm vào Authorized domains trong Firebase Authentication.'
  if (code.includes('popup-blocked')) return 'Trình duyệt chặn cửa sổ đăng nhập. Hãy cho phép popup rồi thử lại.'
  if (code.includes('popup-closed') || code.includes('cancelled-popup')) return 'Bạn đã đóng cửa sổ đăng nhập.'
  if (code.includes('unavailable') || code.includes('network')) return 'Không có mạng. App sẽ tự đồng bộ khi có mạng trở lại.'
  if (code.includes('not-found') || code.includes('failed-precondition')) return 'Chưa tạo cơ sở dữ liệu Firestore trong dự án Firebase.'
  return 'Lỗi đồng bộ' + (code ? ` (${code})` : '') + '.'
}
