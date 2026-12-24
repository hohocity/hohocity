import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
const b=parseInt((await(await fetch("https://rpc.montramarkets.xyz",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:1,jsonrpc:"2.0",method:"eth_blockNumber",params:[]})})).json()).result,16);
const origin='https://hohocity.xyz', headers={'user-agent':'Twitterbot/1.0'}, urls=new Set()
for(const wallet of ['0x'+'0'.repeat(36)+'dead','0x'+'1'.repeat(40)]){
 const r=await fetch(origin+'/v/publish',{method:'POST',headers:{origin},body:new URLSearchParams({wallet,block:b}),redirect:'manual'})
 assert.equal(r.status,303,await r.text())
 const location=new URL(r.headers.get('location'))
 assert.equal(location.host,'twitter.com')
 const url=location.searchParams.get('url')
 assert.ok(url.startsWith(origin+'/v/'))
 const html=await (await fetch(url,{headers})).text()
 for(const tag of ['twitter:image','og:image'])assert.ok(html.includes(tag+'" content="'+url+'.jpg"'))
 const jpg=await fetch(url+'.jpg',{headers})
 assert.equal(jpg.headers.get('content-type'),'image/jpeg')
 const bytes=Buffer.from(await jpg.arrayBuffer())
 assert.ok(bytes.length>100000)
 await writeFile('production/qa/personalized'+urls.size+'.jpg',bytes)
 console.log(url,bytes.length)
 urls.add(url)
}
assert.equal(urls.size,2)
