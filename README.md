# Sổ Thu Chi

Web app quản lý thu chi cá nhân và công trình, cài được lên điện thoại và máy tính, dùng được khi mất mạng.

- **Nhập Excel từ Sổ Thu Chi MISA**: nhiều file, nhiều tài khoản một lần; xem trước, đối chiếu số dư, không nhập trùng.
- **Đồng bộ qua tài khoản Google** giữa các máy (cần cài một lần: [docs/CAI-DAT-DONG-BO.md](docs/CAI-DAT-DONG-BO.md)).
- Ghi thu, chi, chuyển khoản; hạng mục cha/con; hạn mức chi; điều chỉnh số dư.
- Lịch thu chi theo ngày, so chi tiêu với cùng kỳ tháng trước, hạng mục hay dùng, sao chép giao dịch, khoản không tính vào báo cáo.
- Thu chi định kỳ tự ghi hoặc chỉ nhắc; vay nợ theo người có hạn trả; sổ tiết kiệm có lãi dự kiến và nhắc đáo hạn.
- Mẫu ghi chép điền nhanh; thẻ tín dụng nhắc hạn trả theo sao kê; báo cáo theo quý, in hoặc lưu PDF có đối chiếu số dư đầu kỳ và cuối kỳ.
- Báo cáo theo tháng, hạng mục, tài khoản, người nhận, công trình/sự kiện.
- Xuất Excel bố cục giống bảng kê MISA; sao lưu và khôi phục.

Kế hoạch và các quyết định thiết kế: [docs/KE-HOACH.md](docs/KE-HOACH.md).

## Nhập dữ liệu từ MISA

1. Trong Sổ Thu Chi MISA, xuất bảng kê thu chi ra Excel cho từng tài khoản, chọn khoảng thời gian dài nhất.
2. Trong app, mở **Nhập Excel**, chọn tất cả các file.
3. Xem cột "Số dư trong app sau nhập" và các cảnh báo ⚠, rồi bấm **Nhập**.

Lần sau chỉ cần xuất và nhập lại, app tự thêm phần mới. Nếu bên MISA đã sửa hoặc xoá giao dịch cũ, đánh dấu **Làm cho khớp hẳn với file**.

## Chạy trên máy

```bash
npm install
npm run dev        # chạy thử
npm test           # kiểm thử nhập/xuất Excel và tính toán
npm run test:sync  # kiểm thử đồng bộ và luật bảo mật, cần Java 21
npm run build
```

Repo này công khai: không đưa file thu chi thật vào đây (`.gitignore` đã chặn xlsx, xls, csv và file sao lưu).
