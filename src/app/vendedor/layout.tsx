import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'Casaca Ventas',
  robots: { index: false, follow: false },
  manifest: '/vendedor.webmanifest',
  icons: { icon: '/favicon.svg', apple: '/apple-icon' },
  appleWebApp: { capable: true, title: 'Casaca Ventas', statusBarStyle: 'black-translucent' },
};

export const viewport: Viewport = {
  themeColor: '#0B1F3A',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function VendedorLayout({ children }: { children: React.ReactNode }) {
  return children;
}
