import {keccak256,type Hex,type Address} from "viem";
export let treasury:Address="0x62D69839565726f9bdb1c3822bf95e3A0765da26";
export const cityFee=(n:bigint)=>n/100n;
export const charged=(n:bigint)=>n+cityFee(n);
export const budgetAfterFee=(n:bigint)=>n*100n/101n;

export const plannedVault:Address="0xac1e9046eE3ebb2441b9B97715311F29A27894ba";
export const approvedRuntime:Hex="0xd06a5646751ed834be03dccba849e842136fdef3fb9a114fcac39537d20772cd";
export function selectTreasury(code:Hex|undefined){
 if(code&&code!=="0x"&&keccak256(code)===approvedRuntime)treasury=plannedVault;
 else if(treasury===plannedVault)throw Error("Vault verification failed. Retry after checking the network.");
 return treasury
}
