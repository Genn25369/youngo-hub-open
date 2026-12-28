import { Component } from 'react'
import { TbRefresh as Refresh } from 'react-icons/tb'
import { isLoadError } from '../lib/loadError.js'

/**
 * Shows a way forward when a page cannot be drawn. Without it React removes
 * the whole app and leaves an empty screen. A new `resetKey` (the path) clears
 * the error, so the navigation around the page keeps working.
 */
export class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidUpdate(previous) {
    if (this.state.error && previous.resetKey !== this.props.resetKey) {
      this.setState({ error: null })
    }
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const outdated = isLoadError(error)
    return (
      <div className="empty" role="alert">
        <h1>
          {outdated ? 'This page could not load' : 'Something went wrong here'}
        </h1>
        <p className="meta emptyBody">
          {outdated
            ? 'The Hub may have been updated since you opened it, or your connection dropped. Reload to get the latest version.'
            : 'Reload the page to try again. If it keeps happening, tell us through Help.'}
        </p>
        <div className="emptyCta">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => window.location.reload()}
          >
            <Refresh size={18} aria-hidden /> Reload
          </button>
        </div>
      </div>
    )
  }
}
