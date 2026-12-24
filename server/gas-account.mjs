// Run once on the owner's VPS. Never exports the secret or accepts a seed.
import {generatePrivateKey,privateKeyToAccount} from "viem/accounts";
import {mkdirSync,writeFileSync,statSync} from "node:fs";
import {homedir} from "node:os";
const dir=homedir()+"/.config/hoho-rounds";
process.umask(0o077);
mkdirSync(dir,{recursive:true,mode:0o700});
if((statSync(dir).mode&0o077)!==0)throw Error("Need a private directory");
const key=generatePrivateKey(),addr=privateKeyToAccount(key).address;
writeFileSync(dir+"/gas.key",key,{flag:"wx",mode:0o600});
writeFileSync(dir+"/address",addr+"\n",{flag:"wx",mode:0o600});
console.log("Gas-only operator",addr);
