import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/server/auth';

export async function POST(req: NextRequest) {
  const auth = authenticateRequest(req, 'orders');
  if ('error' in auth) return auth.error;

  const apiKey =
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    '';

  if (!apiKey) {
    return NextResponse.json(
      { error: 'Google Maps API key is not configured on this server.' },
      { status: 503 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const address = String(body.address || '').trim().slice(0, 300);
  if (!address) {
    return NextResponse.json({ error: 'Address is required for geocoding.' }, { status: 400 });
  }

  try {
    // Official Geocoding REST API (server-side proxy per CORS compliance; never legacy JS Geocoder)
    const url =
      `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}` +
      `&region=bd&key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url, { cache: 'no-store' });
    const data = await res.json().catch(() => ({}));

    if (
      res.status === 429 ||
      data?.status === 'OVER_QUERY_LIMIT' ||
      data?.error?.status === 'RESOURCE_EXHAUSTED'
    ) {
      return NextResponse.json(
        {
          error: 'Google Maps geocoding quota reached.',
          quotaExceeded: true,
        },
        { status: 429 }
      );
    }

    if (data?.status === 'REQUEST_DENIED') {
      return NextResponse.json(
        {
          error:
            data.error_message ||
            'Geocoding API request denied. Verify API enablement or key restrictions.',
        },
        { status: 403 }
      );
    }

    const first = Array.isArray(data?.results) ? data.results[0] : null;
    const loc = first?.geometry?.location;
    if (!first || typeof loc?.lat !== 'number' || typeof loc?.lng !== 'number') {
      return NextResponse.json(
        { error: 'Address could not be resolved to coordinates.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      lat: loc.lat,
      lng: loc.lng,
      formattedAddress: String(first.formatted_address || address),
      placeId: typeof first.place_id === 'string' ? first.place_id : undefined,
    });
  } catch {
    return NextResponse.json(
      { error: 'Unable to reach Google Maps Geocoding service.' },
      { status: 502 }
    );
  }
}
