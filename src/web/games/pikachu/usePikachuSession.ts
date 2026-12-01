import { useEffect, useRef, useState } from 'react'
import { PikachuSession } from './session'
import type { HudState, SessionConfig, SessionHooks } from './session'
import type { BoardView } from './boardView'
import { sound } from './sound'

export interface UsePikachuSessionArgs {
  view: BoardView | null
  /** False while assets are loading (the session waits). */
  enabled: boolean
  /** Memoize it: a new identity tears the session down and starts a new run. */
  config: SessionConfig | null
  hooks: Omit<SessionHooks, 'onHud'>
}

/** Poll until the stage has a real size (the tab may be hidden or the layout unfinished). */
function whenSized(view: BoardView, run: () => void, wait: boolean): () => void {
  let tries = 0
  let timer: ReturnType<typeof setTimeout>
  const check = () => {
    const { w, h } = view.stageSize()
    if (!wait || (w > 80 && h > 80) || ++tries > 40) run()
    else timer = setTimeout(check, 25)
  }
  timer = setTimeout(check, 0)
  return () => clearTimeout(timer)
}

/** Creates the PikachuSession for a mounted board and exposes its HUD to React. */
export function usePikachuSession({ view, enabled, config, hooks }: UsePikachuSessionArgs): {
  session: PikachuSession | null
  hud: HudState | null
} {
  const [session, setSession] = useState<PikachuSession | null>(null)
  const [hud, setHud] = useState<HudState | null>(null)
  const hooksRef = useRef(hooks)

  useEffect(() => {
    hooksRef.current = hooks
  })

  useEffect(() => {
    if (!view || !enabled || !config) return
    const s = new PikachuSession({
      ...config,
      view,
      sound,
      hooks: {
        onHud: setHud,
        onToast: (m) => hooksRef.current.onToast(m),
        onNewGame: () => hooksRef.current.onNewGame?.(),
        onLevelCleared: (i) => hooksRef.current.onLevelCleared?.(i),
        onGameOver: (i) => hooksRef.current.onGameOver?.(i),
        onSync: () => hooksRef.current.onSync?.(),
      },
    })
    const cancelWait = whenSized(
      view,
      () => {
        setSession(s)
        s.start()
      },
      config.waitForSize ?? false,
    )
    return () => {
      cancelWait()
      s.destroy()
      setSession(null)
      setHud(null)
    }
  }, [view, enabled, config])

  return { session, hud }
}
