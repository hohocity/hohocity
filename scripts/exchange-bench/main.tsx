// The real exchange without the town behind it. For tests and recording only, never part of the site.
import {createRoot} from "react-dom/client";
import {Shop,openMarket} from "../../src/game/Shop";
import {boot} from "../../src/data";
import {hud,setHud,live} from "../../src/game/state";
import "../../src/game/game.css";
import "../../src/game/Exchange.css";
setHud({ready:true,started:true});
Object.assign(window,{openMarket,hud,live});
createRoot(document.getElementById("root")!).render(<Shop/>);
void boot();openMarket();
