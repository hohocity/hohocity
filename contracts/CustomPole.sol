// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import "./NorthPole.sol";

// One-shot constructor, paid only with native HYPE. No external approvals from
// the sender. Every leg must settle before the fixed factory can take a seed.
contract CustomPole {
    struct Hop { address currency; uint24 fee; int24 spacing; address hooks; bytes data; }
    struct Row { address token; uint128 units; uint128 cap; Hop[] path; }
    struct Swap { address token; Hop[] path; uint256[] limits; uint128 amount; uint128 maximum; }
    Router constant ROUTER=Router(0xA13f7611115752DEB2B13813BDDE16A5073e4b45);
    Factory constant FACTORY=Factory(0x8263E6DA770ee872c48A57E934Fc633f519205ab);
    address constant HOOK=0x6b1216A40B65c83e9c9e18a562C446697B8cf8EC;
    address constant WRAPPED=0xbA876237B0F021A6c6D852d6c26E107997cC5E81;
    function swap(Row memory r) private pure returns(bytes memory){
        require(r.path.length>0 && r.path.length<=5 && r.path[0].currency==address(0),"route");
        for(uint256 k;k<r.path.length;k++){
            Hop memory h=r.path[k];
            require(h.currency!=r.token && h.spacing>0 && h.spacing<=32767 &&
                (h.fee<=1_000_000 || h.fee==8388608),"pool");
            for(uint256 j;j<k;j++)require(r.path[j].currency!=h.currency,"cycle");
            require(h.data.length==0 && (h.hooks==address(0)||h.hooks==HOOK),"venue");
        }
        bytes[] memory inputs=new bytes[](3);
        inputs[0]=abi.encode(Swap(r.token,r.path,new uint256[](0),r.units,r.cap));
        inputs[1]=abi.encode(address(0),uint256(r.cap));
        inputs[2]=abi.encode(r.token,uint256(r.units));
        return abi.encode(hex"090c0f",inputs);
    }
    constructor(string memory name,string memory symbol,Row[] memory rows,uint256 mask,uint256 deadline) payable {
        require(bytes(name).length!=0 && bytes(symbol).length!=0,"identity");
        uint256 n=rows.length;
        require(block.chainid==99901 && block.timestamp<=deadline && n>=2 && n<=16 && mask>>n==0,"bounds");
        address[] memory assets=new address[](n);
        uint256[] memory units=new uint256[](n);
        uint256 count;uint256 spend;uint256 wrap;
        for(uint256 i;i<n;i++){
            Row memory row=rows[i];
            require(row.token>(i==0?address(0):assets[i-1]) && row.units>=1e6 && row.cap>0,"asset");
            assets[i]=row.token;units[i]=row.units;spend+=row.cap;
            if(row.token==WRAPPED){
                require(row.cap==row.units && row.path.length==0,"wrap");wrap=row.units;
            }else count++;
        }
        require(msg.value==spend+spend/100,"budget");
        if(wrap!=0)Token(WRAPPED).deposit{value:wrap}();
        bytes memory commands=new bytes(count+1);
        bytes[] memory orders=new bytes[](count+1);
        uint256 j;
        for(uint256 i;i<n;i++)if(assets[i]!=WRAPPED){
            commands[j]=0x10;orders[j++]=swap(rows[i]);
        }
        commands[count]=0x04;
        orders[count]=abi.encode(address(0),address(1),uint256(0));
        ROUTER.execute{value:spend-wrap}(commands,orders,deadline);
        Settlement.issue(FACTORY,name,symbol,assets,units,mask);
        for(uint256 i;i<n;i++){
            Token token=Token(assets[i]);
            uint256 extra=token.balanceOf(address(this));
            if(extra>0)Settlement.deliver(token,extra);
        }
        Settlement.settleFee(spend);
        assembly ("memory-safe") {return(0,0)}
    }
}

// Native-funded basket purchase. The zap mints directly to the caller.
// Only the pinned Elysium zap and its typed zapIn entry point can be used.
interface BasketZap {
    struct Key { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }
    struct Buy { address composite; uint256 shares; Key[][] routes; uint256[] maxSpend; address to; uint256 deadline; }
    function zapIn(Buy calldata buy) external payable returns(uint256[] memory);
}
contract CityBuy {
    constructor(BasketZap.Buy memory buy) payable {
        require(block.chainid==99901 && msg.sender==buy.to && buy.shares!=0 && block.timestamp<=buy.deadline,"order");
        uint256 limit;
        for(uint256 i=0;i<buy.maxSpend.length;i++)limit+=buy.maxSpend[i];
        require(limit!=0 && msg.value==limit+limit/100,"limit");
        Token share=Token(buy.composite);
        uint256 beforeBalance=share.balanceOf(msg.sender);
        uint256[] memory amounts=BasketZap(address(bytes20(hex"8d92c4691a737840c7555fc00fbbb84df5190490"))).zapIn{value:limit}(buy);
        require(share.balanceOf(msg.sender)==beforeBalance+buy.shares,"mint");
        require(amounts.length==buy.maxSpend.length,"spends");
        uint256 spent;
        for(uint256 i=0;i<amounts.length;i++){
            require(amounts[i]<=buy.maxSpend[i],"cap");
            spent+=amounts[i];
        }
        // The zap may send the surplus directly to buy.to.
        Settlement.pay(limit,spent);
        assembly ("memory-safe") {return(0,0)}
    }
}
