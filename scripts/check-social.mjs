import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const site="https://hohocity.xyz/";
const b=await chromium.launch({executablePath:process.env.CHROME_PATH,args:["--disable-webgl"]});
try{
 for(const host of [site,"https://www.hohocity.xyz/"]){
  const headers={"User-Agent":"Twitterbot/1.0"};
  const html=await(await fetch(host,{headers})).text();
  assert.ok(html.includes('name="twitter:image" content="https://hohocity.xyz/share.jpg"'));
  const r=await fetch(host+"share.jpg",{headers});
  assert.equal(r.headers.get("content-type"),"image/jpeg");
  assert.ok(Buffer.from(await r.arrayBuffer()).equals(readFileSync("public/share.jpg")));
  console.log(host,"PASS metadata and JPEG byte match");
 }
 const page=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 page.on("pageerror",e=>{console.error(e);process.exitCode=1});
 await page.goto(site+"?verdict=0x000000000000000000000000000000000000dead",{waitUntil:"domcontentloaded"});
 await page.getByText("Save PNG").waitFor({timeout:32000});
 const dims=await page.locator(".verdict img").evaluate(im=>[im.naturalWidth,im.naturalHeight,document.documentElement.scrollWidth]);
 console.log("PASS mobile live wallet verdict",dims);
 assert.deepEqual(dims,[1200,630,390]);
 await page.screenshot({path:"production/qa/live-verdict.jpg"});
}finally{await b.close()}
