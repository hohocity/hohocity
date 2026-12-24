import {preview} from 'vite';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const server=await preview({preview:{host:'127.0.0.1',port:5393}});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--use-angle=d3d11','--enable-gpu']});
try{
 const p=await browser.newPage({viewport:{width:1440,height:850}});
 const creator="0x48452e9289b9d8dcc3ab7b60bfa4306546aa9325";
 const token={creator,address:'0x'+'1'.repeat(40),symbol:'SACK',launchTx:'0x'+'f'.repeat(64),priceUsd:.01234,holders:77,marketCapUsd:1234000,volume24hUsd:101234,quote:"HYPE",creatorFee:6000,claimable:"500"};
 let invalid=true;
 await p.route("**/official-sack.json",r=>r.fulfill({json:{creator,asOf:Date.now(),status:'verified',token:{...token,creator:invalid?token.address:creator}}}));
 const base=server.resolvedUrls.local[0];
 await p.goto(base+'?sack');await p.getByText(/Verification unavailable/).waitFor();assert.equal(await p.locator(".official-seal").count(),0);
 invalid=false;await p.reload();await p.locator(".official-seal").waitFor();
 await p.goto(base+"?market");await p.locator(".sack-pin .official-seal").waitFor({timeout:90000});
 assert.equal(await p.locator(".listings>button:first-child").count(),1);
 await p.locator(".sack-pin").click();
 await p.locator(".sk-detail .official-seal").waitFor();
 await p.getByRole('button',{name:'SACK',exact:true}).click();
 assert.equal(await p.locator(".sk-detail .official-seal").count(),0);
 console.log("PASS distinct token vs composite, creator rejection, official dashboard badge, pinned listing and profile")
}finally{await browser.close();await server.close()}
