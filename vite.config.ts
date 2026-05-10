import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

const packageJson = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf-8'),
) as { version?: string }

const normalizeBasePath = (rawValue?: string) => {
  const trimmedValue = rawValue?.trim()
  if (!trimmedValue || trimmedValue === '/') {
    return '/'
  }

  return `/${trimmedValue.replace(/^\/+|\/+$/g, '')}/`
}

export default defineConfig(() => {
  const basePath = normalizeBasePath(process.env.PAGES_BASE_PATH)
  const iconPath = (fileName: string) => `${basePath}${fileName}`

  return {
    base: basePath,
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'pwa-192.png', 'pwa-512.png'],
        manifest: {
          name: '礼尚往来',
          short_name: '礼簿',
          description: '离线可安装的礼簿查询、核实与导出工具',
          theme_color: '#8a3d2f',
          background_color: '#f7efe2',
          display: 'standalone',
          start_url: basePath,
          scope: basePath,
          icons: [
            {
              src: iconPath('pwa-192.png'),
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: iconPath('pwa-512.png'),
              sizes: '512x512',
              type: 'image/png',
            },
            {
              src: iconPath('pwa-512.png'),
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
          navigateFallback: 'index.html',
        },
        devOptions: {
          enabled: true,
        },
      }),
    ],
    define: {
      __APP_VERSION__: JSON.stringify(packageJson.version ?? '0.1.0'),
    },
    test: {
      environment: 'node',
      globals: true,
      include: ['src/**/*.test.{ts,tsx}'],
    },
  }
})
