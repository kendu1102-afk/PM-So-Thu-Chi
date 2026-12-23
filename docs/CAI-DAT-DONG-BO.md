# Bật đồng bộ qua tài khoản Google

Làm một lần. Dùng gói Spark miễn phí, không cần thẻ. Dữ liệu nằm trong dự án Firebase của chính bạn. Tên nút trên trang Google có thể đổi đôi chút theo thời gian.

1. **Tạo dự án**: vào <https://console.firebase.google.com>, chọn tạo dự án, đặt tên tuỳ ý. Không cần bật Google Analytics.
2. **Bật đăng nhập Google**: Authentication → Get started → Sign-in method → Google → Enable → chọn email hỗ trợ → Save.
3. **Cho phép địa chỉ web của app**: Authentication → Settings → Authorized domains → Add domain → nhập `kendu1102-afk.github.io`.
4. **Tạo cơ sở dữ liệu**: Firestore Database → Create database → vị trí `asia-southeast1 (Singapore)` → chọn **production mode**.
5. **Đăng luật bảo mật** (bắt buộc, nếu bỏ qua thì không đồng bộ được): Firestore Database → Rules → xoá hết, dán toàn bộ nội dung file [`firestore.rules`](../firestore.rules) → Publish.
6. **Lấy cấu hình**: biểu tượng bánh răng → Project settings → Your apps → biểu tượng web `</>` → đặt tên → Register app. Chép đoạn `firebaseConfig = {...}`.
7. **Dán vào app**: sửa file [`src/firebase-config.ts`](../src/firebase-config.ts), thay `null` bằng đoạn vừa chép. Chỉ giữ 4 dòng `apiKey`, `authDomain`, `projectId`, `appId`:

   ```ts
   = {
     apiKey: '...', authDomain: '...', projectId: '...', appId: '...',
   }
   ```

   Các giá trị này không phải mật khẩu và được phép công khai. Dữ liệu được bảo vệ bằng đăng nhập Google và luật ở bước 5.

Khi trang được cập nhật, mở app → **Đồng bộ và sao lưu** → **Đăng nhập bằng Google** trên từng máy.

## Hạn mức miễn phí

Mức miễn phí của Firestore là khoảng 20.000 lượt ghi và 50.000 lượt đọc mỗi ngày. Mỗi giao dịch mới tốn một lượt ghi, nên dùng hằng ngày rất xa mức này. Nếu nhập trên 20.000 giao dịch một lần, phần còn lại tự gửi tiếp vào hôm sau, dữ liệu trên máy vẫn đủ.
