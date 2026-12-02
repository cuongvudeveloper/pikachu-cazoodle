// Layout, keyframes and helper classes for the Ludo UI (all prefixed ludo-). Animations are only
// enabled when the user has not asked for reduced motion.
const CSS = `
.ludo-area { container-type: size; display: flex; align-items: flex-start; justify-content: center; padding: 0 0.5rem 11.5rem; }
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
.ludo-die { --h: 22px; width: calc(var(--h) * 2); height: calc(var(--h) * 2); perspective: 300px; transition: opacity 200ms; flex-shrink: 0; filter: drop-shadow(0 4px 3px rgba(0,0,0,0.35)); }
.ludo-die-tilt, .ludo-die-cube { width: 100%; height: 100%; position: relative; transform-style: preserve-3d; }
.ludo-die-tilt { transform: rotateX(-22deg) rotateY(24deg); }
.ludo-die-face { position: absolute; inset: 0; display: grid; grid-template: repeat(3, 1fr) / repeat(3, 1fr); padding: 14%; border-radius: 18%; background: radial-gradient(circle at 30% 25%, #ffffff, #f3ead2 60%, #e2d5b4); border: 1px solid #c9b98f; box-shadow: inset 0 0 6px rgba(120,90,40,0.25); backface-visibility: hidden; }
.ludo-die-pip { width: 62%; height: 62%; margin: auto; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #5a4b36, #2b2418 70%); box-shadow: inset 0 1px 1px rgba(0,0,0,0.5); }
.ludo-drawer { transition: transform 300ms; }
.ludo-banner { position: absolute; left: 0; right: 0; top: 38%; height: 4.5rem; display: grid; place-items: center; }
.ludo-banner-band { position: absolute; inset: 0; background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--c) 70%, #17060a) 18%, color-mix(in srgb, var(--c) 70%, #17060a) 82%, transparent); border-block: 2px solid color-mix(in srgb, var(--c) 60%, #f5c842); box-shadow: 0 0 40px color-mix(in srgb, var(--c) 55%, transparent); }
.ludo-banner-text { position: relative; font-family: var(--font-display, inherit); font-size: clamp(1.6rem, 5vw, 2.6rem); font-weight: 900; letter-spacing: 0.04em; color: #fff; text-shadow: 0 3px 0 rgba(0,0,0,0.35), 0 0 18px rgba(0,0,0,0.4); white-space: nowrap; }
.ludo-tone-gold { background: rgba(60,40,8,0.85); border-color: #f5c842; color: #fff3c4; }
.ludo-tone-red { background: rgba(80,10,22,0.88); border-color: #e11d48; color: #ffe1e6; }
.ludo-tone-green { background: rgba(10,55,40,0.85); border-color: #2fa882; color: #dcfff2; }
.ludo-tone-grey { background: rgba(30,24,26,0.85); border-color: #8a7a66; color: #efe6dc; }
.ludo-confetti { position: absolute; top: -20px; opacity: 0; }
.ludo-orb { position: absolute; border-radius: 50%; transform: translate(-50%, -50%); }
.ludo-victory { display: flex; flex-direction: column; align-items: center; gap: 0.25rem; padding: 1rem 2rem; border-radius: 1.5rem; background: radial-gradient(ellipse at center, color-mix(in srgb, var(--c) 55%, #17060a) 0%, rgba(23,6,10,0.85) 70%); border: 2px solid #f5c842; box-shadow: 0 0 60px color-mix(in srgb, var(--c) 60%, transparent); }
.ludo-victory-crown { font-size: 2.5rem; line-height: 1; color: #f5c842; text-shadow: 0 0 20px #f5c842; }
.ludo-victory-text { font-size: clamp(1.5rem, 5vw, 2.4rem); font-weight: 900; color: #fff; text-align: center; text-shadow: 0 3px 0 rgba(0,0,0,0.35); }
.ludo-timer-ring circle.ludo-timer-arc { transition: stroke-dashoffset 1s linear, stroke 300ms; }
.ludo-progress-fill { transition: width 600ms cubic-bezier(.2,.8,.2,1); }
@keyframes ludo-fade-hold { 0% { opacity: 0; } 12% { opacity: 1; } 85% { opacity: 1; } 100% { opacity: 0; } }
.ludo-fade-hold { animation: ludo-fade-hold 2.2s ease-out both; }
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
  .ludo-board { animation: ludo-board-in 0.7s cubic-bezier(.2,1.2,.4,1) both; }
  .ludo-banner-sweep .ludo-banner-band { animation: ludo-band 1.5s cubic-bezier(.6,0,.4,1) both; }
  .ludo-banner-sweep .ludo-banner-text { animation: ludo-banner-text 1.5s cubic-bezier(.2,.9,.3,1) both; }
  .ludo-callout { animation: ludo-callout 2.4s cubic-bezier(.2,1.3,.4,1) both; }
  .ludo-kickcard { animation: ludo-kickcard 2.6s cubic-bezier(.2,1.3,.4,1) both; }
  .ludo-kickcard .ludo-kickcard-boot { display: inline-block; animation: ludo-kickcard-boot 0.5s ease-in-out 3; }
  .ludo-confetti { animation-name: ludo-confetti; animation-timing-function: cubic-bezier(.3,.6,.6,1); animation-fill-mode: both; }
  .ludo-orb { animation-name: ludo-orb; animation-timing-function: ease-in-out; animation-iteration-count: infinite; animation-direction: alternate; }
  .ludo-victory { animation: ludo-victory 4.2s cubic-bezier(.2,1.3,.4,1) both; }
  .ludo-victory-crown { animation: ludo-crown 1.2s ease-in-out infinite; }
  .ludo-hop { animation: ludo-hop 150ms ease-out; }
  .ludo-bob { animation: ludo-bob 1.6s ease-in-out infinite; }
  .ludo-tri-active { animation: ludo-tri 1.4s ease-in-out infinite; }
  .ludo-centre-glow { transform-box: fill-box; transform-origin: center; animation: ludo-spin 12s linear infinite; }
  .ludo-status { animation: ludo-status 0.35s cubic-bezier(.2,1.2,.4,1) both; }
  .ludo-urgent { animation: ludo-shake 0.5s ease-in-out infinite; }
  .ludo-chip-active { animation: ludo-chip 1.4s ease-in-out infinite; }
  .ludo-enter-pop { transform-box: fill-box; transform-origin: center; animation: ludo-enter-pop 0.6s cubic-bezier(.2,1.5,.4,1) both; }
  .ludo-row-in { animation: ludo-row-in 0.45s cubic-bezier(.2,1,.4,1) both; }
  .ludo-trophy { animation: ludo-crown 1.2s ease-in-out infinite; display: inline-block; }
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
@keyframes ludo-board-in { from { opacity: 0; transform: scale(0.9) rotate(-2deg); } to { opacity: 1; transform: none; } }
@keyframes ludo-band { 0% { transform: scaleX(0); opacity: 0; } 18% { transform: scaleX(1); opacity: 1; } 80% { transform: scaleX(1); opacity: 1; } 100% { transform: scaleX(1.05); opacity: 0; } }
@keyframes ludo-banner-text { 0% { transform: translateX(-60vw) skewX(-12deg); opacity: 0; } 22% { transform: translateX(0) skewX(0) scale(1.08); opacity: 1; } 32% { transform: scale(1); } 78% { transform: translateX(0); opacity: 1; } 100% { transform: translateX(50vw) skewX(12deg); opacity: 0; } }
@keyframes ludo-kickcard { 0% { transform: scale(0.4) rotate(-6deg); opacity: 0; } 10% { transform: scale(1.12) rotate(2deg); opacity: 1; } 18% { transform: scale(1) rotate(0); } 86% { transform: none; opacity: 1; } 100% { transform: translateY(-12px) scale(0.95); opacity: 0; } }
@keyframes ludo-kickcard-boot { 0%, 100% { transform: translateX(0) rotate(0); } 50% { transform: translateX(8px) rotate(-25deg); } }
@keyframes ludo-callout { 0% { transform: translateY(-16px) scale(0.85); opacity: 0; } 12% { transform: translateY(0) scale(1.04); opacity: 1; } 20% { transform: scale(1); } 85% { transform: none; opacity: 1; } 100% { transform: translateY(-10px) scale(0.95); opacity: 0; } }
@keyframes ludo-confetti { 0% { transform: translate(0, 0) rotate(0); opacity: 1; } 85% { opacity: 1; } 100% { transform: translate(var(--drift), 105vh) rotate(var(--spin)); opacity: 0; } }
@keyframes ludo-orb { from { transform: translate(-50%, -50%) scale(1); } to { transform: translate(-30%, -70%) scale(1.3); } }
@keyframes ludo-victory { 0% { transform: scale(0.3); opacity: 0; } 10% { transform: scale(1.12); opacity: 1; } 16% { transform: scale(1); } 88% { opacity: 1; } 100% { transform: scale(0.95); opacity: 0; } }
@keyframes ludo-crown { 0%,100% { transform: translateY(0) rotate(-6deg); } 50% { transform: translateY(-6px) rotate(6deg); } }
@keyframes ludo-hop { 0% { transform: translateY(0) scale(1, 1); } 45% { transform: translateY(-0.38px) scale(0.96, 1.06); } 85% { transform: translateY(0) scale(1.08, 0.92); } 100% { transform: translateY(0) scale(1); } }
@keyframes ludo-bob { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-0.09px); } }
@keyframes ludo-tri { 0%,100% { fill-opacity: 1; } 50% { fill-opacity: 0.6; } }
@keyframes ludo-spin { to { transform: rotate(360deg); } }
@keyframes ludo-status { from { transform: translateY(6px); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes ludo-shake { 0%,100% { transform: translateX(0) scale(1); } 25% { transform: translateX(-1.5px) scale(1.08); } 75% { transform: translateX(1.5px) scale(1.08); } }
@keyframes ludo-chip { 0%,100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--c) 70%, transparent); } 50% { box-shadow: 0 0 0 4px color-mix(in srgb, var(--c) 0%, transparent); } }
@keyframes ludo-enter-pop { 0% { transform: scale(0.2); opacity: 0; } 60% { transform: scale(1.25); opacity: 1; } 100% { transform: scale(1); opacity: 1; } }
@keyframes ludo-row-in { from { transform: translateX(-14px); opacity: 0; } to { transform: none; opacity: 1; } }
`

export function LudoStyles() {
  return <style>{CSS}</style>
}
