import type { Metadata, Viewport } from 'next';
import { Geist } from 'next/font/google';
import './globals.css';
import Footer from '../components/Footer';
import MobileBottomNav from '../components/MobileBottomNav';
import SplashLoader from '../components/SplashLoader';
import ProfileCompletePrompt from '../components/ProfileCompletePrompt';
import { LocationProvider } from '../lib/LocationContext';
import GlobalLocationPrompt from '../components/GlobalLocationPrompt';
import RealtimeListener from '../components/RealtimeListener';
import GlobalHeader from '../components/GlobalHeader';

const geist = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });

export const viewport: Viewport = {
  themeColor: '#05c56a',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: {
    default: 'Clickit',
    template: '%s | Clickit',
  },
  description: 'Shop everyday essentials with Clickit E-Commerce Private Limited.',
  manifest: '/manifest.json',
  icons: {
    icon: '/clickit-logo.webp',
    apple: '/clickit-logo.webp',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Clickit',
  },
  openGraph: {
    type: 'website',
    siteName: 'Clickit',
    title: 'Clickit',
    description: 'Shop everyday essentials with Clickit.',
  },
};


async function getSettings() {
  const configuredApiUrl = process.env.API_URL?.trim();
  if (!configuredApiUrl) {
    throw new Error('API_URL must be configured to load storefront settings');
  }
  const apiUrl = configuredApiUrl.replace(/\/+$/, '');

  try {
    const res = await fetch(`${apiUrl}/settings/public`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(10000)
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSettings();
  const savedPrimary = settings?.appTheme?.primaryColor;
  const savedSecondary = settings?.appTheme?.secondaryColor;
  const primaryColor = savedPrimary === '#4f39f6' ? '#05b966' : savedPrimary || '#05b966';
  const secondaryColor = savedSecondary === '#615fff' ? '#0d8c51' : savedSecondary || '#0d8c51';

  const themeStyles = settings?.appTheme ? {
    '--theme-primary': primaryColor,
    '--theme-primary-dark': primaryColor === '#05b966' ? '#039550' : primaryColor,
    '--theme-primary-light': savedPrimary ? `${primaryColor}20` : '#e9fbe9',
    '--theme-secondary': secondaryColor,
    '--bg-image': settings.backgroundImage ? `url(${settings.backgroundImage})` : 'none',
  } as React.CSSProperties : {
    '--theme-primary': '#05b966',
    '--theme-primary-dark': '#039550',
    '--theme-primary-light': '#e9fbe9',
    '--theme-secondary': '#0d8c51',
    '--bg-image': 'none',
  } as React.CSSProperties;

  return (
    <html lang="en" className={`${geist.variable} h-full`} style={themeStyles}>
      <body className="min-h-full flex flex-col bg-gray-50" style={{ backgroundImage: 'var(--bg-image)', backgroundSize: 'cover', backgroundAttachment: 'fixed', backgroundPosition: 'center' }}>
        <LocationProvider>
          <SplashLoader />
          <ProfileCompletePrompt />
          <GlobalHeader />
          {children}
          <Footer />
          <MobileBottomNav />
          <GlobalLocationPrompt />
          <RealtimeListener />
        </LocationProvider>
      </body>
    </html>
  );
}
