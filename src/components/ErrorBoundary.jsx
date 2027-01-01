import { Component } from 'react'
import { ConvexError } from 'convex/values'

/**
 * Without this, any error while drawing a page (including a failed live query)
 * leaves a blank white screen. React only supports it as a class.
 */
export default class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div role="alert" className="min-h-screen bg-paper flex flex-col items-center justify-center gap-4 p-4 text-center">
        <p className="font-display font-semibold">Something went wrong</p>
        <p className="text-sm text-muted">
          {error instanceof ConvexError ? String(error.data) : 'Your saved work is safe. Reloading usually fixes this.'}
        </p>
        <button onClick={() => window.location.reload()} className="btn-secondary text-sm">Reload</button>
      </div>
    )
  }
}
