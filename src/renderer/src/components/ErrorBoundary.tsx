import React, { Component, ErrorInfo, ReactNode } from 'react'
import { AlertTriangle, RotateCcw, Home } from 'lucide-react'

interface Props {
  children: ReactNode
  fallbackTitle?: string
  onReset?: () => void
}

interface State {
  hasError: boolean
  error: Error | null
  errorInfo: ErrorInfo | null
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null }
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('[ErrorBoundary caught error]:', error, errorInfo)
    this.setState({ errorInfo })
  }

  public handleReset = (): void => {
    this.setState({ hasError: false, error: null, errorInfo: null })
    if (this.props.onReset) {
      this.props.onReset()
    }
  }

  public handleReload = (): void => {
    window.location.reload()
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      const isLight = document.documentElement.classList.contains('light')

      return (
        <div className="flex-1 w-full h-full min-h-[400px] flex items-center justify-center p-6 select-none">
          <div className="max-w-md w-full p-6 rounded-2xl bg-[#FFFDF9] dark:bg-[#0f111a] border border-[#E5DFD3] dark:border-white/10 shadow-xl text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/15 dark:bg-cyan-500/15 text-amber-700 dark:text-cyan-400 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-base font-bold text-stone-900 dark:text-white">
                {this.props.fallbackTitle || 'Something went wrong in this view'}
              </h3>
              <p className="text-xs text-stone-600 dark:text-slate-400 mt-1">
                An unexpected interface issue was caught safely to prevent a blank screen.
              </p>
            </div>

            {this.state.error && (
              <div className="p-3 rounded-xl bg-[#F6F3EC] dark:bg-white/[0.04] border border-[#DDD7CB] dark:border-white/10 text-left font-mono text-[11px] text-red-700 dark:text-red-400 overflow-x-auto max-h-36">
                {this.state.error.message || String(this.state.error)}
              </div>
            )}

            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={this.handleReset}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#C2410C] hover:bg-[#B43809] text-white dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-black shadow-sm transition-all active:scale-95 flex items-center gap-1.5"
              >
                <Home className="w-3.5 h-3.5" />
                <span>Return to Downloader</span>
              </button>

              <button
                type="button"
                onClick={this.handleReload}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#EFECE4] hover:bg-[#E8E4DA] dark:bg-white/10 dark:hover:bg-white/15 text-stone-800 dark:text-slate-200 border border-[#DDD7CB] dark:border-white/10 shadow-sm transition-all active:scale-95 flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reload Window</span>
              </button>
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
