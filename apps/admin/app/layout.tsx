import type { Metadata } from 'next';
import { Geist } from 'next/font/google';
import './globals.css';
import DialogHost from '@ecom/shared/DialogHost';

const geist = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'Clickit Admin',
  description: 'Admin panel for Clickit E-Commerce Private Limited.',
  manifest: '/manifest.json',
  icons: {
    icon: '/unnamed.webp',
    apple: '/unnamed.webp',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Clickit Admin',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geist.variable} h-full`}>
      <body className="min-h-full flex flex-col"><DialogHost>{children}</DialogHost></body>
    </html>
  );
}
