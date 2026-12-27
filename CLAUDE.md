# Hướng dẫn cho agent

## Lệnh kiểm tra

- Cài dependency ở root bằng `bun install --frozen-lockfile`; kiểm tra bằng `bun run typecheck`, `bun run test`, `bun run build`.
- Test dùng Vitest: chạy một file bằng `bun run test tests/core.test.ts`; dùng `bun run test`, không dùng Bun test runner (`bun test`).
- Root chưa có lint/formatter, CI hay pre-commit được cấu hình. Typecheck bao gồm `src`, `tests` và `playground`, không kiểm tra example.
- `bun run dev` chạy `playground/` (Vite), import trực tiếp source trong `src`; dùng để kiểm tra render thật trong browser. Thêm story mới vào mảng `stories` trong `playground/main.tsx`.
- Build phát JavaScript/declaration vào `dist`, rồi `scripts/copy-css.mjs` sao chép CSS. Sửa `src/styles.css`, không sửa bản trong `dist`. Import tương đối trong TypeScript dùng đuôi `.js` theo NodeNext.

## Ranh giới và hợp đồng cần giữ

- Entry `src/index.ts` là React client entry; `/core` trỏ trực tiếp tới `src/core.ts`, còn `/styles.css` là export độc lập. Giữ core và CSS dùng được khi không cài React; React 19 là optional peer, chỉ bắt buộc khi dùng hook.
- `useLiquidGlass` nối quan sát geometry → tạo texture thuần trong core → Canvas encoding → `glassImagePreload.ts` → kích hoạt SVG. Trên browser không lọc được backdrop thật (mọi browser iOS, Safari, Firefox), option `backdrop` làm hook vẽ bản sao ảnh nền trong SVG; `glassBackdrop.ts` căn bản sao theo ảnh gốc mỗi frame. Chỉ kích hoạt khi toàn bộ ảnh đã load; callback cũ phải bị vô hiệu hóa khi geometry/model đổi hoặc unmount.
- SSR luôn trả CSS fallback; browser API chạy sau mount. Đổi tint/specular/composition không tạo lại texture: effect hiện chỉ phụ thuộc node, mode, model, bezel và việc có `backdrop` hay không.
- Host semantic giữ ref, nội dung, sự kiện và focus ring; layer trang trí nằm bên trong host, không nhận pointer events. Chỉ layer bị clip, host phải trong suốt. CSS nằm trong `@layer components`; giữ giá trị token kế thừa thay vì gán default lên host.
- iOS chỉ hỗ trợ từ 27 trở lên; không chặn theo version (UA của Safari iOS 27 vẫn ghi `iPhone OS 18_7`).
- Giữ CSS fallback cho non-Chromium/iOS khi không có `backdrop`, giảm transparency, forced colors và lỗi Canvas/ảnh; CSS URL-filter support không chứng minh renderer đúng. Giới hạn geometry và browser gate nằm trong `src/core.ts`.

## Test và kiểm tra consumer

- Test hiện chạy Node với browser globals giả; hook chỉ được test qua `renderToStaticMarkup`. Test xanh không xác nhận SVG/backdrop-filter thực sự render đúng trong browser.
- `tests/core.test.ts` khóa byte output của model `rim` bằng SHA-256; thay thuật toán có thể phá hợp đồng tương thích, không chỉ khác biệt thị giác.
- `examples/basic` là consumer React/Vite riêng, không phải Bun workspace; dependency thư viện là phiên bản registry, không phải source local. Chạy `bun install`, `bun run dev` hoặc `bun run build` trong thư mục example.
- Khi kiểm tra bản chưa publish, dùng bản sao tạm của example cài tarball từ `npm pack`, thay vì alias vào source (xem README, mục Development and release).
- `npm pack` chạy `prepack` → `bun run build` (cần Bun cả khi gọi npm). Package chỉ đưa `dist` vào danh sách `files`; kiểm tra bằng `npm pack --dry-run`. Quy trình publish thủ công và kiểm tra artifact nằm trong README.
