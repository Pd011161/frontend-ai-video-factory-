import path from "path"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"

// v2: frontend and backend are separate deployables now (no dev-server proxy to a same-repo
// backend). The API adapter always talks to an absolute VITE_API_BASE_URL instead of a relative
// "/api" path — see src/lib/api/client.ts.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 5173,
    // Vite rejects requests whose Host header it doesn't recognise (DNS-rebinding guard). A
    // Cloudflare quick tunnel hands out a NEW random *.trycloudflare.com name every restart, so a
    // literal host would have to be re-pasted each time — the leading dot matches any subdomain.
    allowedHosts: [".trycloudflare.com"],
    // DEV ONLY. v2 ships frontend and backend as separate deployables, so a production build must
    // still point VITE_API_BASE_URL at the backend's real origin — nothing here changes that.
    //
    // What this fixes: VITE_API_BASE_URL is baked into the bundle at build time, so an absolute
    // "http://localhost:8090" resolves against the VIEWER's machine. Over a tunnel that is someone
    // else's laptop, and every call fails. Leaving the variable empty makes client.ts emit relative
    // "/api/..." URLs, which this forwards — one tunnel covers both, and no config changes when the
    // tunnel gets a new name.
    proxy: {
      "/api": {
        target: process.env.VITE_DEV_API_TARGET || "http://localhost:8090",
        changeOrigin: true,
      },
    },
  },
})
