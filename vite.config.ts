import { execSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'

function getAppVersion(): string {
  const pkg = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')
  ) as { version?: string }
  return pkg.version ?? '0.0.0'
}

function getGitCommit(): string {
  try {
    return execSync('git rev-parse --short HEAD', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return 'dev'
  }
}

function stampServiceWorker(): Plugin {
  let outDir = 'dist'
  return {
    name: 'stamp-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const swPath = path.join(outDir, 'sw.js')
      if (!fs.existsSync(swPath)) return

      const shellUrls = new Set<string>([
        './',
        './index.html',
        './manifest.webmanifest',
        './favicon.ico',
      ])

      for (const dir of ['assets', 'icons', 'audio']) {
        const fullDir = path.join(outDir, dir)
        if (!fs.existsSync(fullDir)) continue
        for (const entry of fs.readdirSync(fullDir)) {
          const fullFile = path.join(fullDir, entry)
          if (fs.statSync(fullFile).isFile()) {
            shellUrls.add(`./${dir}/${entry}`)
          }
        }
      }

      const sorted = [...shellUrls].sort()
      const hash = crypto.createHash('sha256')
      for (const rel of sorted) {
        const file = path.join(
          outDir,
          rel === './' ? 'index.html' : rel.slice(2)
        )
        if (fs.existsSync(file) && fs.statSync(file).isFile()) {
          hash.update(rel)
          hash.update(fs.readFileSync(file))
        }
      }
      const buildId = hash.digest('hex').slice(0, 10)

      let sw = fs.readFileSync(swPath, 'utf8')
      sw = sw.replace(
        "const SHELL_CACHE = 'sgc-shell-dev'",
        `const SHELL_CACHE = 'sgc-shell-${buildId}'`
      )
      sw = sw.replace(
        /const SHELL_URLS = \[[^\]]*\]/,
        `const SHELL_URLS = ${JSON.stringify(sorted)}`
      )
      fs.writeFileSync(swPath, sw, 'utf8')
    },
  }
}

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(getAppVersion()),
    __GIT_COMMIT__: JSON.stringify(getGitCommit()),
  },
  plugins: [stampServiceWorker()],
  server: {
    host: true,
    port: 5173,
    open: false,
  },
})
