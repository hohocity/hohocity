// One input state for keyboard + mouse (pointer lock) and the touch controls (virtual stick, look drag, buttons).
import { hud, setHud, live } from "./state";
import { look } from "./look";
export const input = {
  f: 0, r: 0, walk:false, sprint: false, jump: false, throw: false, interact: false,
  lookX: 0, lookY: 0, // accumulated mouse/touch look this frame (radians-ish)
  stickX: 0, stickY: 0, // touch stick (-1..1)
  locked: false,
  enabled: false,
};
const keys = new Set<string>();
function sync() {
  const held=(a:string,b:string)=>Number(keys.has(a)||keys.has(b));
  input.f=held("KeyW","ArrowUp")-held("KeyS","ArrowDown");
  input.r=held("KeyD","ArrowRight")-held("KeyA","ArrowLeft");
  input.sprint = keys.has("ShiftLeft") || keys.has("ShiftRight");
}
export function resetInput() {
  keys.clear(); sync();
  input.stickX = input.stickY = input.lookX = input.lookY = 0;
  input.jump = input.throw = input.interact = false;
  look.cancel();
}
export function bindInput(canvas: HTMLElement) {
  const down = (e: KeyboardEvent) => {
    if (!input.enabled || (e.target as HTMLElement)?.tagName === "INPUT") return;
    if(e.code.startsWith("Arrow"))e.preventDefault();
    keys.add(e.code); sync();
    if (e.repeat) return;
    if (e.code === "KeyC") input.walk=!input.walk;
    if (e.code === "Space") { input.jump = true; e.preventDefault(); }
    if (e.code === "KeyE") input.interact = true;
    if (e.code === "KeyF") input.throw = true;
    if (e.code === "KeyM") setHud({ mapOpen: !hud().mapOpen });
  };
  const up = (e: KeyboardEvent) => { keys.delete(e.code); sync(); };
  const move = (e: MouseEvent) => {
    if (!input.enabled) return;
    if (document.pointerLockElement === canvas) { input.lookX += e.movementX * 0.0024; input.lookY += e.movementY * 0.0024; }
    else if (e.buttons & (live.rideLook?3:2)) { input.lookX += e.movementX * 0.005; input.lookY += e.movementY * 0.005; }
  };
  const mdown = (e: MouseEvent) => {
    if (!input.enabled) return;
    if (e.button === 0 && !live.rideLook) {
      if (document.pointerLockElement !== canvas && !matchMedia("(pointer: coarse)").matches) canvas.requestPointerLock?.()?.catch(() => {});
      else input.throw = true;
    }
  };
  const lock = () => { input.locked = document.pointerLockElement === canvas; };
  const ctx = (e: Event) => e.preventDefault();
  addEventListener("keydown", down); addEventListener("keyup", up); addEventListener("mousemove", move);
  canvas.addEventListener("mousedown", mdown); canvas.addEventListener("contextmenu", ctx);
  document.addEventListener("pointerlockchange", lock);
  addEventListener("blur", resetInput);
  return () => {
    removeEventListener("blur", resetInput); resetInput();
    removeEventListener("keydown", down); removeEventListener("keyup", up); removeEventListener("mousemove", move);
    canvas.removeEventListener("mousedown", mdown); canvas.removeEventListener("contextmenu", ctx);
    document.removeEventListener("pointerlockchange", lock);
  };
}
/** consume one-shot buttons */
export function take(k: "jump" | "throw" | "interact") { const v = input[k]; input[k] = false; return v; }
