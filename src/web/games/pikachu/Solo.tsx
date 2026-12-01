import { useCallback, useMemo, useRef, useState } from 'react'
import type { Rng } from '../../../shared/games/pikachu/engine'
import { DEFAULT_PIKACHU_SETTINGS } from '../../../shared/games/pikachu/settings'
import { api } from '../../lib/api'
import { useToast } from '../../ui'
import type { SoloProps } from '../types'
import { useSpriteReady } from './assets'
import { Controls } from './Controls'
import { PikachuDialogs } from './Dialogs'
import type { PikachuDialog } from './Dialogs'
import { PikachuFrame, randomTheme } from './PikachuFrame'
import type { BoardView, Cell } from './boardView'
import type { GameOverInfo, SessionConfig } from './session'
import { loadSizeMode, saveSizeMode } from './storage'
import type { SizeMode } from './storage'
import { useDialogPause } from './useDialogPause'
import { usePikachuSession } from './usePikachuSession'

/** Solo game with an injectable random source (tests pass a seeded one). */
export function PikachuSoloGame({ me, rng = Math.random }: SoloProps & { rng?: Rng }) {
  const toast = useToast()
  const spriteReady = useSpriteReady()
  const [view, setView] = useState<BoardView | null>(null)
  const [theme, setTheme] = useState(randomTheme)
  const [dialog, setDialog] = useState<PikachuDialog | null>(null)
  const [sizeMode, setSizeModeState] = useState<SizeMode>(loadSizeMode)
  const reported = useRef(false)
  const sizeModeAtStart = useRef(sizeMode)

  const config = useMemo<SessionConfig>(
    () => ({
      mode: 'solo',
      settings: DEFAULT_PIKACHU_SETTINGS,
      rng,
      sizeMode: sizeModeAtStart.current,
      waitForSize: true,
    }),
    [rng],
  )

  const report = useCallback(
    (info: GameOverInfo) => {
      // Like the original, a run without points is not worth a history entry. One report per run.
      if (!me || info.score <= 0 || reported.current) return
      reported.current = true
      api
        .soloResult('pikachu', {
          score: info.score,
          level: info.level,
          durationSeconds: info.durationSeconds,
          outcome: info.reason,
        })
        .catch((err: unknown) => toast.fromError(err))
    },
    [me, toast],
  )

  const { session, hud } = usePikachuSession({
    view,
    enabled: spriteReady,
    config,
    hooks: {
      onToast: (m) => toast.info(m),
      onNewGame: () => {
        reported.current = false
        setTheme(randomTheme())
        setDialog(null)
      },
      onLevelCleared: (i) => setDialog({ kind: 'cleared', ...i }),
      onGameOver: (i) => {
        setDialog({ kind: 'over', reason: i.reason, score: i.score, level: i.level })
        report(i)
      },
    },
  })

  // The level clock is paused while any dialog is open.
  const dialogOpen = dialog !== null
  useDialogPause(session, dialogOpen)

  const onCell = useCallback((c: Cell) => session?.pick(c.i, c.j), [session])
  const close = () => setDialog(null)

  return (
    <div className="pk-solo">
      <PikachuFrame
        theme={theme}
        hud={hud}
        loading={!spriteReady || !session}
        onView={setView}
        onCell={onCell}
        controls={
          <Controls
            hud={hud}
            onShuffle={() => session?.shuffle()}
            onHint={() => session?.hint()}
            onSize={() => setDialog({ kind: 'size' })}
            onReplay={() => setDialog({ kind: 'replay' })}
          />
        }
      />
      <PikachuDialogs
        dialog={dialog}
        mode="solo"
        sizeMode={sizeMode}
        cols={hud?.cols ?? 16}
        rows={hud?.rows ?? 9}
        anonymousHint={!me}
        onClose={close}
        onContinue={() => {
          session?.continueToNextLevel()
          close()
        }}
        onReplay={() => {
          close()
          session?.newGame()
        }}
        onSizeMode={(mode) => {
          setSizeModeState(mode)
          saveSizeMode(mode)
          close()
          session?.setSizeMode(mode)
        }}
      />
    </div>
  )
}

export default function PikachuSolo({ me }: SoloProps) {
  return <PikachuSoloGame me={me} />
}
