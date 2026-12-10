import { NextRequest, NextResponse } from 'next/server';

export async function GET(req: NextRequest) {
  const sizeParam = Number(req.nextUrl.searchParams.get('size') || '192');
  const size = Number.isFinite(sizeParam) ? Math.min(Math.max(sizeParam, 64), 1024) : 192;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 120 120" fill="none">
  <defs>
    <radialGradient id="bg" cx="50%" cy="40%" r="65%">
      <stop offset="0%" stop-color="#0D2766"/>
      <stop offset="100%" stop-color="#030A1C"/>
    </radialGradient>
    <linearGradient id="metal" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="50%" stop-color="#94A3B8"/>
      <stop offset="100%" stop-color="#E2E8F0"/>
    </linearGradient>
    <linearGradient id="swoosh" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#F59E0B"/>
      <stop offset="60%" stop-color="#FBBF24"/>
      <stop offset="100%" stop-color="#38BDF8"/>
    </linearGradient>
  </defs>
  <rect width="120" height="120" rx="28" fill="url(#bg)"/>
  <ellipse cx="60" cy="64" rx="46" ry="20" transform="rotate(-18 60 64)" stroke="url(#swoosh)" stroke-width="5" fill="none"/>
  <text x="60" y="75" text-anchor="middle" font-family="Arial, sans-serif" font-weight="900" font-style="italic" font-size="48" fill="url(#metal)">TB</text>
</svg>`;

  return new NextResponse(svg, {
    headers: {
      'Content-Type': 'image/svg+xml',
      'Cache-Control': 'public, max-age=86400',
    },
  });
}
