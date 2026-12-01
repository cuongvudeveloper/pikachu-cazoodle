import type { ReactNode } from 'react'
import { Card } from '../ui'

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="mx-auto grid min-h-[calc(100dvh-var(--nav-h))] max-w-md content-center gap-6 px-4 py-10">
      <div className="space-y-1 text-center">
        <h1 className="font-display text-4xl font-semibold text-paper-50">{title}</h1>
        <p className="text-paper-300">{subtitle}</p>
      </div>
      <Card raised className="space-y-5">{children}</Card>
      <p className="text-center text-sm text-paper-300">{footer}</p>
    </div>
  )
}
