import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: { dedupe: ['react', 'react-dom', 'lucide-react'] },
  // The design guard test reads the source of hq and console-web, beside this folder.
  server: { fs: { allow: ['..'] } },
  test: {
    environment: 'jsdom',
    // At most 4 test processes at once (VITEST_MAX_WORKERS overrides), as in console-web/.
    maxWorkers: Number(process.env.VITEST_MAX_WORKERS) || 4,
    exclude: ['**/node_modules/**', 'dist/**'],
    // The tokens' contrast test reads them; every other stylesheet stays empty in a test.
    css: { include: [/tokens\.css/] },
    setupFiles: ['./vitest.setup.ts'],
  },
})
