import type { Metadata } from 'next';
import { Inter, JetBrains_Mono, Noto_Sans_Tamil, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { NavBar } from '@/components/NavBar';

const displayFont = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-display',
});

const interFont = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-inter',
});

const monoFont = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
});

const tamilFont = Noto_Sans_Tamil({
  subsets: ['tamil'],
  weight: ['400', '500', '600'],
  variable: '--font-tamil',
});

export const metadata: Metadata = {
  title: 'Bold Labs OnCredit — WhatsApp Payment Collection',
  description:
    'B2B payment collection, Meta Tech Partner Embedded Signup v4, DPDP consent & ERP import engine for distributors.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${displayFont.variable} ${interFont.variable} ${monoFont.variable} ${tamilFont.variable}`}
    >
      <body className="min-h-screen antialiased">
        <NavBar />
        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </body>
    </html>
  );
}
