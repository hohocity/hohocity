// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

interface Asset {
    function balanceOf(address) external view returns(uint256);
    function totalSupply() external view returns(uint256);
    function transfer(address,uint256) external returns(bool);
    function burn(uint256) external;
}
interface Zap {
    struct Key {address currency0;address currency1;uint24 fee;int24 tickSpacing;address hooks;}
    struct Buy {address composite;uint256 shares;Key[][] routes;uint256[] maxSpend;address to;uint256 deadline;}
    function zapIn(Buy calldata buy) external payable returns(uint256[] memory);
}
interface Lane {
    function claim(bytes32,address) external;
}
interface Router {
    function execute(bytes calldata,bytes[] calldata,uint256) external payable;
}

interface Permit {
    function approve(address,address,uint160,uint48) external;
}
interface Registry {function isComposite(address) external view returns(bool);}
interface Share {function redeem(uint256,address,uint256,uint256[] calldata) external returns(uint256[] memory);}
interface Wrapped {function withdraw(uint256) external;}

// Every fee becomes HYPE. The worker's network fees come off the top, inside limits the owner
// sets. Once an hour a round splits the rest in two equal halves. One half buys the
// launched token and burns it. The other mints Santa's Sack #44 at the value of the tokens
// inside it, and those shares go to the token's holders in proportion to their balances.
// A balance too small to be worth sending is kept for its holder until it is. No arbitrary call, recipient override or key in the client.
contract SackRounds {
    Asset public constant basket=Asset(0x9671f16FDd4032480D3a5aEb3669aA9FA34707Ee);
    Router public constant router=Router(0xA13f7611115752DEB2B13813BDDE16A5073e4b45);
    Lane public constant lane=Lane(0x6b1216A40B65c83e9c9e18a562C446697B8cf8EC);
    Zap public constant zap=Zap(address(bytes20(hex"8d92c4691a737840c7555fc00fbbb84df5190490")));
    address public immutable owner;
    address public immutable manager;
    Asset public token;
    bytes32 public pool;
    address public operator;
    /// the most HYPE one round may use
    uint128 public cap;
    /// the least a round accepts for each whole HYPE spent on that side
    uint128 public tokenFloor;
    uint128 public basketFloor;
    uint256 public totalBurned;
    uint256 public totalShares;
    uint256 public totalSpent;
    uint256 public totalFuel;
    /// the operator's gas purse: the most it may hold after a refill, and the most it may draw per UTC day
    uint128 public tank;
    uint128 public dailyFuel;
    uint256 public fuelDay;
    uint256 public fuelUsed;
    /// baskets waiting for holders whose payout is still below minPay
    uint128 public minPay;
    uint256 public owedTotal;
    mapping(address=>uint256) public owed;
    uint256 public last;
    uint256 public round;
    bool public paused=true;
    bool private busy;
    struct Hop {address currency;uint24 fee;int24 spacing;address hook;bytes data;}
    struct Swap {address source;Hop[] path;uint256[] limits;uint128 amount;uint128 minimum;}
    event Claimed(uint256 hype);
    event Bought(uint256 round,uint256 hype,uint256 tokens,uint256 shares);
    event Burned(uint256 indexed round,uint256 tokens,uint256 supply);
    event Paid(uint256 round,uint256 shares,uint256 holders);
    event Allocation(uint256 indexed round,address indexed recipient,uint256 shares);
    event Skipped(uint256 indexed round,address indexed recipient,uint256 shares);
    event Fueled(uint256 hype);
    event Policy(address operator,uint128 cap,uint128 tokenFloor,uint128 basketFloor,uint128 tank,uint128 dailyFuel,uint128 minPay,bool paused);
    event Recovered(address currency,uint256 amount);
    modifier admin(){require(msg.sender==owner&&!busy);_;}
    modifier guard(){require(!busy);busy=true;_;busy=false;}
    // The owner is an argument, so the address never depends on who sends the deployment or when.
    constructor(address poolManager,address admin_){
        require(block.chainid==99901&&poolManager.code.length>0&&admin_!=address(0));
        owner=admin_;manager=poolManager;
    }
    receive() external payable {}
    function bind(Asset launched,bytes32 expectedPool) external admin {
        require(address(token)==address(0)&&address(launched).code.length>0&&launched!=basket);
        pool=keccak256(abi.encode(address(0),launched,uint24(8388608),int24(200),lane));
        require(pool==expectedPool);
        token=launched;
    }
    struct Rules {uint128 limit;uint128 minToken;uint128 minShare;uint128 tank;uint128 dailyFuel;uint128 minPay;}
    function configure(address keeper,Rules calldata r,bool stop) external admin {
        if(!stop)require(address(token)!=address(0)&&keeper!=address(0)&&keeper!=owner&&r.limit>=2&&r.minToken!=0&&r.minShare!=0);
        operator=keeper;cap=r.limit;tokenFloor=r.minToken;basketFloor=r.minShare;tank=r.tank;dailyFuel=r.dailyFuel;minPay=r.minPay;paused=stop;
        emit Policy(keeper,r.limit,r.minToken,r.minShare,r.tank,r.dailyFuel,r.minPay,stop);
    }
    // Pay for the worker's gas out of the fees, also while a payout is still running.
    function refuel(uint256 amount) external guard {
        require(!paused&&msg.sender==operator&&amount!=0);
        uint256 day=block.timestamp/1 days;
        if(day!=fuelDay){fuelDay=day;fuelUsed=0;}
        fuelUsed+=amount;totalFuel+=amount;
        require(fuelUsed<=dailyFuel&&operator.balance+amount<=tank);
        (bool ok,)=payable(operator).call{value:amount}("");
        require(ok);
        emit Fueled(amount);
    }
    // Paused-only recovery to the owner, including non-HYPE exchange fees.
    function recover(address currency,uint256 amount) external admin guard {
        require(paused&&amount>0&&pending==0);
        if(currency==address(0)){(bool ok,)=payable(owner).call{value:amount}("");require(ok);}
        else{
            // Baskets already set aside for holders are not the owner's to take.
            if(currency==address(basket))require(amount<=basket.balanceOf(address(this))-owedTotal);
            require(Asset(currency).transfer(owner,amount));
        }
        emit Recovered(currency,amount);
    }
    function collect() external guard {
        require(msg.sender==operator&&!paused);
        uint256 initial=address(this).balance;
        lane.claim(pool,address(this));
        require(address(this).balance>initial);
        emit Claimed(address(this).balance-initial);
    }
    // The only markets the vault trades in: Montra launch pools, which exist once per token, and the two deep
    // HYPE pools of Montra's quote currencies. A made-up pool cannot be slipped into a route.
    function known(address a,address b,uint24 fee,int24 spacing,address hook) private pure returns(bool){
        if(hook==address(lane))return fee==8388608&&spacing==200;
        (address x,address y)=a<b?(a,b):(b,a);
        return hook==address(0)&&x==address(0)&&fee==3000&&spacing==60&&
            (y==0xe45a355d9e9cAd2aD85F2d03E3eE3102A036acF0||y==address(bytes20(hex"b47c4c8f73f009cc0c0d3f92b388d13e293f0b65")));
    }
    // Half one. Buy the token in its own Montra pool and destroy everything received.
    function burnHalf(uint128 half,uint128 floor,uint256 deadline) private returns(uint256 result){
        Hop[] memory path=new Hop[](1);
        path[0]=Hop(address(token),8388608,200,address(lane),"");
        bytes[] memory actions=new bytes[](3);
        actions[0]=abi.encode(Swap(address(0),path,new uint256[](0),half,floor));
        actions[1]=abi.encode(address(0),uint256(half));
        actions[2]=abi.encode(address(token),uint256(floor));
        bytes[] memory inputs=new bytes[](2);
        inputs[0]=abi.encode(hex"070c0f",actions);
        inputs[1]=abi.encode(address(0),address(1),uint256(0));
        uint256 initial=token.balanceOf(address(this));
        router.execute{value:half}(hex"1004",inputs,deadline);
        result=token.balanceOf(address(this))-initial;
        require(result>=floor);
        uint256 supply=token.totalSupply();
        token.burn(result);
        require(token.totalSupply()==supply-result&&token.balanceOf(address(this))==initial);
        totalBurned+=result;
        emit Burned(round,result,supply-result);
    }
    // Half two. Mint the basket through Montra's zap, which buys the tokens inside it. This does
    // not depend on the small SACK pool. Unspent HYPE returns here for the next round.
    function basketHalf(uint128 half,uint256 shares,Zap.Key[][] calldata routes,uint256[] calldata maxSpend,uint256 deadline) private {
        uint256 value;
        for(uint256 i;i<maxSpend.length;++i)value+=maxSpend[i];
        require(value!=0&&value<=half&&routes.length==maxSpend.length);
        for(uint256 i;i<routes.length;++i)for(uint256 k;k<routes[i].length;++k){
            Zap.Key calldata r=routes[i][k];
            require(known(r.currency0,r.currency1,r.fee,r.tickSpacing,r.hooks));
        }
        uint256 initial=basket.balanceOf(address(this));
        uint256 hype=address(this).balance;
        zap.zapIn{value:value}(Zap.Buy(address(basket),shares,routes,maxSpend,address(this),deadline));
        require(basket.balanceOf(address(this))-initial==shares&&hype-address(this).balance<=value);
        totalShares+=shares;
    }
    uint256 public constant BATCH=32;
    uint256 public pending;
    uint256 public eligible;
    uint256 public sharePot;
    uint256 public snapshotBlock;
    mapping(uint256=>bytes32) public batchHash;
    event Snapshot(uint256 indexed round,uint256 indexed index,address[] holders,uint256[] balances);
    event Converted(address indexed currency,uint256 rawAmount,uint256 hype);
    event Unpacked(address indexed composite,uint256 shares);

    // Read every balance in this transaction. The operator cannot supply the
    // weights, omit a positive balance or substitute recipients between batches.
    function snapshot(uint256 expected,bytes calldata packed) private {
        require(packed.length%20==0);
        uint256 n=packed.length/20;
        require(n>0&&pending==0);
        address previous;
        uint256 total;
        for(uint256 start;start<n;start+=BATCH){
            uint256 end=start+BATCH;if(end>n)end=n;
            address[] memory batch=new address[](end-start);
            uint256[] memory weights=new uint256[](end-start);
            for(uint256 i=start;i<end;++i){
                address a=address(bytes20(packed[i*20:i*20+20]));
                batch[i-start]=a;
                require(a>previous&&a!=address(this)&&a!=manager&&a!=address(0xdead));
                previous=a;
                uint256 b=token.balanceOf(a);
                weights[i-start]=b;
                total+=b;
            }
            uint256 index=start/BATCH;
            batchHash[index]=keccak256(abi.encode(expected,index,batch,weights));
            emit Snapshot(expected,index,batch,weights);
        }
        require(total!=0&&total+token.balanceOf(manager)+token.balanceOf(address(this))+token.balanceOf(address(0xdead))==token.totalSupply());
        pending=(n+BATCH-1)/BATCH;
        eligible=total;
        snapshotBlock=block.number;
    }
    struct Order {uint128 hype;uint128 minToken;uint256 shares;Zap.Key[][] routes;uint256[] maxSpend;}
    function run(uint256 expected,uint256 deadline,Order calldata o,bytes calldata holders) external guard {
        require(!paused&&msg.sender==operator&&expected==round+1&&block.timestamp>=last+1 hours);
        require(block.timestamp<=deadline&&deadline<=block.timestamp+120);
        require(o.hype>=2&&o.hype%2==0&&o.hype<=cap&&o.hype<=address(this).balance);
        uint128 half=o.hype/2;
        require(uint256(o.minToken)*1e18>=uint256(half)*tokenFloor&&o.minToken!=0);
        require(o.shares*1e18>=uint256(half)*basketFloor&&o.shares!=0);
        snapshot(expected,holders);
        round=expected;last=block.timestamp;
        uint256 start=address(this).balance;
        uint256 burned=burnHalf(half,o.minToken,deadline);
        basketHalf(half,o.shares,o.routes,o.maxSpend,deadline);
        sharePot=o.shares;
        uint256 used=start-address(this).balance;
        totalSpent+=used;
        emit Bought(round,used,burned,o.shares);
    }
    // Anyone can relay the exact recorded batch. Small amounts add up in `owed` until they are worth
    // sending. An address that cannot receive keeps its claim and never stops the others.
    function pay(uint256 expected,uint256 index,address[] calldata holders,uint256[] calldata weights) external guard {
        require(!paused&&expected==round&&pending!=0);
        require(batchHash[index]==keccak256(abi.encode(expected,index,holders,weights)));
        delete batchHash[index];
        pending--;
        uint256 issued;uint256 count;uint256 reserved=owedTotal;
        for(uint256 i;i<holders.length;++i){
            address a=holders[i];
            uint256 fresh=sharePot*weights[i]/eligible;
            uint256 prior=owed[a];
            uint256 b=prior+fresh;
            if(fresh==0)continue;
            bool sent;
            if(b>=minPay){
                try basket.transfer(a,b) returns(bool ok){sent=ok;}catch{}
                if(!sent)emit Skipped(round,a,b);
            }
            if(sent){
                if(prior!=0){delete owed[a];reserved-=prior;}
                issued+=b;count++;
                emit Allocation(round,a,b);
            }else{owed[a]=b;reserved+=fresh;}
        }
        owedTotal=reserved;
        emit Paid(round,issued,count);
    }
    // Anyone can hand a holder what is waiting for them, whatever its size.
    function settle(address a) external guard {
        uint256 b=owed[a];
        require(b!=0);
        delete owed[a];owedTotal-=b;
        require(basket.transfer(a,b));
        emit Allocation(round,a,b);
    }
    modifier liquid(){
        require(!paused&&msg.sender==operator&&pending==0);_;
    }
    function unpack(address currency,uint256 amount,uint256[] calldata floors) external guard liquid {
        require(Registry(0x8263E6DA770ee872c48A57E934Fc633f519205ab).isComposite(currency));
        require(amount!=0&&floors.length>=2&&floors.length<=16);
        uint256 beforeShares=Asset(currency).balanceOf(address(this));
        if(currency==address(basket))require(amount<=beforeShares-owedTotal);
        uint256[] memory outs=Share(currency).redeem(amount,address(this),0,floors);
        require(outs.length==floors.length&&beforeShares-Asset(currency).balanceOf(address(this))==amount);
        uint256 received;
        for(uint256 i;i<outs.length;i++){require(outs[i]>=floors[i]);received+=outs[i];}
        require(received!=0);
        emit Unpacked(currency,amount);
    }
    function unwrap(uint256 amount) external guard liquid {
        uint256 beforeHype=address(this).balance;
        address wrapped=0xbA876237B0F021A6c6D852d6c26E107997cC5E81;
        Wrapped(wrapped).withdraw(amount);
        require(amount!=0&&address(this).balance-beforeHype==amount);
        emit Converted(wrapped,amount,amount);
    }
    Permit constant permit=Permit(0x000000000022D473030F116dDEE9F6B43aC78BA3);
    function approveExact(address currency,uint256 amount) private {
        (bool ok,bytes memory ret)=currency.call(abi.encodeWithSignature("approve(address,uint256)",address(permit),amount));
        require(ok&&(ret.length==0||abi.decode(ret,(bool))));
    }
    function convert(address currency,uint128 amount,uint128 floor,uint256 deadline,Hop[] calldata path) external guard liquid {
        require(amount>0&&floor>0&&deadline>=block.timestamp&&deadline<=block.timestamp+120);
        require(currency.code.length!=0&&path.length>0&&path.length<=5);
        for(uint256 i;i<path.length;i++){
            Hop calldata h=path[i];
            require(h.data.length==0&&known(i==0?currency:path[i-1].currency,h.currency,h.fee,h.spacing,h.hook));
            require((h.currency==address(0))==(i+1==path.length)&&h.currency!=currency);
        }
        uint256 start=Asset(currency).balanceOf(address(this));
        uint256 base=address(this).balance;
        approveExact(currency,amount);
        permit.approve(currency,address(router),amount,uint48(deadline));
        bytes[] memory actions=new bytes[](3);
        actions[0]=abi.encode(Swap(currency,path,new uint256[](0),amount,floor));
        actions[1]=abi.encode(currency,uint256(amount));
        actions[2]=abi.encode(address(0),uint256(floor));
        bytes[] memory inputs=new bytes[](1);
        inputs[0]=abi.encode(hex"070c0f",actions);
        router.execute(hex"10",inputs,deadline);
        permit.approve(currency,address(router),0,0);
        approveExact(currency,0);
        require(start-Asset(currency).balanceOf(address(this))==amount);
        uint256 received=address(this).balance-base;
        require(received>=floor);
        emit Converted(currency,amount,received);
    }
}
