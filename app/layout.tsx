import type { Metadata, Viewport } from 'next';
import { Outfit, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const outfit = Outfit({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-display',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Delivery Management — Turkey Bangla Garments Ltd.',
  description:
    'Futuristic 3D delivery, shipment tracking, COD collection, and logistics management system for Turkey Bangla Garments Ltd.',
  manifest: '/manifest.json',
  openGraph: {
    title: 'Delivery Management — Turkey Bangla Garments Ltd.',
    description:
      'Futuristic 3D delivery, shipment tracking, COD collection, and logistics management system for Turkey Bangla Garments Ltd.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Delivery Management — Turkey Bangla Garments Ltd.',
    description:
      'Futuristic 3D delivery, shipment tracking, COD collection, and logistics management system for Turkey Bangla Garments Ltd.',
  },
};

export const viewport: Viewport = {
  themeColor: '#030A1C',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`dark ${outfit.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#030A1C] text-slate-100 font-sans antialiased selection:bg-cyan-500/30 selection:text-cyan-100"
      >
        {children}
      </body>
    </html>
  );
}
