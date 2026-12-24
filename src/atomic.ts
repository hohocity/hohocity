// EIP-5792. Only use an existing atomic capability, never ask the wallet
// to upgrade an account or silently fall back to sequential submissions.
import {toHex,type Address,type Hash} from "viem";
import type {Call} from "./router.ts";
export type AtomicProvider={request:(arg:{method:string;params?:unknown[]})=>Promise<unknown>};
const chainId=toHex(99901);
export async function supportsAtomic(provider:AtomicProvider|undefined,account:Address){
 if(!provider)return false;
 try{
   const result=await provider.request({method:"wallet_getCapabilities",params:[account,[chainId]]}) as Record<string,{atomic?:{status:string}}>;
   return result?.[chainId]?.atomic?.status==="supported";
 }catch{return false}
}
export async function sendAtomic(provider:AtomicProvider,account:Address,calls:Call[],expires:number,onPending:(id:string)=>void){
 if(calls.length<2||calls.some(c=>!c.to||c.value!==0n))throw Error("Invalid settlement batch.");
 if(!await supportsAtomic(provider,account))throw Error("This wallet cannot batch this order atomically. Switch to a compatible wallet.");
 const [active]=await provider.request({method:"eth_accounts"}) as Address[];
 if(active?.toLowerCase()!==account.toLowerCase()||Number(await provider.request({method:"eth_chainId"}))!==99901)throw Error("Account or network changed.");
 if(Date.now()>=expires)throw Error("Quote expired. Review again.");
 const result=await provider.request({method:"wallet_sendCalls",params:[{
    version:"2.0.0",chainId,from:account,atomicRequired:true,
    calls:calls.map(({to,value,data})=>({to,value:toHex(value),data}))
 }]}) as {id:string};
 const id=typeof result==="string"?result:result?.id;
 if(!id)throw Error("Wallet returned no batch ID. Check activity before retrying.");
 onPending(id);
 const until=Date.now()+120000;
 while(Date.now()<until){
   const status=await provider.request({method:"wallet_getCallsStatus",params:[id]}) as {
    status:number;chainId:string;atomic:boolean;receipts?:{transactionHash:Hash;status:string}[]
   };
   if(status.status===200){
     const r=status.receipts?.[0];
     if(!status.atomic||Number(status.chainId)!==99901||!r||Number(r.status)!==1||!/^0x[0-9a-f]{64}$/i.test(r.transactionHash)||status.receipts?.some(other=>other.transactionHash!==r.transactionHash))
       throw Error("Unverified wallet batch. Check wallet activity.");
     return r.transactionHash;
   }
   if(status.status!==100)throw Error("Wallet batch unsuccessful. Check wallet activity.");
   await new Promise(resolve=>setTimeout(resolve,1600));
 }
 throw Error("Wallet confirmation pending. Check wallet activity.");
}
