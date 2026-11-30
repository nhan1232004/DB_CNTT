# YÊU CẦU KIỂM TRA BẢN CẬP NHẬT GIAO DIỆN RESPONSIVE (DEVOPS & TESTER)

- **Dự án:** Hệ thống Quản lý Thực tập & Học vụ Khoa CNTT — TDTU (`TDTU_DB_CNTT_System`)
- **Phạm vi thay đổi:** Giao diện Frontend responsive cho **Mobile (`< 768px`)**, **Tablet (`768px–1023px`)**, bảo toàn **Desktop (`>= 1024px`)** và **In ấn A4 (`@media print`)**.
- **Danh sách tệp đã cập nhật:**
  - Nền tảng HTML/CSS & Shell: `TDTU_DB_CNTT_System/frontend/index.html`, `src/index.css`, `src/App.tsx`, `src/components/common/Sidebar.tsx`, `src/components/common/Navbar.tsx`, `src/components/common/AdminNotificationModal.tsx`, `src/components/student/StudentEligibilityBanner.tsx`
  - Các trang chức năng: `src/pages/LoginPage.tsx`, `DashboardPage.tsx`, `StudentsPage.tsx`, `CertificatesPage.tsx`, `DeclarationPage.tsx`, `BulletinPage.tsx`, `DocumentsPage.tsx`, `AccountsPage.tsx`, `SemestersPage.tsx`, `EmailJdPage.tsx`, `ImportDataPage.tsx`, `ProfilePage.tsx`
- **Tài khoản mẫu kiểm thử (nếu cần):** Xem thêm trong [./TAI_KHOAN_KIEM_THU.md](./TAI_KHOAN_KIEM_THU.md).

> **LƯU Ý BẮT BUỘC TRƯỚC KHI TEST:**  
> Máy phát triển giao diện hiện chưa cài Node.js nên **chưa chạy `npm run build`** để đóng gói lại tệp `TDTU_DB_CNTT_System/frontend/dist/app.bundle.js`. DevOps phải thực hiện Phần A trước khi bàn giao môi trường cho Tester.

---

## PHẦN A — CHECKLIST DÀNH CHO DEVOPS (BUILD, CACHE & DEPLOY)

### 1. Build Frontend Bundle
Tại thư mục gốc dự án (`Dashoard_TSNN/`):
```bash
npm install
npm run build
```
- [ ] Lệnh `npm run build` (`node scripts/build-frontend.mjs`) chạy thành công (`exit code 0`), không có lỗi cú pháp JSX/TSX.
- [ ] Tệp `TDTU_DB_CNTT_System/frontend/dist/app.bundle.js` được cập nhật timestamp mới sau khi build.

### 2. Kiểm tra Staging / Server phục vụ Static & Cache-Buster
- [ ] Khởi chạy server (`npm start` hoặc pipeline deploy Staging) và kiểm tra mã nguồn `TDTU_DB_CNTT_System/frontend/index.html` trên môi trường deploy:
  - Thẻ `<meta name="viewport">` có `viewport-fit=cover`.
  - CSS và `dist/app.bundle.js` mang tham số cache-buster `?v=20261130_v129_responsive_fix`.
- [ ] Kiểm tra DevTools **Network** & **Console** khi tải trang:
  - Các tài nguyên `./src/index.css`, `./dist/app.bundle.js`, `./src/assets/logo_tdtu.png`, `./src/assets/login_background.jpg` trả HTTP `200` (không `404`).
  - Không phát sinh lỗi JS runtime (`Uncaught TypeError`, `ReferenceError`) khi chuyển qua lại tất cả tab.
- [ ] Đảm bảo cấu hình Nginx / CDN / Reverse Proxy không ép cache HTML (`index.html` cần `Cache-Control: no-cache` hoặc revalidate) để user/tester nhận đúng bundle mới.

---

## PHẦN B — MA TRẬN THIẾT BỊ KIỂM THỬ (TESTER / QA)

Tester cần kiểm tra tối thiểu trên các độ phân giải dưới đây (Chrome/Edge DevTools Device Mode **kèm test trên thiết bị điện thoại thật** nếu có):

| Nhóm thiết bị | Độ phân giải | Hành vi mong đợi |
|---|---|---|
| **Mobile nhỏ (Android)** | `360 x 800` | Không tràn ngang (`scrollWidth <= innerWidth`), chữ và nút không bị cắt/đè |
| **Mobile chuẩn (iOS/Android)** | `375 x 812`, `390 x 844` | Có **Bottom Navigation Bar**, mở Drawer bằng nút Menu/Hamburger, Modal mở dạng **Bottom-Sheet** |
| **Tablet dọc (iPad)** | `768 x 1024` | Sidebar hiển thị dạng **Icon Rail (`76px`)** (không hiện Bottom Bar, có nút `>>` mở rộng), bảng dùng scroll ngang + sticky cột đầu |
| **Tablet ngang / Laptop nhỏ** | `1024 x 768` | Sidebar chuyển sang chuẩn Desktop (`260px` / thu gọn `76px`) |
| **Desktop chuẩn** | `1440 x 900`, `1920 x 1080` | Giữ nguyên 100% bố cục, khoảng cách và tỷ lệ bảng/biểu đồ gốc |

---

## PHẦN C — KỊCH BẢN KIỂM THỬ CHI TIẾT (TESTER / QA)

### 1. Kiểm thử Global Layout, Cảm ứng & iOS Safari Anti-Zoom
- [ ] **Không tràn ngang (`overflow-x`):** Ở mọi trang trên `360px` và `375px`, vuốt sang trái/phải không thấy khoảng trắng thừa ngoài viewport.
- [ ] **Không tự động zoom trên iOS Safari:** Chạm vào ô `<input>`, `<select>`, `<textarea>` (tìm kiếm, lọc, điền form khai báo...) trên iPhone thật — màn hình không tự phóng to (`font-size: 16px` ở `< 768px`).
- [ ] **Header (`Navbar`):**
  - Mobile (`< 640px`): Nút Hamburger (`44x44px`) bên trái, tiêu đề rút gọn `CNTT TDTU`, nút Chuông thông báo bên phải; dòng 2 chứa Bộ chọn Học kỳ và Pill Hạn chót gọn gàng.
  - Bấm chọn Học kỳ: popup dropdown không tràn ra ngoài mép trái/phải màn hình nhỏ.
- [ ] **Sidebar & Drawer & Tablet Icon Rail:**
  - Mobile (`< 768px`): Bấm Hamburger hoặc nút `Menu` trên Bottom Bar -> Drawer trượt từ trái sang; bấm nút `✕`, chạm vùng tối bên ngoài, hoặc nhấn `Esc` để đóng; chọn 1 trang xong Drawer tự đóng.
  - Tablet (`768px–1023px`): Sidebar mặc định thu gọn `76px` chỉ hiện icon (hover thấy `title`); bấm mũi tên `>>` ở đỉnh sidebar để mở rộng thành panel `252px`, chọn tab hoặc chạm nền ngoài tự thu gọn lại.
- [ ] **Mobile Bottom Navigation Bar (`< 768px`) phân quyền theo vai trò:**
  - **SV Trong kỳ:** `Tổng quan` · `Khai báo` · `Chứng chỉ` · `Bảng tin` · `Hồ sơ`.
  - **SV Ngoài kỳ:** `Tổng quan` · `Bảng tin` · `Hồ sơ` · `Tài khoản` · `Menu`.
  - **Doanh nghiệp (Partner):** `Bảng tin` · `Tài khoản` · `Menu`.
  - **Giảng viên / Admin:** `Tổng quan` · `Sinh viên` · `Chứng chỉ` · `Bảng tin` · `Menu`.
  - Trên thiết bị có tai thỏ / thanh Home Indicator ở cạnh dưới: Bottom Bar không bị thanh hệ thống che mất chữ (`env(safe-area-inset-bottom)`).
- [ ] **Toast Thông báo Sinh viên:** Khi có thông báo mới, popup nổi nằm phía trên Bottom Nav Bar (`bottom-20`), không đè lên các tab điều hướng.

---

### 2. Kiểm thử Theo Từng Trang Chức Năng

#### A. Trang Đăng nhập (`LoginPage`)
- [ ] Mobile (`375x812`): Hero Banner phía trên rút gọn chiều cao (`min-h-[150px]`), form đăng nhập xuất hiện ngay trong khung hình đầu tiên, không phải cuộn trang quá nhiều mới thấy nút Đăng nhập.

#### B. Bảng điều khiển (`DashboardPage`)
- [ ] Mobile / Tablet: Thẻ KPI, bộ lọc và các card biểu đồ xếp cột hợp lý, không bị méo SVG donut hoặc tràn legend.
- [ ] Modal **Quản lý & Tùy chỉnh Biểu đồ** mở dạng Bottom-Sheet trên mobile, cuộn đủ nội dung và bấm Lưu/Đóng bình thường.

#### C. Danh sách Sinh viên (`StudentsPage`)
- [ ] Mobile (`< 768px`):
  - Có nút **Bộ lọc** để đóng/mở 4 dropdown lọc (Trạng thái, Học kỳ, Ngành, Lớp), tránh chiếm hết màn hình khi mới mở trang.
  - Dữ liệu hiển thị dạng **Card View** (tên SV, MSSV, lớp, môn học, badge trạng thái, doanh nghiệp/vị trí, nút `Chi tiết`, và checkbox chọn hàng loạt đối với Admin).
- [ ] Tablet (`768px+`): Hiển thị dạng **Bảng (`table`)**, cột Checkbox/STT và MSSV ghim cố định (`sticky left`) khi kéo ngang bảng.
- [ ] Modal **Chi tiết sinh viên (5 tab)**, **Thêm/Sửa sinh viên**, **Import Excel**:
  - Mở dạng Bottom-Sheet trên mobile (`rounded-t-2xl`), thanh 5 tab cuộn ngang được, bấm lưu/đóng không bị kẹt.

#### D. Khai báo Thực tập (`DeclarationPage`)
- [ ] Bảng lịch sử khai báo chuyển thành **Card View** trên Mobile (`< 768px`) với đủ nút `Xem CV`, `Chi tiết`, `Chỉnh sửa`.
- [ ] Form Wizard 3 bước:
  - Thanh bước 1-2-3 không bị cắt chữ trên màn hình `360px`.
  - Khi chạm vào ô **Mã số thuế** và **Số điện thoại Cán bộ hướng dẫn** trên điện thoại, bàn phím bật mặc định dạng số (`inputMode="numeric"`).
  - Thanh nút `Quay lại` / `Tiếp tục` / `Xác nhận` dính đáy phía trên Bottom Nav Bar (`sticky bottom-16`) trên mobile để thao tác 1 tay thuận tiện.
- [ ] Modal Chi tiết hồ sơ & Modal Xác nhận rút/cập nhật mở dạng Bottom-Sheet gọn gàng.

#### E. Chứng chỉ Ngoại ngữ (`CertificatesPage`)
- [ ] Mobile (`< 640px`): 4 thẻ KPI đầu trang có thể vuốt ngang mượt (`snap-x snap-mandatory`).
- [ ] Cả view **Quản lý toàn Khoa** (Giảng viên/Admin) và view **Chứng chỉ cá nhân** (Sinh viên) đều hiển thị **Card View** trên `< 768px`, đầy đủ điểm số, cấp độ CEFR, ngày thi/cấp, nút `Mở Google Drive` và nút `Sửa`/`Xóa` (với SV).
- [ ] Modal Khai báo/Chỉnh sửa & Modal Xem minh chứng mở dạng Bottom-Sheet.

#### F. Bảng tin Thực tập & Duyệt Ứng tuyển (`BulletinPage`)
- [ ] Nút lọc tin giữ đúng màu chữ dễ đọc khi chưa được chọn (không bị chữ trắng trên nền trắng).
- [ ] Sub-tab Giảng viên/Partner cuộn ngang được trên mobile.
- [ ] Danh sách tin đã đăng (`publishedJds`) và danh sách đơn ứng tuyển (`applications`) trên `< 768px` hiển thị **Card View**; nút `✓ Tiếp nhận` / `✕ Từ chối` có vùng bấm tối thiểu `44px`.
- [ ] Các modal (Chi tiết JD, Đăng tin/Dán Email, Đăng thông báo, Nộp đơn ứng tuyển) hiển thị dạng Bottom-Sheet trên mobile.

#### G. Quản lý Tài khoản & Ma trận Prime RBAC (`AccountsPage`)
- [ ] Tab Tài khoản: Hiển thị **Card View** trên mobile (`< 768px`), giữ bảng + cột Tác vụ sticky bên phải trên Tablet/Desktop.
- [ ] Tab Ma trận Prime RBAC: Trên mobile (`< 768px`) hiển thị danh sách 12 chức năng dạng thẻ kèm 7 nút bật/tắt quyền (`Xem`, `Thêm`, `Sửa`, `Xóa`, `Scope All`, `Import`, `Export`); bấm nút kiểm tra đổi trạng thái tích (`✓`/`○`) và bấm **Lưu lên Cloud Firestore** hoạt động bình thường.
- [ ] Modal Tạo tài khoản Đối tác & Modal Thêm Role mới hiển thị dạng Bottom-Sheet.

#### H. Trung tâm In ấn & Xuất Excel (`DocumentsPage`) & Các trang phụ trợ
- [ ] **DocumentsPage — Print Center (Mobile/Tablet `< 1024px`):**
  - Bản xem trước A4 tự thu gọn vừa bề rộng màn hình (không gây tràn ngang toàn trang), không dư khoảng trống lớn bên dưới trang A4.
  - Bấm nút **`🔍 Xem gốc 100%`** để phóng về kích thước thật và **`📐 Vừa màn hình`** để thu gọn lại.
- [ ] **DocumentsPage — Bảng dữ liệu & Xuất Excel:** Mobile (`< 768px`) hiển thị **Card View** kèm checkbox chọn SV xuất Excel; Tablet/Desktop hiển thị bảng đầy đủ.
- [ ] **ProfilePage:** Có nút **`Mở CV toàn màn hình ↗`** trong tiêu đề khung Review CV.
- [ ] **ImportDataPage:** Có thanh gợi ý `"← Vuốt ngang bảng để xem đầy đủ các cột →"` trên `< 768px`.
- [ ] **SemestersPage / EmailJdPage / AdminNotificationModal:** Các modal đều mở dạng Bottom-Sheet trên mobile, cuộn tới được nút thao tác cuối modal.

---

## PHẦN D — KIỂM THỬ IN ẤN A4 (`@media print`) & KHÔNG HỒI QUY DESKTOP

- [ ] **Kiểm thử In PDF (`Ctrl + P` / Nút In ấn trên `DocumentsPage`):**
  - Thử in lần lượt cả 6 mẫu biểu (Báo cáo Tổng kết, Phân bổ DN, Bảng điểm, Giấy giới thiệu, Điều phối, BM-01..04).
  - Xác nhận trong Print Preview: Sidebar, Navbar, Bottom Nav Bar và thanh công cụ web được **ẩn hoàn toàn**.
  - Bản in không bị thu nhỏ theo `scale(...)` của chế độ xem trước Mobile/Tablet (luôn in ở tỷ lệ chuẩn 100%, vừa khổ giấy A4, không mất lề, không vỡ phần chữ ký).
- [ ] **Kiểm thử Hồi quy Desktop (`1440x900`):** Đối chiếu giao diện chính trên Desktop đảm bảo không bị mất tính năng, sai màu sắc thương hiệu TDTU (`#003087`, `#dc2626`) hoặc vỡ layout bảng.

---

## PHẦN E — TIÊU CHÍ NGHIỆM THU & MẪU BÁO LỖI

### Tiêu chí đạt (Pass Criteria)
1. `npm run build` thành công, không lỗi runtime JS hoặc missing asset trên Staging.
2. **0 lỗi tràn ngang** trên toàn bộ màn hình từ `360px` đến `1920px`.
3. Tất cả modal đều thao tác (mở, cuộn, lưu, đóng) trọn vẹn trên màn hình `375x812`.
4. Chức năng in A4 (`@media print`) giữ nguyên chất lượng như bản gốc.
5. Không gãy phân quyền hiển thị ở các vai trò (Admin, Giảng viên, SV trong kỳ, SV ngoài kỳ, Đối tác DN).

### Mẫu ghi nhận lỗi (nếu phát hiện Issue)
```text
- Trang / Modal: (VD: StudentsPage - Modal Chi tiết SV)
- Thiết bị & Viewport: (VD: iPhone 13 Safari / DevTools 375x812)
- Vai trò đăng nhập: (VD: Giảng viên / Admin / SV trong kỳ)
- Mô tả lỗi & Bước tái hiện:
- Ảnh chụp màn hình / Console log đính kèm:
```
