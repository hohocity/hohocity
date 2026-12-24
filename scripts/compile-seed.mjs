import fs from "node:fs";
import solc from "solc";
import assert from "node:assert/strict";
const content=fs.readFileSync("contracts/NorthPole.sol","utf8");
const result=JSON.parse(solc.compile(JSON.stringify({language:"Solidity",sources:{"NorthPole.sol":{content},"CustomPole.sol":{content:fs.readFileSync("contracts/CustomPole.sol","utf8")},"CityExit.sol":{content:fs.readFileSync("contracts/CityExit.sol","utf8")}},settings:{
  viaIR:true,evmVersion:"paris",optimizer:{enabled:true,runs:100},metadata:{bytecodeHash:"none"},
  outputSelection:{"*":{"*":["evm.bytecode.object"]}}
}})));
for(const e of result.errors??[])console.log(e.formattedMessage);
for(const [key,path] of [["NorthPole","src/assembler.json"],["CustomPole","src/custom-init.json"],["CityBuy","src/buy-init.json"],["CityExit","src/exit-init.json"]]){
const init="0x"+result.contracts[(key==="CityBuy"?"CustomPole":key)+".sol"][key].evm.bytecode.object;
if(process.argv.includes("--write="+key))fs.writeFileSync(path,JSON.stringify({init})+"\n");
assert.ok(JSON.parse(fs.readFileSync(path)).init===init,"Rebuild the constructor after reviewing source changes");
console.log("Verified initcode",solc.version(),(init.length-2)/2,"bytes");
}
