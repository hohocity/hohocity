import {preview} from "vite";
import {chromium} from "playwright-core";
import assert from "node:assert/strict";
const server=await preview({preview:{host:"127.0.0.1",port:5348}});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:["--disable-webgl"]});
try{
 const page=await browser.newPage({viewport:{width:1300,height:760}});
 page.on("pageerror",e=>{console.error(e);process.exitCode=1});
 await page.goto(process.env.LITE_URL||server.resolvedUrls.local[0],{waitUntil:"domcontentloaded"});
 // Five quiet attempts behind the loading screen come first.
 await page.locator(".loader").waitFor();
 assert.equal(await page.getByText(/WebGL/i).count(),0);
 await page.getByText("Try again",{exact:true}).waitFor({timeout:40000});
 assert.equal(await page.getByText(/WebGL/i).count(),0);
 assert.equal(await page.getByText(/Open Lite/).count(),0);
 console.log("PASS 3D blocked: quiet retries, then a plain explanation");
}finally{await browser.close();await server.close()}
