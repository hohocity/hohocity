// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

interface Token {
    function approve(address,uint256) external returns(bool);
    function transfer(address,uint256) external returns(bool);
    function balanceOf(address) external view returns(uint256);
    function allowance(address,address) external view returns(uint256);
    function deposit() external payable;
}
interface Factory {
    function create(string calldata,string calldata,address[] calldata,uint256[] calldata,uint256) external returns(address);
}
interface Router {
    function execute(bytes calldata,bytes[] calldata,uint256) external payable;
}

// Only standard, exact-transfer assets. Any short credit unwinds the entire launch.
library Settlement {
    event PlatformFee(address indexed recipient,uint256 spent,uint256 amount);
    function settleFee(uint256 limit) internal {
        // Exact-output swaps refund their surplus here. Only the actual
        // cost is charged. No fee is collected on gas or refunded funds.
        uint256 unused=address(this).balance;
        uint256 spent=unused>msg.value?0:msg.value-unused;
        pay(limit,spent);
    }
    function pay(uint256 limit,uint256 spent) internal {
        require(spent<=limit && msg.value==limit+limit/100,"fee cap");
        uint256 due=spent/100;
        address payable recipient=payable(0x62D69839565726f9bdb1c3822bf95e3A0765da26);
        address vault=0xac1e9046eE3ebb2441b9B97715311F29A27894ba;
        if(vault.codehash==0xd06a5646751ed834be03dccba849e842136fdef3fb9a114fcac39537d20772cd)recipient=payable(vault);
        if(due!=0){
            (bool paid,)=recipient.call{value:due}("");
            require(paid,"fee");
        }
        emit PlatformFee(recipient,spent,due);
        if(address(this).balance!=0){
            (bool ok,)=payable(msg.sender).call{value:address(this).balance}("");
            require(ok,"refund");
        }
    }
    function deliver(Token token,uint256 amount) internal {
        uint256 beforeBalance=token.balanceOf(msg.sender);
        require(token.transfer(msg.sender,amount) &&
            token.balanceOf(msg.sender)==beforeBalance+amount &&
            token.balanceOf(address(this))==0,"delivery");
    }

    function issue(Factory factory,string memory name,string memory symbol,address[] memory assets,uint256[] memory units,uint256 mask) internal {
        uint256[] memory beforeBalances=new uint256[](assets.length);
        for(uint256 i;i<assets.length;i++){
            Token token=Token(assets[i]);
            beforeBalances[i]=token.balanceOf(address(this));
            require(beforeBalances[i]>=units[i] && token.approve(address(factory),units[i]),"seed");
        }
        Token share=Token(factory.create(name,symbol,assets,units,mask));
        require(share.balanceOf(address(this))==999e15,"shares");
        for(uint256 i;i<assets.length;i++){
            Token token=Token(assets[i]);
            require(token.balanceOf(address(this))==beforeBalances[i]-units[i] &&
                token.allowance(address(this),address(factory))==0,"factory settlement");
        }
        deliver(share,999e15);
    }
}

// Transaction initcode only. No administrator, persistent runtime or access
// to sender allowances. Exact-output paths are fixed to Montra on Elysium.
contract NorthPole {
    struct Hop { address currency; uint24 fee; int24 spacing; address hooks; bytes data; }
    struct Swap { address token; Hop[] path; uint256[] limits; uint128 amount; uint128 maximum; }
    Router constant ROUTER=Router(0xA13f7611115752DEB2B13813BDDE16A5073e4b45);
    Factory constant FACTORY=Factory(0x8263E6DA770ee872c48A57E934Fc633f519205ab);
    address constant HOOK=0x6b1216A40B65c83e9c9e18a562C446697B8cf8EC;

    function leg(address[] memory a,uint256 i,uint128 amount,uint128 cap) private pure returns(bytes memory) {
        bool viaK=i==0||i==2||i==3||i==7;
        Hop[] memory path=new Hop[](i==2?3:(i==0||i==3)?2:1);
        path[0]=viaK?Hop(address(0),3000,60,address(0),""):Hop(address(0),8388608,200,HOOK,"");
        if(path.length>1)path[1]=Hop(a[7],8388608,200,HOOK,"");
        if(i==2)path[2]=Hop(a[0],8388608,200,HOOK,"");
        bytes[] memory inputs=new bytes[](3);
        inputs[0]=abi.encode(Swap(a[i],path,new uint256[](0),amount,cap));
        inputs[1]=abi.encode(address(0),uint256(cap));
        inputs[2]=abi.encode(a[i],uint256(amount));
        return abi.encode(hex"090c0f",inputs);
    }

    constructor(string memory name,string memory symbol,uint128[8] memory quantities,uint128[8] memory caps,uint256 deadline) payable {
        require(block.chainid==99901 && block.timestamp<=deadline,"window");
        address[8] memory list=[0x063F7Cc5339f92a5FD7BaF3D22233044FdA1F327,0x0d442948A8748F0296aF853c85EC054D875c010f,0x50406a751c7daF490b38E4cA118243C2e3b6FaFc,0x547A2a9C5AF6E4372EAD794e80EaF3F42dbBaaaC,0x597E37295E8Ee74d55969def5007dD5Afb3A6b2a,0xbA876237B0F021A6c6D852d6c26E107997cC5E81,0xd662D66eC991A3eae4EcBdA34327264c53d4cF38,0xe45a355d9e9cAd2aD85F2d03E3eE3102A036acF0];
        bool launch=bytes(symbol).length!=0;
        address[] memory assets=new address[](8);
        uint256[] memory units=new uint256[](8);
        uint256 spend;
        uint256 count;
        for(uint256 i;i<8;i++){
            assets[i]=list[i];
            units[i]=quantities[i];
            require((units[i]==0)==(caps[i]==0) && (!launch || units[i]>=1e6),"amount");
            if(i!=5 && caps[i]>0)count++;
            spend+=caps[i];
        }
        require(launch ? bytes(name).length!=0 : bytes(name).length==0,"name");
        require(spend!=0 && spend+spend/100==msg.value && caps[5]==units[5],"budget");
        if(units[5]>0)Token(assets[5]).deposit{value:units[5]}();
        if(count!=0){
            bytes memory commands=new bytes(count+1);
            bytes[] memory orders=new bytes[](count+1);
            uint256 j;
            for(uint256 i;i<8;i++)if(i!=5 && caps[i]>0){
                commands[j]=0x10;
                orders[j++]=leg(assets,i,quantities[i],caps[i]);
            }
            commands[count]=0x04;
            orders[count]=abi.encode(address(0),address(1),uint256(0));
            ROUTER.execute{value:spend-units[5]}(commands,orders,deadline);
        }
        if(launch)Settlement.issue(FACTORY,name,symbol,assets,units,95);
        for(uint256 i;i<8;i++){
            Token token=Token(assets[i]);
            uint256 remaining=token.balanceOf(address(this));
            require(launch || remaining>=units[i],"short");
            if(remaining!=0)Settlement.deliver(token,remaining);
        }
        Settlement.settleFee(spend);
        assembly ("memory-safe") { return(0,0) }
    }
}
