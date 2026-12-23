import { useSyncExternalStore } from 'react'
import { firebaseConfig } from '../firebase-config'
import * as store from './store'
import type { Status } from './sync'

export interface Cloud {
  configured: boolean
  /** Đã biết chắc có ai đăng nhập hay không. */
  authReady?: boolean
  user?: { uid: string; email: string }
  /** Máy đang giữ sổ của một tài khoản Google khác: dừng lại hỏi, không trộn hai sổ. */
  conflict?: boolean
  status?: Status
  msg?: string
}
let state: Cloud = { configured: !!firebaseConfig }
const subs = new Set<() => void>()
const set = (p: Partial<Cloud>) => { state = { ...state, ...p }; subs.forEach((f) => f()) }
export const useCloud = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => state)

let stop: (() => void) | undefined
async function sdk() {
  const [{ initializeApp, getApps }, auth, fs, sync] = await Promise.all([
    import('firebase/app'), import('firebase/auth'), import('firebase/firestore'), import('./sync'),
  ])
  const app = getApps()[0] ?? initializeApp(firebaseConfig!)
  return { auth, a: auth.getAuth(app), db: fs.getFirestore(app), sync }
}

async function begin(uid: string) {
  const { db, sync } = await sdk()
  stop?.()
  await store.setMeta('owner', uid)
  set({ conflict: false })
  stop = sync.startSync(db, uid, store, (status, msg) => set({ status, msg }))
}

export async function initCloud() {
  if (!firebaseConfig) return
  try {
    const { auth, a } = await sdk()
    auth.onAuthStateChanged(a, async (u) => {
      stop?.(); stop = undefined
      if (!u) return set({ authReady: true, user: undefined, status: undefined, msg: undefined, conflict: false })
      set({ authReady: true, user: { uid: u.uid, email: u.email ?? '' } })
      const owner = await store.getMeta<string>('owner')
      if (owner && owner !== u.uid) set({ conflict: true })
      else await begin(u.uid)
    })
  } catch { set({ status: 'offline' }) }
}
export async function signIn() {
  const { auth, a, sync } = await sdk()
  try { set({ msg: undefined }); await auth.signInWithPopup(a, new auth.GoogleAuthProvider()) }
  catch (e) { set({ msg: sync.explain((e as { code?: string }).code ?? '') }) }
}
export async function signOut() { const { auth, a } = await sdk(); await auth.signOut(a) }
/** Bỏ sổ đang có trên máy, tải sổ của tài khoản vừa đăng nhập. */
export async function switchOwner() {
  if (!state.user) return
  await store.wipeLocal()
  await begin(state.user.uid)
}
