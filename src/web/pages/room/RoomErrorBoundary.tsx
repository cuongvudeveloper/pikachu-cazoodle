import { Component, type ErrorInfo, type ReactNode } from 'react'
import { ErrorState } from '../../ui'

interface State {
  failed: boolean
}

/** Keeps a crashing game component from taking the whole room page (chat, leave button) down. */
export class RoomErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Game component crashed', error, info.componentStack)
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children
    return (
      <div className="grid h-full place-items-center p-6">
        <ErrorState title="Trò chơi gặp lỗi" error={new Error('render')} onRetry={() => this.setState({ failed: false })} />
      </div>
    )
  }
}
