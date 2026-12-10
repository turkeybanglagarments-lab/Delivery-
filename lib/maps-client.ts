export function emitMapsQuotaExceeded(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

export function isMapsQuotaError(err: unknown): boolean {
  const msg = String(err || '');
  return (
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OverQuotaMapError') ||
    msg.includes('QuotaExceededError') ||
    msg.includes('429')
  );
}

export function requestBrowserGps(): Promise<{
  lat: number;
  lng: number;
  accuracyMeters: number;
}> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('GPS geolocation is not supported on this device/browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracyMeters: Math.round(pos.coords.accuracy || 0),
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('Location permission denied. Please allow GPS access in device settings.'));
        } else if (err.code === err.TIMEOUT) {
          reject(new Error('GPS signal timed out. Try moving near a window or pinning on map.'));
        } else {
          reject(new Error('Unable to acquire device GPS coordinates.'));
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
    );
  });
}

export async function geocodeAddressViaProxy(
  address: string,
  accessToken: string
): Promise<{ lat: number; lng: number; formattedAddress: string }> {
  const res = await fetch('/api/maps/geocode', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ address }),
  });

  const data = await res.json().catch(() => ({}));
  if (res.status === 429 || data?.quotaExceeded) {
    emitMapsQuotaExceeded();
    throw new Error('Google Maps geocoding quota reached.');
  }
  if (!res.ok) {
    throw new Error(data.error || 'Could not locate address on Google Maps.');
  }
  return {
    lat: Number(data.lat),
    lng: Number(data.lng),
    formattedAddress: String(data.formattedAddress || address),
  };
}
