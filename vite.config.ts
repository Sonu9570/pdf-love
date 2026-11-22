import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const securityHeaders = {
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}

function setSecurityHeaders(response: { setHeader: (name: string, value: string) => void }) {
  Object.entries(securityHeaders).forEach(([name, value]) => response.setHeader(name, value))
}

const securityHeadersPlugin: Plugin = {
  name: 'security-headers',
  configureServer(server) {
    server.middlewares.use((_request, response, next) => {
      setSecurityHeaders(response)
      next()
    })
  },
  configurePreviewServer(server) {
    server.middlewares.use((_request, response, next) => {
      setSecurityHeaders(response)
      next()
    })
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), securityHeadersPlugin],
})
