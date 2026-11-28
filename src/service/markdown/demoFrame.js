/**
 * Nhúng trang HTML tương tác của container `::: demo` vào bài viết.
 *
 * File demo nằm trong repo nội dung. raw.githubusercontent.com trả về file đó dạng
 * text/plain kèm `Content-Security-Policy: sandbox`, nên không dùng làm `src` của iframe
 * được. Thay vào đó MarkdownViewer tải nội dung bằng fetch() (raw cho phép CORS) rồi đặt
 * vào `<iframe sandbox="allow-scripts" srcdoc="...">`:
 * - không có `allow-same-origin`: demo chạy ở một origin riêng, không đọc được
 *   localStorage, cookie hay DOM của site;
 * - CSS và JS của demo không ảnh hưởng tới trang, và ngược lại.
 *
 * Giao tiếp giữa site và demo qua postMessage:
 * - demo -> site: `{ type: DEMO_MESSAGE_HEIGHT, height }` để iframe co theo nội dung;
 * - site -> demo: `{ type: DEMO_MESSAGE_THEME, dark, vars }` khi đổi sáng/tối.
 * Đoạn script khởi động do site chèn vào đầu demo lo cả hai việc, demo không cần tự viết.
 */

export const DEMO_MESSAGE_HEIGHT = 'md-demo:height'
export const DEMO_MESSAGE_THEME = 'md-demo:theme'

/** Chiều cao iframe trước khi demo báo chiều cao thật, và giới hạn trên. */
export const DEMO_DEFAULT_HEIGHT = 320
export const DEMO_MAX_HEIGHT = 4000

/** Biến màu của site được chép vào demo, để demo dùng `var(--md-c-bg, #fff)`... */
export const DEMO_THEME_VARS = [
  '--md-c-bg',
  '--md-c-bg-soft',
  '--md-c-bg-mute',
  '--md-c-divider',
  '--md-c-divider-light',
  '--md-c-text-1',
  '--md-c-text-2',
  '--md-c-text-3',
  '--md-c-brand',
  '--md-c-brand-soft',
]

/**
 * Đọc giá trị hiện tại của các biến màu trên <html> của site.
 * @param {Element} root - thường là document.documentElement
 */
export function collectThemeVars(root) {
  const style = getComputedStyle(root)
  const vars = {}
  for (const name of DEMO_THEME_VARS) {
    const value = style.getPropertyValue(name).trim()
    if (value) vars[name] = value
  }
  return vars
}

/** Nội dung an toàn để đặt trong thẻ <script>: không thể đóng thẻ sớm bằng "</script>". */
function toScriptJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c')
}

function escapeAttr(value) {
  return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
}

/**
 * Script chạy đầu tiên trong demo:
 * - áp theme ban đầu ngay, không bị nháy màu khi tải;
 * - nhận theme mới từ site;
 * - báo chiều cao nội dung mỗi khi body đổi kích thước.
 * Chiều cao đo trên <body> (cộng margin) chứ không trên <html>: chiều cao của <html>
 * không nhỏ hơn iframe nên sẽ không bao giờ co lại được.
 */
function bootstrapScript(initialTheme) {
  return `<script>(function () {
  var root = document.documentElement;
  function applyTheme(data) {
    root.classList.toggle('dark', !!data.dark);
    root.setAttribute('data-theme', data.dark ? 'dark' : 'light');
    var vars = data.vars || {};
    for (var name in vars) root.style.setProperty(name, vars[name]);
  }
  applyTheme(${toScriptJson(initialTheme)});
  window.addEventListener('message', function (e) {
    if (e.source !== window.parent || !e.data || e.data.type !== '${DEMO_MESSAGE_THEME}') return;
    applyTheme(e.data);
  });
  var lastHeight = -1;
  function reportHeight() {
    var body = document.body;
    if (!body) return;
    var style = getComputedStyle(body);
    var height = Math.ceil(body.getBoundingClientRect().height +
      parseFloat(style.marginTop) + parseFloat(style.marginBottom));
    if (height === lastHeight) return;
    lastHeight = height;
    window.parent.postMessage({ type: '${DEMO_MESSAGE_HEIGHT}', height: height }, '*');
  }
  function watchBody() {
    reportHeight();
    if (window.ResizeObserver) new ResizeObserver(reportHeight).observe(document.body);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchBody);
  else watchBody();
  window.addEventListener('load', reportHeight);
})();</script>`
}

/**
 * Dựng tài liệu đặt vào `srcdoc` của iframe.
 * @param {string} html - nội dung file demo
 * @param {object} options
 * @param {string} options.src - URL của file demo, để đường dẫn tương đối trong demo (ảnh, css) vẫn đúng
 * @param {boolean} options.dark - theme hiện tại của site
 * @param {Record<string,string>} options.vars - biến màu của site
 */
export function buildDemoDocument(html, { src, dark = false, vars = {} } = {}) {
  const base = src ? `<base href="${escapeAttr(new URL('./', src).href)}">` : ''
  const inject = `${base}${bootstrapScript({ dark, vars })}`

  const head = html.match(/<head[^>]*>/i)
  if (head) {
    const at = head.index + head[0].length
    return html.slice(0, at) + inject + html.slice(at)
  }

  const root = html.match(/<html[^>]*>/i)
  if (root) {
    const at = root.index + root[0].length
    return `${html.slice(0, at)}<head>${inject}</head>${html.slice(at)}`
  }

  return `<!doctype html><head><meta charset="utf-8">${inject}</head>${html}`
}
