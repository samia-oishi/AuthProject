import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Geist, Geist_Mono } from 'next/font/google';
import { AppFooter } from '@/components/AppFooter';
import { AppHeader } from '@/components/AppHeader';
import { AppProviders } from '@/providers/app-provider';
import './globals.css';

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'AuthProject',
  description: 'Sign up, sign in and manage your account.',
};

/** The frame around every page: header on top, the page in the middle, footer at the bottom. */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <AppProviders>
          <AppHeader />
          <main className="flex-1">{children}</main>
          <AppFooter />
        </AppProviders>
      </body>
    </html>
  );
}
