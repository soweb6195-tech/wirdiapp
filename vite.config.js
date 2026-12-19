import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, existsSync } from 'node:fs'

// Un numéro par build : l'app installée le compare à /version.json pour se
// mettre à jour toute seule quand une nouvelle version est en ligne.
const VERSION = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'wirdi-version',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ v: VERSION }) })
        // Les icônes sont à la racine du dépôt : on les met en ligne avec l'app.
        for (const f of ['apple-touch-icon.png', 'icon-192.png', 'icon-512.png']) {
          if (existsSync(f)) this.emitFile({ type: 'asset', fileName: f, source: readFileSync(f) })
        }
      },
    },
  ],
  define: { __WIRDI_VERSION__: JSON.stringify(VERSION) },
})
