import type { Metadata } from 'next'
import { Caveat, Inter, Spline_Sans_Mono } from 'next/font/google'
import './globals.css'
import { Providers } from './providers'

const interSans = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-sans',
  display: 'swap',
})

const caveatHand = Caveat({
  subsets: ['latin'],
  weight: ['700'],
  variable: '--font-hand',
  display: 'swap',
})

const splineMono = Spline_Sans_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-mono',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'VectorHire · All-in-One AI Technical Recruiting OS',
  description:
    'Evidence-driven technical recruitment operating system combining candidate pipelines, commit-pinned GitHub interrogation, and 3-agent committee debates.',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`dark scroll-smooth ${interSans.variable} ${caveatHand.variable} ${splineMono.variable}`}
      suppressHydrationWarning
    >
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
