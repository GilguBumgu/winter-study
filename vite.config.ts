import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { readFileSync, readdirSync } from 'node:fs'
import { univUpdates } from './scripts/univ-updates.mjs'

// 빌드할 때 서비스 워커(sw.js)와 미리 캐시할 파일 목록(asset-manifest.json)을 만든다.
// 캐시 이름에 빌드 시각을 넣어서, 새로 배포하면 아이패드 앱도 새 파일로 갈아탄다.
// GitHub Pages는 https://<아이디>.github.io/winter-study/ 아래에서 열리므로 BASE=/winter-study/ 로 빌드한다(Vercel 등은 기본 '/')
const base = process.env.BASE ?? '/'

function pwa(): Plugin {
  return {
    name: 'winter-study-pwa',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const files = Object.keys(bundle).filter((f) => f.startsWith('assets/')).map((f) => `${base}${f}`)
      this.emitFile({ type: 'asset', fileName: 'asset-manifest.json', source: JSON.stringify(files) })
      const sw = readFileSync(new URL('./pwa/sw.js', import.meta.url), 'utf8')
        .replace('__BUILD__', Date.now().toString(36))
        .replaceAll('__BASE__', base)
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: sw })
    },
  }
}

// 교재 PDF를 그릴 때 쓰는 pdf.js 부속 파일(한글 글꼴 표 등)을 pdfjs/ 아래로 같이 내보낸다. 필요할 때만 받음
const PDFJS = new URL('./node_modules/pdfjs-dist/', import.meta.url)
function pdfjsFiles(): Plugin {
  const dirs = ['cmaps', 'standard_fonts', 'wasm']
  return {
    name: 'pdfjs-files',
    generateBundle() {
      for (const d of dirs) for (const f of readdirSync(new URL(`${d}/`, PDFJS))) this.emitFile({ type: 'asset', fileName: `pdfjs/${d}/${f}`, source: readFileSync(new URL(`${d}/${f}`, PDFJS)) })
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = req.url?.match(/\/pdfjs\/(cmaps|standard_fonts|wasm)\/([\w.-]+)$/)
        if (!m) return next()
        try { res.end(readFileSync(new URL(`${m[1]}/${m[2]}`, PDFJS))) } catch { next() }
      })
    },
  }
}

// 대학 자료를 고친 기록(성적 화면의 '대학 자료 업데이트')
function univLog(): Plugin {
  return {
    name: 'univ-updates',
    generateBundle() { this.emitFile({ type: 'asset', fileName: 'univ-updates.json', source: JSON.stringify(univUpdates()) }) },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.split('?')[0].endsWith('/univ-updates.json')) return next()
        res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(univUpdates()))
      })
    },
  }
}

export default defineConfig({
  base,
  plugins: [react(), pwa(), pdfjsFiles(), univLog()],
})
