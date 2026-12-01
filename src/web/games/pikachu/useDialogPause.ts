import { useEffect } from 'react'
import type { PikachuSession } from './session'

/** Pauses the level clock while a modal is open and resumes it afterwards. */
export function useDialogPause(session: PikachuSession | null, open: boolean): void {
  useEffect(() => {
    if (!session) return
    session.setPaused('modal', open)
    return () => session.setPaused('modal', false)
  }, [session, open])
}
