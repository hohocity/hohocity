import { Component, lazy, Suspense, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import {townModel} from "./game/townCache";
import {Receipt} from "./game/Receipt";
import {Closed,Splash} from "./game/Splash";
import {Loader} from "./game/Loader";
import {boot,codeReady,meter} from "./game/boot";
const Verdict=lazy(()=>import("./game/Verdict").then(m=>({default:m.Verdict})));
const verdict=new URLSearchParams(location.search).get("verdict");
const dashboard=new URLSearchParams(location.search).has("sack");
const Dashboard=lazy(()=>import("./game/SackDashboard"));
if(!dashboard&&verdict===null&&!new URLSearchParams(location.search).has("tx")){
  meter();
  void townModel();
}

// A dropped connection must not end the visit. Ask for the game a few times before reporting it.
async function openGame(tries=0):Promise<typeof import("./game/Game")>{
  try{const game=await import("./game/Game");codeReady();return game}
  catch(e){
    if(tries>=3)throw e;
    await new Promise(r=>setTimeout(r,800*2**tries));
    return openGame(tries+1);
  }
}
// Right after a refresh the old page can still hold the GPU, so the first request for a 3D context may be refused.
// Start again behind the loading screen, in the same page, until the device is ready.
const WAITS=[400,1000,2000,4000,7000];
class City extends Component<object,{phase:"open"|"wait"|"closed";graphics:boolean}>{
  state:{phase:"open"|"wait"|"closed";graphics:boolean}={phase:"open",graphics:false};
  Game=lazy(openGame);
  tries=0;timer=0;opened=0;
  static getDerivedStateFromError(e:unknown){return {phase:"wait",graphics:/webgl|context/i.test(String(e))}}
  componentDidMount(){this.opened=performance.now()}
  componentDidCatch(e:unknown){
    console.warn("Opening the city again",e);
    // A town that ran for a while earns a full set of attempts.
    if(performance.now()-this.opened>60000)this.tries=0;
    clearTimeout(this.timer);
    if(this.tries>=WAITS.length){this.setState({phase:"closed"});return}
    this.timer=window.setTimeout(this.open,WAITS[this.tries++]);
  }
  componentWillUnmount(){clearTimeout(this.timer)}
  open=()=>{
    this.opened=performance.now();
    // React and the model cache both remember a failure. Forget it before the next attempt.
    this.Game=lazy(async()=>{const game=await openGame();if(!this.state.graphics)game.forget();return game});
    this.setState({phase:"open"});
  };
  render(){
    const {phase,graphics}=this.state,{Game}=this;
    if(phase==="closed")return <Closed graphics={graphics} retry={this.open}/>;
    // One loading screen for the whole wait. It never restarts, whatever happens behind it.
    return <>{phase==="wait"?(boot.done?<Splash/>:null):<Suspense fallback={null}><Game/></Suspense>}<Loader/></>;
  }
}
import { boot as openFeed } from "./data";
import "./game/game.css";
import "./game/Exchange.css";

Promise.resolve().then(() => {
  if(dashboard)return createRoot(document.getElementById("root")!).render(<Suspense fallback={<div className="city-loading">Opening $SACK…</div>}><Dashboard/></Suspense>);
  const hash=new URLSearchParams(location.search).get("tx");
  if(hash&&/^0x[0-9a-f]{64}$/i.test(hash))return createRoot(document.getElementById("root")!).render(<Receipt hash={hash as `0x${string}`}/>);
  createRoot(document.getElementById("root")!).render(<StrictMode>{verdict!==null?<Suspense fallback={<Splash/>}><main className="city-lite"><div className="shared-verdict"><Verdict initial={verdict}/><a href="/">Enter Ho Ho City ↗</a></div></main></Suspense>:<City/>}</StrictMode>);
  openFeed();
});
