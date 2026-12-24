// npx vite build -c scripts/exchange-bench/vite.config.ts
import react from "@vitejs/plugin-react";
import {defineConfig} from "vite";
import game from "../../vite.config.ts";
export default defineConfig({root:"scripts/exchange-bench",base:"/",publicDir:false,plugins:[react()],define:game.define,build:{outDir:process.env.BENCH_OUT??"../../dist-bench",emptyOutDir:true,target:"es2022",assetsInlineLimit:0,chunkSizeWarningLimit:2000}});
