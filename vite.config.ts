import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import {existsSync} from "node:fs";
import {gzipSync} from "node:zlib";
import {bootFiles} from "./src/game/bootList.ts";

// Size of each file on disk and on the wire, for both texture sets.
const sizes=Object.fromEntries(bootFiles().flatMap(p=>[p,p.replace(/^\/game\//,"/game/lite/"),p.replace("/ph/tex/","/ph/lite/")])
  .filter((p,i,all)=>all.indexOf(p)===i&&existsSync("public"+p)).map(p=>{const b=readFileSync("public"+p);return [p,[b.length,/\.glb$/.test(p)?gzipSync(b,{level:6}).length:b.length]]}));

const hash=(path:string)=>JSON.stringify(createHash("sha256").update(readFileSync(path)).digest("hex"));
export default defineConfig({
  plugins: [react(),{
    name:"city-preload",
    transformIndexHtml(html,{bundle}){
      const game=Object.keys(bundle??{}).find(p=>/^assets\/Game-[\w-]+\.js$/.test(p));
      if(!game)return html;
      return html.replace("</head>",`<script>
        if(window.WebGL2RenderingContext&&!/[?&](tx|verdict)(=|&|$)/.test(location.search)){
          const hint=document.createElement('link');
          Object.assign(hint,{rel:'modulepreload',crossOrigin:'anonymous',href:'/${game}'});
          document.head.append(hint);
        }
      </script></head>`);
    }
  }],
  define:{__BOOT_ALL__:JSON.stringify(sizes),__TOWN_HASH__:hash("public/game/town/town.glb"),__TOWN_LITE_HASH__:hash("public/game/lite/town/town.glb")},
  build: { target: "es2022", chunkSizeWarningLimit: 2000, assetsInlineLimit: 0 },
});
