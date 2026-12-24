// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

// Sells or redeems basket shares for an ordinary wallet. The seller first approves the exact number of shares to the
// address this one-time contract will get: their own next contract address, which nobody else can ever deploy to.
// It takes the shares, pays 1% of them to the city, and has Montra send everything else straight to the seller.
// It leaves no code, no approval and no balance behind.
interface Share {
    function transferFrom(address,address,uint256) external returns(bool);
    function transfer(address,uint256) external returns(bool);
    function approve(address,uint256) external returns(bool);
    function allowance(address,address) external view returns(uint256);
    function balanceOf(address) external view returns(uint256);
    function redeem(uint256 shares,address to,uint256 skipMask,uint256[] calldata minOut) external returns(uint256[] memory);
}
interface ExitZap {
    struct Key { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }
    struct Sell { address composite; uint256 shares; uint256 skipMask; uint256[] minAssets; Key[][] routes; uint256[] minOut; address to; uint256 deadline; }
    function zapOut(Sell calldata s) external returns(uint256[] memory amounts,uint256[] memory out);
}
contract CityExit {
    event ShareFee(address indexed recipient,address indexed share,uint256 amount);
    // quote: used only in a read-only call. It returns the amounts instead of leaving an empty contract.
    constructor(ExitZap.Sell memory s,uint256 fee,bool cash,bool quote) {
        require(block.chainid==99901 && msg.sender==s.to && s.shares!=0 && block.timestamp<=s.deadline,"order");
        uint256 gross=s.shares+fee;
        require(fee!=0 && fee==gross/100,"fee");
        Share share=Share(s.composite);
        require(share.transferFrom(msg.sender,address(this),gross) && share.balanceOf(address(this))==gross,"shares");
        address recipient=0x62D69839565726f9bdb1c3822bf95e3A0765da26;
        address vault=0xac1e9046eE3ebb2441b9B97715311F29A27894ba;
        if(vault.codehash==0xd06a5646751ed834be03dccba849e842136fdef3fb9a114fcac39537d20772cd)recipient=vault;
        require(share.transfer(recipient,fee),"pay");
        emit ShareFee(recipient,s.composite,fee);
        uint256[] memory amounts;uint256[] memory out;
        if(cash){
            address zap=0x8D92c4691A737840C7555Fc00FbbB84df5190490;
            require(share.approve(zap,s.shares),"approve");
            (amounts,out)=ExitZap(zap).zapOut(s);
            require(share.allowance(address(this),zap)==0,"allowance");
        }else amounts=share.redeem(s.shares,msg.sender,s.skipMask,s.minAssets);
        require(share.balanceOf(address(this))==0 && address(this).balance==0,"left over");
        if(quote){
            bytes memory result=abi.encode(amounts,out);
            assembly ("memory-safe") {return(add(result,32),mload(result))}
        }
        assembly ("memory-safe") {return(0,0)}
    }
}
