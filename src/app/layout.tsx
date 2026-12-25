import type { Metadata } from 'next'
import { Archivo, Hind } from 'next/font/google'
import '@/lib/env.server'
import './globals.css'
import { Providers } from './providers'
import { HeaderWrapper } from '@/components/HeaderWrapper'
import { FooterWrapper } from '@/components/FooterWrapper'
import { BottomNav } from '@/components/nav/BottomNav'
import TimezoneSync from '@/components/TimezoneSync'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { THEME_BOOT_SCRIPT } from '@/components/ThemeProvider'
import { initialQueries } from '@/lib/session-user'

// Headings and numbers. Served from our own domain by next/font, so no third-party request.
const display = Archivo({ subsets: ['latin'], variable: '--font-display', display: 'swap' })
// Body and controls; Devanagari is included for a future Hindi version.
const body = Hind({
  subsets: ['latin', 'devanagari'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-body',
  display: 'swap',
})

export const metadata: Metadata = {
  title: {
    default: 'GuideMeCoach - Structured Exercise Knowledge Platform',
    template: '%s | GuideMeCoach'
  },
  description: 'Comprehensive exercise library with 500+ exercises, step-by-step instructions, and muscle-wise navigation. Built for Indian fitness enthusiasts.',
  keywords: ['exercise library', 'workout guide', 'fitness', 'muscle exercises', 'gym exercises', 'home workouts', 'India fitness', 'training guide'],
  authors: [{ name: 'GuideMeCoach' }],
  creator: 'GuideMeCoach',
  publisher: 'GuideMeCoach',
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  metadataBase: new URL('https://guidemecoach.com'),
  openGraph: {
    title: 'GuideMeCoach - Structured Exercise Knowledge Platform',
    description: 'Comprehensive exercise library with step-by-step instructions and personalized training guidance',
    url: 'https://guidemecoach.com',
    siteName: 'GuideMeCoach',
    locale: 'en_IN',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'GuideMeCoach - Exercise Knowledge Platform',
    description: 'Comprehensive exercise library for Indian fitness enthusiasts',
  },
  // Icons come from the file conventions in this folder: favicon.ico, icon.svg and apple-icon.png.
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // Known on the server, so signed-in parts of the page render with it (PERF-04).
  const known = await initialQueries()
  return (
    <html lang="en" suppressHydrationWarning className={`${display.variable} ${body.variable}`}>
      <head>
        {/* Sets light or dark before the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-canvas font-sans text-fg antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-control focus:bg-action-fill focus:px-4 focus:py-3 focus:font-semibold focus:text-on-action"
        >
          Skip to content
        </a>
        <ErrorBoundary>
          <Providers initialQueries={known}>
            <div className="min-h-screen flex flex-col">
              <HeaderWrapper />
              <main id="main" tabIndex={-1} className="min-h-[calc(100svh-4rem)] flex-1 focus:outline-none">
                {children}
              </main>
              <FooterWrapper />
              <BottomNav />
              <TimezoneSync />
            </div>
          </Providers>
        </ErrorBoundary>
      </body>
    </html>
  )
}
