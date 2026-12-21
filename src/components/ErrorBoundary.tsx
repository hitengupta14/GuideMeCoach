'use client'

import React, { Component, ErrorInfo, ReactNode } from 'react'
import { logger } from '@/lib/logger'

interface Props {
  children: ReactNode
  fallback?: ReactNode
}

interface State {
  hasError: boolean
  error: Error | null
  errorInfo: ErrorInfo | null
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    }
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      error,
      errorInfo: null,
    }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    // Log error to monitoring service
    logger.error('React Error Boundary caught error', error, {
      componentStack: errorInfo.componentStack,
      errorBoundary: true,
    })

    this.setState({
      error,
      errorInfo,
    })
  }

  handleReset = () => {
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null,
    })
  }

  render() {
    if (this.state.hasError) {
      // Custom fallback UI
      if (this.props.fallback) {
        return this.props.fallback
      }

      // Default error UI
      return (
        <div className="min-h-screen bg-raised flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-surface rounded-lg shadow-lg p-8">
            <div className="text-center">
              <h1 className="text-2xl font-bold text-fg mb-2">
                Oops! Something went wrong
              </h1>
              <p className="text-muted mb-6">
                We're sorry for the inconvenience. The error has been logged and we'll look into it.
              </p>
              
              {process.env.NODE_ENV === 'development' && this.state.error && (
                <div className="mb-6 text-left bg-danger/10 border border-danger/50 rounded-lg p-4">
                  <p className="text-sm font-semibold text-danger mb-2">
                    Error Details (Development Only):
                  </p>
                  <p className="text-xs text-danger font-mono break-words">
                    {this.state.error.toString()}
                  </p>
                  {this.state.errorInfo && (
                    <details className="mt-2">
                      <summary className="text-xs text-danger cursor-pointer">
                        Component Stack
                      </summary>
                      <pre className="text-xs text-danger mt-2 overflow-auto max-h-40">
                        {this.state.errorInfo.componentStack}
                      </pre>
                    </details>
                  )}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <button
                  onClick={this.handleReset}
                  className="px-6 py-3 bg-action-fill hover:bg-action-fill/90 text-on-action font-semibold rounded-lg transition"
                >
                  Try Again
                </button>
                {/* A full page load on purpose: the app crashed, so start clean. */}
                <button
                  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                  onClick={() => window.location.href = '/'}
                  className="px-6 py-3 bg-raised hover:bg-line text-fg font-semibold rounded-lg transition"
                >
                  Go Home
                </button>
              </div>
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

// Hook for functional components to throw errors
export function useErrorHandler() {
  const [, setState] = React.useState()
  
  return React.useCallback((error: Error) => {
    setState(() => {
      throw error
    })
  }, [])
}
