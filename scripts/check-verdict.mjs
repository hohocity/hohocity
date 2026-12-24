import {createServer} from 'vite';
import {chromium} from 'playwright-core';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const server=await createServer({server:{host:'127.0.0.1',port:5268,hmr:false,watch:null},logLevel:"error"});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:["--disable-webgl"]});
try{
 await server.listen();
 const page=await browser.newPage();
 page.on("pageerror",e=>{console.error(e);process.exitCode=1});
 await page.goto(server.resolvedUrls.local[0]+"?verdict",{waitUntil:"domcontentloaded"});
 await page.locator(".verdict").waitFor();
 const src=await page.evaluate(async()=>{
  const {paintCard}=await import("/src/game/verdictArt.ts");
  const canvas=document.createElement("canvas");await paintCard(canvas);return canvas.toDataURL("image/jpeg",.96);
 });
 writeFileSync("public/share.jpg",Buffer.from(src.split(",")[1],"base64"));
 for(const n of [0,1]){
  await page.route("https://rpc.montramarkets.xyz/**",r=>{const {id,method}=r.request().postDataJSON();
    return r.fulfill({json:{jsonrpc:"2.0",id,result:method==="eth_blockNumber"?"0x123456":"0x"+BigInt(n*1e18).toString(16).padStart(64,"0")},headers:{"Access-Control-Allow-Origin":"*"}})});
  await page.getByLabel("Public wallet address").fill("0x"+String(n+1).repeat(40));
  await page.getByText("Check the list").click();
  await page.getByText("Save PNG").waitFor({timeout:18000});
  assert.ok((await page.locator(".verdict img").getAttribute("alt")).includes(n?"Nice":"Naughty"));
  assert.ok((await page.locator("form[method=post]").getAttribute("action")).includes("/v/publish"));
  await page.locator(".verdict img").screenshot({path:"production/qa/verdict-"+n+".jpg"});
 }
 console.log("PASS share artwork, both verdicts, PNG and X intent");
}finally{await browser.close();await server.close()}
