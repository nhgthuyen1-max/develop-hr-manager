// Kiểm tra tính năng bằng JS thuần, không phụ thuộc bundle (UI-SPEC 9.4).
if (!window.fetch || !window.Promise || !window.URLSearchParams) {
  document.body.innerHTML =
    '<p style="font-family:sans-serif;padding:24px">Vui lòng dùng Chrome hoặc Edge phiên bản mới nhất.</p>';
}
