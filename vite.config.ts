import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

type Regra = { source: string; headers: { key: string; value: string }[] }

// o servidor local nao aplicava os cabecalhos da vercel.json, entao o CSP so
// existia em producao e nenhum teste passava por ele. foi assim que um CSP
// bloqueando WebAssembly chegou no ar com 152 testes verdes
const cabecalhosDaVercel = () => {
  const regras = JSON.parse(readFileSync('./vercel.json', 'utf8')).headers as Regra[]

  return {
    name: 'cabecalhos-da-vercel',
    configurePreviewServer(servidor: {
      middlewares: {
        use: (fn: (req: { url?: string }, res: ResPreview, next: () => void) => void) => void
      }
    }) {
      servidor.middlewares.use((req, res, next) => {
        const caminho = (req.url ?? '/').split('?')[0]

        // na ordem do arquivo, igual a vercel: a regra de baixo sobrescreve
        for (const regra of regras) {
          if (!new RegExp(`^${regra.source}$`).test(caminho)) continue
          for (const { key, value } of regra.headers) res.setHeader(key, value)
        }

        next()
      })
    }
  }
}

type ResPreview = { setHeader: (chave: string, valor: string) => void }

export default defineConfig({
  plugins: [react(), tailwindcss(), cabecalhosDaVercel()],
  worker: { format: 'es' },

  // a pasta e2e e do playwright, que sobe o site de verdade e clica nele.
  // sem isso o vitest tentava rodar esses arquivos junto com os outros
  test: { exclude: ['e2e/**', 'node_modules/**', 'dist/**'] }
})
