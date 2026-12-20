/**
 * Centralized logging utility for the application
 */

import { reportError } from './error-reporter'

type LogLevel = 'info' | 'error' | 'warn' | 'debug'

interface LogContext {
  userId?: string
  requestId?: string
  path?: string
  method?: string
  [key: string]: any
}

class Logger {
  private isDevelopment = process.env.NODE_ENV === 'development'
  private isProduction = process.env.NODE_ENV === 'production'

  private buildEntry(level: LogLevel, message: string, context?: LogContext, error?: Error | any) {
    const timestamp = new Date().toISOString()

    const entry: Record<string, any> = {
      timestamp,
      level,
      message,
      ...(context || {}),
    }

    if (error) {
      entry.error = {
        message: error?.message || String(error),
        stack: error?.stack,
      }
    }

    return entry
  }

  private emit(level: LogLevel, entry: Record<string, any>) {
    const line = JSON.stringify(entry)
    if (level === 'error') {
      console.error(line)
      return
    }
    if (level === 'warn') {
      console.warn(line)
      return
    }
    if (level === 'debug') {
      console.debug(line)
      return
    }
    console.log(line)
  }

  info(message: string, context?: LogContext) {
    const entry = this.buildEntry('info', message, context)
    this.emit('info', entry)
    
    // Send to monitoring service in production
    if (this.isProduction) {
      this.sendToMonitoring('info', message, context)
    }
  }

  error(message: string, error?: Error | any, context?: LogContext) {
    const entry = this.buildEntry('error', message, context, error)
    this.emit('error', entry)
    
    // Send to error tracking service
    if (this.isProduction) {
      reportError({ message, error, context })
    }
  }

  warn(message: string, context?: LogContext) {
    const entry = this.buildEntry('warn', message, context)
    this.emit('warn', entry)
    
    if (this.isProduction) {
      this.sendToMonitoring('warn', message, context)
    }
  }

  debug(message: string, context?: LogContext) {
    if (this.isDevelopment) {
      const entry = this.buildEntry('debug', message, context)
      this.emit('debug', entry)
    }
  }

  private sendToMonitoring(level: LogLevel, message: string, context?: LogContext) {
    // Send to monitoring service (Datadog, New Relic, CloudWatch, etc.)
    if (process.env.DATADOG_API_KEY) {
      try {
        // Example: Datadog logs API
        // This would be replaced with actual Datadog client
        fetch('https://http-intake.logs.datadoghq.com/v1/input', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'DD-API-KEY': process.env.DATADOG_API_KEY,
          },
          body: JSON.stringify({
            message,
            level,
            service: 'guidemecoach',
            ddsource: 'nodejs',
            ddtags: context ? Object.entries(context).map(([k, v]) => `${k}:${v}`).join(',') : '',
            timestamp: new Date().toISOString(),
          }),
        }).catch(err => console.error('Failed to send to monitoring:', err))
      } catch (error) {
        console.error('Failed to send to monitoring service:', error)
      }
    }
  }
}

export const logger = new Logger()
