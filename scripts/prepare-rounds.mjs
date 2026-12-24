// Read-only deployment simulation. This script never signs or submits. It writes the unsigned deployment and carries
// the vault's address and runtime hash into every place that checks them. Then run compile-seed.mjs --write, npm test
// and both builds. The vault goes through the public deterministic deployer, so its address depends only on its code
// and its owner, never on the wallet's transaction count.
import {createPublicClient,http,parseAbi,getCreate2Address,encodeDeployData,keccak256,formatEther,concat} from "viem";
import {readFileSync,writeFileSync} from "node:fs";
import {creator} from "../server/watch-sack.mjs";
import {verifyVenue} from "../src/router.ts";
const p=createPublicClient({transport:http("https://rpc.montramarkets.xyz")}),deployer="0x4e59b44847b379578588920cA78FbF26c0B4956C",salt="0x"+"0".repeat(64);
await verifyVenue(p);
const manager=await p.readContract({address:"0x6b1216a40b65c83e9c9e18a562c446697b8cf8ec",abi:parseAbi(["function poolManager() view returns(address)"]),functionName:"poolManager"});
if(manager.toLowerCase()!=="0xe2e105d3f7209a9da11f83ccf3e7398a753823f1")throw Error("Recheck manager");
if(keccak256(await p.getCode({address:deployer}))!=="0x2fa86add0aed31f33a762c9d88e807c475bd51d0f52bd0955754b2608f7e4989")throw Error("Unexpected deployer");
const file=JSON.parse(readFileSync("production/SackRounds.json","utf8"));
const init=encodeDeployData({...file,args:[manager,creator]}),data=concat([salt,init]),expected=getCreate2Address({from:deployer,salt,bytecode:init});
const {data:runtime}=await p.call({account:creator,data:init});
const {data:made}=await p.call({account:creator,to:deployer,data});
if(!runtime||runtime.length<10000||made?.toLowerCase()!==expected.toLowerCase()||await p.getCode({address:creator})||await p.getCode({address:expected}))throw Error("Check the launch wallet and existing vault before regenerating.");
const gas=await p.estimateGas({account:creator,to:deployer,data}),price=await p.getGasPrice();
const info={expected,runtimeHash:keccak256(runtime),operator:"0x911e3b01df6CBbD9fF4B3D0af98D4C428F2d8940",fromBlock:Number(await p.getBlockNumber()),chainId:99901,account:creator,to:deployer,poolManager:manager,gasUnits:String(gas),value:"0",at:new Date().toISOString(),deploymentDataHash:keccak256(data)};
console.log({expected,hash:info.runtimeHash,gasUnits:String(gas),estimatedHype:formatEther(gas*price),dataHash:info.deploymentDataHash});
writeFileSync("production/SackRounds-unsigned.json",JSON.stringify({...info,data},null,2));
const previous=JSON.parse(readFileSync("production/rounds-config.json","utf8"));
for(const path of ["contracts/NorthPole.sol","src/cityFee.ts"]){
 let text=readFileSync(path,"utf8");
 for(const [a,b] of [[previous.runtimeHash,info.runtimeHash],[previous.vault,expected]]){if(text.split(a).length!==2)throw Error("Expected one "+a+" in "+path);text=text.replace(a,b)}
 writeFileSync(path,text)
}
writeFileSync("production/rounds-config.json",JSON.stringify({...previous,vault:expected,runtimeHash:info.runtimeHash,deployedBlock:info.fromBlock},null,2)+"\n");
