import MarkdownIt from "markdown-it"
import anchor from "markdown-it-anchor"
import container from 'markdown-it-container'
import texmath from 'markdown-it-texmath'
import katex from 'katex'

/**
 * slugify: chuyển chuỗi văn bản thành chuối slug
 * slug là chuỗi:
 * + chỉ gồm chữ thường
 * + không ký tự đặc biệt
 * + dùng - để phân tách
 * Ví dụ: "Hello, World!" -> "hello-world"
 */
import { slugify } from "@/utils/slugify"

/**
 * Đổi đường dẫn relative (img/a.png, demo/b.html) thành URL tuyệt đối,
 * tính từ thư mục của file markdown (env.baseUrl). URL tuyệt đối giữ nguyên.
 */
function resolveRelativeUrl(src, env) {
  const isAbsolute =
    /^https?:\/\//i.test(src) || src.startsWith("/") || src.startsWith("data:")

  if (isAbsolute || !env?.baseUrl) return src
  return new URL(src, env.baseUrl).href
}

export function createMarkdownRenderer() {
  const md = new MarkdownIt({
    html: true,
    linkify: true,
    breaks: true,
  })

  // Math/LaTeX support: $inline$ and $$block$$
  md.use(texmath, {
    engine: katex,
    delimiters: 'dollars',
    katexOptions: { throwOnError: false }
  })

  /**
   * Gắn anchor hay id cho các heading (h1-h6) khi render markdown sang html
   */
  md.use(anchor, {
    level: [2, 3, 4, 5], // chỉ gắn anchor cho các level này.
    slugify,             // chuyển text thàng slug
    permalink: anchor.permalink.linkInsideHeader({
      symbol: '#',
      placement: 'before',
      class: 'header-anchor',
      ariaHidden: true
    })
  })

  /**
   * Custom fence renderer to preserve filename from info string
   * Format: ```lang [filename]
   * Example: ```js [main.js]
   */
  const defaultFence = md.renderer.rules.fence
  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const token = tokens[idx]
    const info = token.info ? token.info.trim() : ''

    // Parse info string: "lang [filename]" or just "lang"
    const match = info.match(/^(\S+?)(?:\s+\[(.+?)\])?$/)
    const lang = match ? match[1] : info
    const filename = match && match[2] ? match[2] : lang

    // Store original info for default renderer
    token.info = lang

    // Get default rendered HTML
    let result = defaultFence ? defaultFence(tokens, idx, options, env, self) : ''

    // Add data-title attribute with filename
    if (filename) {
      result = result.replace('<pre', `<pre data-title="${filename}"`)
    }

    return result
  }

  /**
   * Sử dụng custom container trong markdown bằng cú pháp dạng:
   * ::: <tên-container> [tiêu-đề-tuỳ-chọn]
   *  nội dung markdown bình thường
   * :::
   */
  md.use(container, 'note', {
    render(tokens, idx) {
      const info = tokens[idx].info.trim().slice(4).trim() // Lấy title của container

      if (tokens[idx].nesting === 1) {
        // renderInline để title hỗ trợ inline markdown như `code`
        const title = md.renderInline(info || 'NOTE')
        return `<div class="md-note md-custom-block"><p class="md-custom-block-title">${title}</p>\n`
      }
      return `</div>\n`
    }
  })

  md.use(container, 'tip', {
    render(tokens, idx) {
      const info = tokens[idx].info.trim().slice(3).trim() // Lấy title của container

      if (tokens[idx].nesting === 1) {
        // renderInline để title hỗ trợ inline markdown như `code`
        const title = md.renderInline(info || 'TIP')
        return `<div class="md-tip md-custom-block"><p class="md-custom-block-title">${title}</p>\n`
      }
      return `</div>\n`
    }
  })

  md.use(container, 'warning', {
    render(tokens, idx) {
      const info = tokens[idx].info.trim().slice(7).trim() // Lấy title của container

      if (tokens[idx].nesting === 1) {
        // renderInline để title hỗ trợ inline markdown như `code`
        const title = md.renderInline(info || 'WARNING')
        return `<div class="md-warning md-custom-block"><p class="md-custom-block-title">${title}</p>\n`
      }
      return `</div>\n`
    }
  })

  /**
   * Demo container - nhúng một trang HTML tương tác (HTML + CSS + JS) nằm cạnh file markdown.
   * Trang được MarkdownViewer tải về và đặt vào một iframe sandbox, xem service/markdown/demoFrame.js.
   * Usage:
   * ::: demo demo/drag-vs-tap.html
   * :::
   * Tham số thứ hai (tuỳ chọn) là chiều cao ban đầu tính bằng px, dùng tới khi demo tự báo chiều cao:
   * ::: demo demo/drag-vs-tap.html 420
   * :::
   * Nội dung markdown giữa hai dấu ::: là bản dự phòng, chỉ hiện khi không tải được demo.
   */
  md.use(container, 'demo', {
    render(tokens, idx, _options, env) {
      if (tokens[idx].nesting === 1) {
        const [path = '', height = ''] = tokens[idx].info.trim().slice(4).trim().split(/\s+/)
        const src = path ? resolveRelativeUrl(path, env) : ''
        const heightAttr = /^\d+$/.test(height) ? ` data-demo-height="${height}"` : ''
        // Không xuống dòng sau thẻ mở: fallback rỗng phải khớp CSS :empty
        return `<div class="md-demo" data-demo-src="${md.utils.escapeHtml(src)}"${heightAttr}><div class="md-demo-fallback">`
      }
      return `</div></div>\n`
    }
  })

  /**
   * Code Group container - groups multiple code blocks with tabs
   * Usage:
   * ::: code-group
   * ```js [main.js]
   * console.log('hello')
   * ```
   * ```ts [main.ts]
   * console.log('hello')
   * ```
   * :::
   */
  md.use(container, 'code-group', {
    render(tokens, idx) {
      if (tokens[idx].nesting === 1) {
        // Opening tag - we'll process the code blocks inside
        return `<div class="code-group">\n`
      }
      return `</div>\n`
    }
  })

  /**
   * Explain container - an explanation card attached to the code block above it.
   * Inside a code-group it is moved into the panel of that tab, so each tab
   * carries its own explanation; used on its own it renders as a plain card.
   *
   * Because it nests inside code-group, the group must open with 4 colons:
   * :::: code-group
   * ```c [main.c]
   * ...
   * ```
   * ::: explain [Giải thích main.c]
   * - `probe()`: ...
   * :::
   * ::::
   */
  md.use(container, 'explain', {
    render(tokens, idx) {
      const info = tokens[idx].info.trim().slice(7).trim() // Remove 'explain' prefix

      if (tokens[idx].nesting === 1) {
        // Title accepts [Title] or raw text, and supports inline markdown
        const match = info.match(/^\[(.+?)\]$/)
        const raw = match ? match[1] : info
        const title = md.renderInline(raw || 'Giải thích')
        return `<div class="code-explain"><p class="code-explain-title">${title}</p>\n`
      }
      return `</div>\n`
    }
  })

  /**
   * Content Group container - groups multiple content sections with tabs
   * Usage:
   * :::: content-group
   * ::: tab [Tab 1]
   * Markdown content here...
   * :::
   * ::: tab [Tab 2]
   * Other content...
   * :::
   * ::::
   */
  md.use(container, 'content-group', {
    render(tokens, idx) {
      if (tokens[idx].nesting === 1) {
        return `<div class="content-group">\n`
      }
      return `</div>\n`
    }
  })

  md.use(container, 'tab', {
    render(tokens, idx) {
      const info = tokens[idx].info.trim().slice(3).trim() // Remove 'tab' prefix

      if (tokens[idx].nesting === 1) {
        // Extract title from [Title] or use raw text
        const match = info.match(/^\[(.+?)\]$/)
        const title = match ? match[1] : info || 'Tab'
        return `<div class="content-tab" data-tab-title="${title}">\n`
      }
      return `</div>\n`
    }
  })

  /**
   * Lấy phần chữ thuần của heading để hiển thị trong mục lục.
   * Đi qua các inline token thay vì dùng markdown thô, nhờ vậy `code`,
   * **đậm**, [link](url)... không còn lộ ký tự cú pháp trong mục lục.
   * Link permalink (#) do markdown-it-anchor chèn thêm cũng được bỏ qua.
   */
  function headingText(inline) {
    if (!inline?.children?.length) return inline?.content ?? ""

    const parts = []
    let inPermalink = 0

    for (const token of inline.children) {
      if (
        token.type === "link_open" &&
        (token.attrGet("class") || "").includes("header-anchor")
      ) {
        inPermalink++
        continue
      }

      if (inPermalink) {
        if (token.type === "link_close") inPermalink--
        continue
      }

      switch (token.type) {
        case "text":
        case "code_inline":
        case "math_inline":
        case "image": // token.content là alt text
          parts.push(token.content)
          break
        case "softbreak":
        case "hardbreak":
          parts.push(" ")
          break
      }
    }

    return parts.join("").replace(/\s+/g, " ").trim()
  }

  /**
   * Thêm đoạn hook khi render heading để thu thập Table of Content.
   */
  md.renderer.rules.heading_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx]
    const level = Number(token.tag.slice(1))

    if (level >= 2 && level <= 5) {

      /**
       * Text của tiêu đề nằm trong token kế tiếp
       * thường là token inline
       */
      const inline = tokens[idx + 1]
      const text = inline && inline.type === "inline" ? headingText(inline) : ""

      /**
       * Lấy id dùng để link tới heading tag
       */
      const id = token.attrGet("id") || slugify(text)

      if (!env.toc) env.toc = []
      env.toc.push({ level, text, id })
    }

    return self.renderToken(tokens, idx, options)
  }

  /**
   * Thêm đoạn hook khi render link.
   * Link trỏ tới một tài liệu khác trong repo nội dung (ví dụ
   * `[3.4](<Linux Kernel/2. OS/3. scheduler>)`) được đổi thành route của app,
   * nhờ hàm `resolveDocLink` truyền vào qua env. Link tới file không phải trang
   * thì trỏ thẳng vào raw URL. Anchor `#...` và URL tuyệt đối giữ nguyên.
   */
  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx]
    const href = token.attrGet("href")
    const resolve = env?.resolveDocLink

    if (href && typeof resolve === "function" && !href.startsWith("#")) {
      const target = resolve(href)

      if (target?.route) {
        // data-route để MarkdownViewer điều hướng bằng router thay vì reload.
        token.attrSet("href", `#${target.route}`)
        token.attrSet("data-route", target.route)
        token.attrJoin("class", "md-doc-link")
      } else if (target?.external && target.href !== href) {
        token.attrSet("href", target.href)
        token.attrSet("target", "_blank")
        token.attrSet("rel", "noopener noreferrer")
      }
    }

    return self.renderToken(tokens, idx, options)
  }

  /**
   * Thêm đoạn hook khi render img, chuyển đường dẫn relative thành absolute.
   * Phần còn lại giao cho rule mặc định để giữ alt text của ảnh.
   */
  const defaultImage = md.renderer.rules.image
  md.renderer.rules.image = (tokens, idx, options, env, self) => {
    const token = tokens[idx]
    const src = token.attrGet("src")

    if (src) token.attrSet("src", resolveRelativeUrl(src, env))

    return defaultImage(tokens, idx, options, env, self)
  };

  function render(md_text, md_url, { resolveDocLink } = {}) {

    const env = { toc: [], baseUrl: new URL("./", md_url).href, resolveDocLink }
    const html = md.render(md_text, env)

    return { html, toc: env.toc || [] }
  }

  return { render }
}
