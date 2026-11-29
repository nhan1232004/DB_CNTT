# SCRIPT THOẠI BÁO CÁO VIDEO — HỌC PHẦN TẬP SỰ NGHỀ NGHIỆP (4–5 PHÚT)

- **Đề tài:** Hệ thống Quản lý Thực tập & Dashboard Hỗ trợ Ra Quyết định Khoa CNTT (**DB_CNTT**)
- **Trang web Demo:** [https://dashboard-39cf8.web.app](https://dashboard-39cf8.web.app)
- **Thời lượng mục tiêu:** **4 phút 30 giây – 4 phút 50 giây** *(tốc độ nói tự nhiên ~135 từ/phút)*

---

## TỔNG QUAN PHÂN BỔ THỜI GIAN

| Mốc thời gian | Nội dung chính | Màn hình hiển thị |
| :---: | :--- | :--- |
| **0:00 – 1:00** | Giới thiệu bản thân & Sơ lược bài toán dự án | Trang Đăng nhập (`dashboard-39cf8.web.app`) |
| **1:00 – 2:00** | Kiến trúc tổng thể & Trích dẫn 1 đoạn code mở rộng biểu đồ | VS Code (`chart-router.ts`) |
| **2:00 – 3:35** | Demo trực tiếp các luồng sử dụng chính (Admin ↔ SV ↔ GV) | 2 cửa sổ trình duyệt (Admin & Sinh viên) |
| **3:35 – 4:30** | Phân quyền, Bảo mật (trích dẫn code) & Kết quả kiểm thử | VS Code (`prime-rbac.ts`, `firestore.rules`, `npm test`) |
| **4:30 – 4:50** | Hướng phát triển tiếp theo & Lời cảm ơn | Trang Dashboard tổng quan |

---

## PHẦN 1: GIỚI THIỆU BẢN THÂN & SƠ LƯỢC DỰ ÁN *(0:00 – 1:00)*

> **[Màn hình]:** Mở sẵn trang đăng nhập tại `https://dashboard-39cf8.web.app` (hoặc slide mở đầu).

**Lời thoại:**
> *"Em xin chào Quý Thầy/Cô và các bạn. Em tên là **Nguyễn Hữu Nhân**, mã số sinh viên **522H0045**, sinh viên Khoa Công nghệ Thông tin, Trường Đại học Tôn Đức Thắng. Hôm nay, em xin phép trình bày báo cáo tổng kết học phần **Tập sự nghề nghiệp** dưới sự hướng dẫn của **Thầy Dương Hữu Phúc** với đề tài: **Hệ thống Quản lý Thực tập và Dashboard Hỗ trợ Ra Quyết định Khoa CNTT — DB_CNTT**.*
>
> *Bài toán thực tế mà dự án giải quyết là: trước đây việc quản lý hai học phần **Kiến tập công nghiệp (160 giờ)** và **Tập sự nghề nghiệp (320 giờ)** thường phải làm thủ công qua nhiều file Excel rời rạc, dễ sót thông tin giữa sinh viên và giảng viên.*
>
> *Vì vậy, hệ thống này ra đời để gom toàn bộ quy trình vào một cổng thông tin duy nhất: từ lúc Khoa nạp danh sách sinh viên đầu kỳ, sinh viên khai báo công ty thực tập, nộp chứng chỉ ngoại ngữ, ứng tuyển tin tuyển dụng, cho đến khi giảng viên theo dõi thống kê và xuất biểu mẫu A4 cuối kỳ."*

---

## PHẦN 2: KIẾN TRÚC & ĐIỂM NHẤN CODE DỄ MỞ RỘNG *(1:00 – 2:00)*

> **[Màn hình]:** Chuyển sang VS Code, mở sẵn file `TDTU_DB_CNTT_System/backend/src/services/chart-router.ts`.

### Đoạn code cần show trên màn hình (`chart-router.ts`, dòng 1–15):
```typescript
import { widgetRegistry } from './widget-registry.ts';
import type { StandardChartPayload } from '../models/reporting.contracts.ts';

export class ChartRouter {
  async dispatch(widgetId: string, options: Record<string, any> = {}): Promise<StandardChartPayload> {
    const plugin = widgetRegistry.get(widgetId);
    if (!plugin) {
      throw new Error(`Chart plugin [${widgetId}] chưa được đăng ký trong WidgetRegistry`);
    }

    return await plugin.execute(options);
  }
}

export const chartRouter = new ChartRouter();
```

**Lời thoại (chỉ tay / rê chuột vào đoạn code):**
> *"Về công nghệ, toàn bộ dự án được viết **100% bằng TypeScript** từ Backend đến Frontend, chạy gọn nhẹ trên **Node.js native + SQLite** kết hợp với **React 18** và **Cloud Firestore** để đồng bộ thời gian thực.*
>
> *Một điểm thiết kế nổi bật trong code mà em muốn chia sẻ là phần **Chart Router** trên màn hình. Thay vì viết cứng từng biểu đồ vào máy chủ, mỗi biểu đồ được tách thành một **plugin độc lập**. Khi Dashboard cần vẽ biểu đồ nào, hàm `dispatch(widgetId)` chỉ cần tìm đúng plugin đó trong `WidgetRegistry` rồi gọi `plugin.execute()` để trả dữ liệu về. Nhờ vậy, sau này Khoa muốn thêm biểu đồ thống kê mới thì chỉ cần tạo thêm một file plugin, hoàn toàn không phải sửa lại code lõi đang chạy."*

---

## PHẦN 3: DEMO CÁC LUỒNG CHỨC NĂNG CHÍNH *(2:00 – 3:35)*

> **[Màn hình]:** Chuẩn bị sẵn 2 cửa sổ trình duyệt cạnh nhau hoặc chuyển tab nhanh:
> - Cửa sổ 1: Đang ở trang Đăng nhập / Admin (`duonghuuphuc@tdtu.edu.vn`).
> - Cửa sổ 2: Sinh viên (`522h0045@student.tdtu.edu.vn`).

**Lời thoại:**
> **[2:00 – 2:25 | Đăng nhập & Quản lý Học kỳ]**
> *"Tiếp theo, em xin demo nhanh các luồng sử dụng thực tế trên web.*
> *Ở màn hình đăng nhập, hệ thống chỉ cho phép email thuộc tên miền trường (`@tdtu.edu.vn` và `@student.tdtu.edu.vn`) thông qua **Google SSO** hoặc **Email + Mật khẩu** xác thực trực tiếp qua **Firebase Authentication**.*
> *Khi vào vai trò **Quản trị viên**, ở mục **Quản lý học kỳ** và **Nhập file Excel**, Khoa có thể tạo học kỳ mới và tải danh sách sinh viên đầu kỳ lên. Dữ liệu được tách riêng cho từng học kỳ; nếu một sinh viên bị xóa khỏi kỳ đang mở, hệ thống sẽ tự động chuyển tài khoản đó sang trạng thái **Ngoài kỳ** và khóa quyền gửi phiếu mới."*
>
> **[2:25 – 3:05 | Đồng bộ 2 chiều Sinh viên ↔ Giảng viên]**
> *"Bây giờ là luồng tương tác hai chiều giữa **Sinh viên** và **Giảng viên**:*
> - *Bên cửa sổ **Sinh viên**, khi vào mục **Khai báo thực tập**, sinh viên chọn môn học rồi nhập **Mã số thuế** của công ty — ví dụ `0101248141` — hệ thống sẽ tự động tra cứu và điền sẵn tên công ty, địa chỉ thay vì phải gõ tay. Sinh viên cũng có thể nộp chứng chỉ tiếng Anh ở mục **Chứng chỉ ngoại ngữ**.*
> - *Ngay khi sinh viên bấm gửi, dữ liệu sẽ đồng bộ **tức thì** sang trang **Danh sách sinh viên** bên cửa sổ **Giảng viên** mà không cần tải lại trang."*
>
> **[3:05 – 3:35 | Dán Email Tuyển dụng, Dashboard & Xuất A4]**
> *"Ngoài ra, ở **Bảng tin tuyển dụng**, giảng viên có thể dùng tính năng **Dán Email Forward**: chỉ cần copy nội dung email tuyển dụng do công ty gửi, hệ thống tự động tách ra tên công ty, vị trí, mức lương, số lượng để đăng tuyển trong 1 cú nhấp chuột.*
> *Cuối cùng, tại **Dashboard** và **Trung tâm Biểu mẫu**, giảng viên xem nhanh số lượng sinh viên còn thiếu nơi thực tập, **in trực tiếp 6 mẫu giấy tờ chuẩn A4** hoặc **xuất file Excel** báo cáo cuối kỳ."*

---

## PHẦN 4: BẢO MẬT, PHÂN QUYỀN & KIỂM THỬ *(3:35 – 4:30)*

> **[Màn hình]:** Mở nhanh 2 đoạn code ngắn trong VS Code (`prime-rbac.ts` và `firestore.rules`), sau đó mở Terminal chạy `npm test`.

### Đoạn code 1 — Phân quyền bằng Số nguyên tố (`prime-rbac.ts`, dòng 4–14 & 108–112):
```typescript
export const PRIME_ACTIONS = {
  NONE: 1,       // Giá trị mặc định
  READ: 2,       // Xem
  CREATE: 3,     // Thêm
  UPDATE: 5,     // Sửa
  DELETE: 7,     // Xóa
  SCOPE_ALL: 11, // Xuyên học kỳ
  IMPORT: 13,    // Nhập Excel
  EXPORT: 17,    // Xuất báo cáo
  APPROVE: 19    // Duyệt / Thẩm định
} as const;

export function hasPrimePermission(mask: number | undefined | null, actionPrime: number): boolean {
  if (!mask || mask <= 1) return false;
  if (!actionPrime || actionPrime <= 1) return false;
  return mask % actionPrime === 0;
}
```
> **Cách giải thích dễ hiểu khi quay đoạn này:**
> *"Về phân quyền, thay vì lưu hàng loạt cờ đúng/sai phức tạp, hệ thống gán cho mỗi thao tác một **số nguyên tố** như Xem là `2`, Thêm là `3`, Sửa là `5`, Xóa là `7`. Quyền của người dùng chỉ là một con số tích của các số nguyên tố đó. Khi kiểm tra quyền, hệ thống chỉ cần làm một phép chia lấy dư (`mask % actionPrime === 0`): chia hết nghĩa là có quyền, cực kỳ gọn và chính xác."*

### Đoạn code 2 — Khóa bảo mật trên Cloud Firestore (`firestore.rules`, dòng 12–34 & 52–56):
```javascript
function isTdtuUser() {
  return isAuthenticated() &&
    request.auth.token.email != null &&
    (request.auth.token.email.matches('.*@tdtu\\.edu\\.vn$') ||
     request.auth.token.email.matches('.*@student\\.tdtu\\.edu\\.vn$'));
}

function isStaff() {
  return isAuthenticated() &&
    request.auth.token.email != null &&
    request.auth.token.email.matches('.*@tdtu\\.edu\\.vn$');
}

// Danh sách sinh viên thực tập theo học kỳ (tdtu_students)
match /tdtu_students/{studentId} {
  allow read: if isTdtuUser();
  allow create, update: if isTdtuUser() && isValidPayload() && isNotLegacyMockId(studentId);
  allow delete: if isStaff();
}
```
> **Cách giải thích dễ hiểu khi quay đoạn này:**
> *"Về bảo mật dữ liệu trên Cloud, toàn bộ **103 tài khoản kiểm thử và sinh viên** đã được đưa vào **Firebase Authentication** thật. Trên `firestore.rules`, máy chủ Google sẽ chặn `403` mọi truy cập chưa đăng nhập, và chỉ tài khoản Giảng viên hoặc Admin (`isStaff()`) mới được phép xóa dữ liệu sinh viên, tránh tình trạng người dùng mở công cụ trình duyệt để can thiệp trái phép."*

> **[Màn hình 4:15 – 4:30]:** Chuyển sang cửa sổ Terminal hiển thị kết quả `npm test` (`38/38 Passed`).

**Lời thoại:**
> *"Đồng thời, em đã viết bộ kiểm thử tự động và chạy đạt **38/38 bài test**, bao gồm kiểm tra API, phân quyền, cô lập học kỳ và các kịch bản bảo mật như chống XSS hay chống truy cập tệp trái phép."*

---

## PHẦN 5: HƯỚNG PHÁT TRIỂN & KẾT THÚC *(4:30 – 4:50)*

> **[Màn hình]:** Quay lại giao diện Dashboard trực tuyến.

**Lời thoại:**
> *"Trong thời gian tới, em dự kiến tối ưu thêm **giao diện Responsive riêng cho điện thoại và máy tính bảng** để sinh viên dễ thao tác trên di động mọi lúc mọi nơi, cũng như sẵn sàng bàn giao triển khai thực tế tại Khoa.*
>
> *Phần trình bày của em đến đây là kết thúc. Em xin chân thành cảm ơn Quý Thầy/Cô và các bạn đã theo dõi!"*

---

### Checklist Chuẩn bị Trước Khi Bấm Quay
1. **Mở sẵn 3 tab trên VS Code:** `chart-router.ts`, `prime-rbac.ts`, `firestore.rules` (phóng to chữ `Ctrl + +` để người xem dễ đọc code).
2. **Mở sẵn Terminal:** Chạy trước `npm test` để kết quả `38/38 Passed` nằm sẵn trên màn hình khi chuyển cảnh.
3. **Mở sẵn 2 cửa sổ trình duyệt:** 1 cửa sổ Admin (`duonghuuphuc@tdtu.edu.vn` / `Admin@123456`) và 1 cửa sổ ẩn danh Sinh viên (`522h0045@student.tdtu.edu.vn` / `Sv@123456`).
