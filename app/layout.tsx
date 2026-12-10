import type { Metadata } from 'next'
import { Sofia_Sans_Condensed, Spline_Sans_Mono } from 'next/font/google'
import './globals.css'
import { Providers } from './providers'

const sofiaCondensed = Sofia_Sans_Condensed({
  subsets: ['latin'],
  weight: ['600', '700', '800', '900'],
  variable: '--font-condensed',
  display: 'swap',
})

const splineMono = Spline_Sans_Mono({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  variable: '--font-mono',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'VectorHire · AI-Native Technical Recruitment & Repository Intelligence',
  description:
    'Evidence-driven technical recruitment platform combining commit-pinned GitHub interrogation, multi-agent hiring committees, and deterministic workflows.',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html
      lang="en"
      className={`scroll-smooth ${sofiaCondensed.variable} ${splineMono.variable}`}
      suppressHydrationWarning
    >
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
