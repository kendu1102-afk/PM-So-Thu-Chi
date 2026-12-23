/**
 * Dán đoạn firebaseConfig lấy từ Firebase Console vào đây (xem docs/CAI-DAT-DONG-BO.md).
 * Các giá trị này được phép công khai; dữ liệu được bảo vệ bằng đăng nhập Google và firestore.rules.
 * Để null thì app vẫn chạy bình thường, chỉ không đồng bộ.
 */
export const firebaseConfig: null | { apiKey: string; authDomain: string; projectId: string; appId: string } = null
