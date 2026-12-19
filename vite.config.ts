import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv, type Plugin } from 'vite'

/**
 * 링크 미리보기 이미지는 절대 주소여야 카카오톡 등이 읽는다.
 * VITE_SITE_URL(직접 지정) → Vercel 운영 도메인 순으로 사이트 주소를 정해 og:image 를 바꾼다.
 */
function ogAbsoluteUrl(mode: string): Plugin {
  const env = loadEnv(mode, process.cwd(), '')
  const vercel = env.VERCEL_PROJECT_PRODUCTION_URL
  const site = (env.VITE_SITE_URL || (vercel ? `https://${vercel}` : '')).replace(/\/$/, '')
  return {
    name: 'og-absolute-url',
    transformIndexHtml(html) {
      if (!site) return html
      return html
        .replace('content="/og.jpg"', `content="${site}/og.jpg"`)
        .replace('<meta property="og:type"', `<meta property="og:url" content="${site}/" />\n    <meta property="og:type"`)
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react(), tailwindcss(), ogAbsoluteUrl(mode)],
}))
