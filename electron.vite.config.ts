import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const alias = {
  '@shared': resolve(__dirname, 'src/shared'),
  '@content': resolve(__dirname, 'content')
}

export default defineConfig({
  // Main process: runs in Node with full OS access.
  main: {
    resolve: { alias },
    build: {
      outDir: 'out/main',
      // Two entry files: the app itself, and the child process the supervisor launches.
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
          'lab-server': resolve(__dirname, 'src/main/children/lab-server.ts')
        }
      }
    }
  },
  // Preload: a SANDBOXED preload must be a single CommonJS file, because a
  // sandboxed preload cannot load other files with require().
  preload: {
    resolve: { alias },
    build: {
      outDir: 'out/preload',
      rollupOptions: { output: { format: 'cjs', entryFileNames: '[name].js' } }
    }
  },
  // Renderer: an ordinary web page. React + Tailwind.
  renderer: {
    resolve: { alias },
    plugins: [react(), tailwindcss()],
    build: { outDir: 'out/renderer' }
  }
})
