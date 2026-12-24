import {preview} from "vite";
import {chromium} from "playwright-core";
const s=await preview({preview:{host:"127.0.0.1",port:5277}});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:["--use-angle=d3d11","--enable-gpu"]});
try{
 const page=await browser.newPage();
 await page.route("**/assets/Game-*.js",r=>r.fulfill({contentType:"text/javascript",body:"await new Promise(()=>{}); export default ()=>null;"}));
 await page.goto(s.resolvedUrls.local[0],{waitUntil:"domcontentloaded"});
 await page.locator(".loader").waitFor();
 await page.getByText("Slow connection",{exact:false}).waitFor({timeout:25000});
 await page.getByText("Try again",{exact:true}).waitFor({timeout:60000});
 console.log("PASS stalled 3D module offers retry");
}finally{await browser.close();await s.close()}
