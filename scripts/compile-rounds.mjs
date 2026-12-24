import fs from "node:fs";
import solc from "solc";
export function compile(extra=""){
 const content=fs.readFileSync("contracts/SackRounds.sol","utf8")+"\n"+extra;
 const o=JSON.parse(solc.compile(JSON.stringify({language:"Solidity",sources:{"SackRounds.sol":{content}},settings:{viaIR:true,evmVersion:"paris",optimizer:{enabled:true,runs:100},outputSelection:{"*":{"*":["abi","evm.bytecode.object","evm.deployedBytecode.object"]}}}})));
 for(const e of o.errors??[])if(e.severity==="error")throw Error(e.formattedMessage);
 return o.contracts["SackRounds.sol"]
}
if(process.argv[1]?.endsWith("compile-rounds.mjs")){
 const c=compile().SackRounds;console.log("SackRounds",solc.version(),c.evm.bytecode.object.length/2);
 fs.writeFileSync("production/SackRounds.json",JSON.stringify({abi:c.abi,bytecode:"0x"+c.evm.bytecode.object}))
}
