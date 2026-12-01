// Layout, keyframes and helper classes for the Ludo UI (all prefixed ludo-). Animations are only
// enabled when the user has not asked for reduced motion.
const CSS = `
.ludo-area { container-type: size; display: flex; align-items: flex-start; justify-content: center; padding: 0 0.5rem 9.5rem; }
.ludo-board { width: min(100cqw, 100cqh); aspect-ratio: 1; }
.ludo-hud { position: absolute; bottom: 0.75rem; left: 50%; transform: translateX(-50%); width: min(22rem, calc(100% - 1.5rem)); }
@media (min-width: 640px) and (min-aspect-ratio: 1/1) {
  .ludo-area { align-items: center; padding: 0 17.5rem 0.5rem 0.5rem; }
  .ludo-hud { left: auto; right: 1rem; transform: none; width: 16rem; }
}
.ludo-token:focus { outline: none; }
.ludo-token .ludo-focus { opacity: 0; }
.ludo-token:focus-visible .ludo-focus { opacity: 1; }
.ludo-target:focus { outline: none; }
.ludo-target:focus-visible circle { stroke-width: 0.2; }
.ludo-svg text { user-select: none; pointer-events: none; }
.ludo-die { --h: 22px; width: calc(var(--h) * 2); height: calc(var(--h) * 2); perspective: 300px; transition: opacity 200ms; flex-shrink: 0; }
.ludo-die-tilt, .ludo-die-cube { width: 100%; height: 100%; position: relative; transform-style: preserve-3d; }
.ludo-die-tilt { transform: rotateX(-22deg) rotateY(24deg); }
.ludo-die-face { position: absolute; inset: 0; display: grid; grid-template: repeat(3, 1fr) / repeat(3, 1fr); padding: 14%; border-radius: 16%; background: linear-gradient(145deg, #fffdf6, #e9dfc6); border: 1px solid #c9b98f; backface-visibility: hidden; }
.ludo-die-pip { width: 62%; height: 62%; margin: auto; border-radius: 50%; background: #2b2418; }
.ludo-drawer { transition: transform 300ms; }
@keyframes ludo-fade { 0% { opacity: 0; } 20% { opacity: 1; } 100% { opacity: 0; } }
.ludo-fade { animation: ludo-fade 0.9s ease-out both; opacity: 0; }
@media (prefers-reduced-motion: no-preference) {
  .ludo-token { transition: transform 150ms ease-out; }
  .ludo-die-cube { transition: transform 700ms cubic-bezier(0.2, 0.75, 0.25, 1); }
  .ludo-movable { animation: ludo-pulse 1s ease-in-out infinite; }
  .ludo-target-ring { animation: ludo-target 1.1s ease-in-out infinite; }
  .ludo-ring { transform-box: fill-box; transform-origin: center; animation: ludo-kick 0.9s ease-out forwards; opacity: 0; }
  .ludo-fly { animation: ludo-fly 0.37s cubic-bezier(.4,0,.8,.6) 0.25s both; }
  .ludo-dash { animation: ludo-dash 0.5s ease-out 0.12s both; }
  .ludo-flash { animation: ludo-flash 0.4s ease-out forwards; opacity: 0; transform-box: fill-box; transform-origin: center; }
  .ludo-pop { animation: ludo-pop 1.1s cubic-bezier(.2,1.4,.4,1) both; opacity: 0; transform-box: fill-box; transform-origin: center; }
  .ludo-knock-xy { animation: ludo-knock-xy 0.9s cubic-bezier(.25,.55,.45,1) var(--delay) both; }
  .ludo-knock-hop { transform-box: fill-box; transform-origin: center; animation: ludo-knock-hop 0.9s linear var(--delay) both; }
  .ludo-lunge { animation: ludo-lunge 0.62s ease-in-out both; }
  .ludo-token.ludo-flying { transition: none; }
  .ludo-burst { animation: ludo-burst 0.9s ease-out forwards; opacity: 0; }
  .ludo-rise { animation: ludo-rise 1s ease-out both; }
  .ludo-stable-active { animation: ludo-stable 1.4s ease-in-out infinite; }
  .ludo-roll-ready { animation: ludo-roll 1.2s ease-in-out infinite; }
}
@keyframes ludo-pulse { 0%,100% { stroke-opacity: 1; stroke-width: 0.12; } 50% { stroke-opacity: 0.25; stroke-width: 0.24; } }
@keyframes ludo-target { 50% { fill-opacity: 0.7; } }
@keyframes ludo-kick { from { transform: scale(0.6); opacity: 1; } to { transform: scale(2.6); opacity: 0; } }
@keyframes ludo-stable { 50% { stroke-opacity: 0.4; } }
@keyframes ludo-roll { 0%,100% { box-shadow: 0 0 0 0 rgba(245,200,66,0.7); } 50% { box-shadow: 0 0 0 8px rgba(245,200,66,0); } }
@keyframes ludo-dash { from { opacity: 1; stroke-dashoffset: 0; } to { opacity: 0; } }
@keyframes ludo-flash { 0% { opacity: 0.95; transform: scale(0.2); } 100% { opacity: 0; transform: scale(1.4); } }
@keyframes ludo-pop { 0% { opacity: 0; transform: scale(0.3) translateY(0.3px); } 20% { opacity: 1; transform: scale(1.35) translateY(0); } 40% { transform: scale(1); } 80% { opacity: 1; } 100% { opacity: 0; transform: scale(1) translateY(-0.7px); } }
@keyframes ludo-knock-xy { from { transform: translate(var(--dx), var(--dy)); } to { transform: translate(0, 0); } }
@keyframes ludo-knock-hop {
  0% { transform: translateY(0) rotate(0) scale(1); }
  50% { transform: translateY(-2.6px) rotate(360deg) scale(1.3); }
  88% { transform: translateY(0) rotate(690deg) scale(1); }
  94% { transform: translateY(0) rotate(710deg) scale(1.3, 0.7); }
  100% { transform: translateY(0) rotate(720deg) scale(1); }
}
@keyframes ludo-lunge { 0% { transform: translate(0, 0); } 35% { transform: translate(calc(var(--lx) * -0.4), calc(var(--ly) * -0.4)) scale(0.95); } 60% { transform: translate(var(--lx), var(--ly)) scale(1.1); } 100% { transform: translate(0, 0); } }
@keyframes ludo-fly { from { transform: translate(var(--dx), var(--dy)); } to { transform: translate(0, 0); } }
@keyframes ludo-burst { 0% { transform: translate(0,0) scale(1); opacity: 1; } 100% { transform: translate(var(--dx), var(--dy)) scale(.2); opacity: 0; } }
@keyframes ludo-rise { 0% { transform: translateY(0); opacity: 0; } 15% { opacity: 1; } 100% { transform: translateY(-0.9px); opacity: 0; } }
`

export function LudoStyles() {
  return <style>{CSS}</style>
}
