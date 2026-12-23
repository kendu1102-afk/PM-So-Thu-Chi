# Kế hoạch

## Giai đoạn 1: đã làm

| Hạng mục | Nội dung |
|---|---|
| Sổ | Tài khoản, thu, chi, chuyển khoản, hạng mục cha/con, tìm và lọc, hoàn tác khi xoá |
| Nhập Excel | Bảng kê MISA (.xlsx, .xls), CSV và bảng tự lập có cột tương tự |
| Đối chiếu | Tổng thu/chi đầu file, số dư chạy từng dòng, STT bị nhảy, số dư app so với số dư file |
| Báo cáo | Tháng, hạng mục, tài khoản, người nhận, công trình/sự kiện, vay nợ |
| Đồng bộ | Đăng nhập Google, Firestore, dùng được khi mất mạng |
| An toàn dữ liệu | Xuất Excel, sao lưu và khôi phục |

## Giai đoạn 2: đề xuất

- Ảnh hoá đơn đính kèm giao dịch
- Giao dịch lặp lại (lương, tiền thuê)
- Dùng chung sổ cho nhiều người trong đội
- Báo cáo riêng từng công trình để in hoặc giải trình

## Quyết định thiết kế

- **Dữ liệu nằm trên máy trước, đám mây sau.** Ghi xong xuống máy mới báo thành công; có mạng thì gửi lên.
- **Firebase thay vì file trên Google Drive.** Drive buộc cấp quyền lại sau khoảng một giờ khi app không có máy chủ; Firebase giữ đăng nhập lâu dài và cập nhật ngay sang máy khác.
- **Mã giao dịch tính từ nội dung dòng Excel.** Nhập lại hoặc nhập ở hai máy đều không trùng. Hai dòng giống hệt nhau trong một file vẫn là hai giao dịch.
- **Bản sửa sau cùng thắng** khi hai máy cùng sửa một giao dịch. Thứ tự dựa vào đồng hồ của từng máy.
- **Xoá là đánh dấu.** Máy khác biết để xoá theo, và nhập lại Excel không làm sống lại.
- **"Chuyển khoản" và "Điều chỉnh số dư" không cộng vào tổng thu chi**, vẫn tính vào số dư. Đổi được ở từng hạng mục.

## Cấu trúc file MISA (đọc từ file xuất thật)

Mỗi tài khoản một sheet, tên sheet là tên tài khoản. Kỳ báo cáo và tổng ở phần đầu, dòng tiêu đề là dòng 11:
STT, Ngày, Giờ, Số tiền thu, Số tiền chi, Số dư, Hạng mục cha, Hạng mục con, Chi cho ai, Chuyến đi/Sự kiện, Diễn giải.
Dòng mới nhất ở trên. App dò theo tên cột nên thứ tự cột hoặc số dòng đầu thay đổi vẫn đọc được.
