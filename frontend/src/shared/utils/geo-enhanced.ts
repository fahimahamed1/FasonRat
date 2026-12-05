import type { GpsLocation } from '@/shared/types';
import { downloadFile, timestampedFilename } from '@/shared/export';

const EARTH_RADIUS_M = 6_371_000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

export function totalDistance(locations: GpsLocation[]): number {
  if (locations.length < 2) return 0;
  let dist = 0;
  let prev = locations[0];
  for (let i = 1; i < locations.length; i++) {
    const curr = locations[i];
    if (curr.latitude === 0 && curr.longitude === 0) continue;
    if (curr.latitude === prev.latitude && curr.longitude === prev.longitude) continue;
    dist += haversineDistance(prev.latitude, prev.longitude, curr.latitude, curr.longitude);
    prev = curr;
  }
  return dist;
}

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '0 m';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

export interface Trip {
  startTime: string;
  endTime: string;
  startLat: number;
  startLng: number;
  endLat: number;
  endLng: number;
  pointCount: number;
  distance: number;

  durationSec: number;

  avgSpeed: number;

  maxSpeed: number;
}

export function detectTrips(locations: GpsLocation[], gapMs: number = 5 * 60 * 1000, minPoints: number = 2): Trip[] {
  if (locations.length < minPoints) return [];

  const sorted = [...locations].sort((a, b) => {
    const ta = new Date(a.time).getTime();
    const tb = new Date(b.time).getTime();
    return ta - tb;
  });
  const trips: Trip[] = [];
  let currentTrip: GpsLocation[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    const prevTime = new Date(prev.time).getTime();
    const currTime = new Date(curr.time).getTime();
    if (currTime - prevTime > gapMs) {
      if (currentTrip.length >= minPoints) trips.push(buildTrip(currentTrip));
      currentTrip = [curr];
    } else {
      currentTrip.push(curr);
    }
  }
  if (currentTrip.length >= minPoints) trips.push(buildTrip(currentTrip));
  return trips;
}

function buildTrip(fixes: GpsLocation[]): Trip {
  const start = fixes[0];
  const end = fixes[fixes.length - 1];
  const startTime = new Date(start.time).getTime();
  const endTime = new Date(end.time).getTime();
  const durationSec = Math.max(0, (endTime - startTime) / 1000);
  const dist = totalDistance(fixes);
  const speeds = fixes.map((f) => f.speed ?? 0).filter((s) => s > 0);
  const maxSpeed = speeds.length > 0 ? Math.max(...speeds) : 0;
  const avgSpeed = durationSec > 0 ? dist / durationSec : 0;
  return {
    startTime: start.time,
    endTime: end.time,
    startLat: start.latitude,
    startLng: start.longitude,
    endLat: end.latitude,
    endLng: end.longitude,
    pointCount: fixes.length,
    distance: dist,
    durationSec,
    avgSpeed,
    maxSpeed,
  };
}

function toGpxTime(time: string | number): string {
  const d = new Date(time);
  if (isNaN(d.getTime())) return new Date().toISOString();
  return d.toISOString();
}

export function exportGPX(locations: GpsLocation[], filename?: string): void {
  if (locations.length === 0) return;
  const sorted = [...locations].sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());
  const trkpts = sorted
    .map((loc) => {
      const attrs = [`lat="${loc.latitude}"`, `lon="${loc.longitude}"`];
      const children: string[] = [];
      children.push(`      <time>${toGpxTime(loc.time)}</time>`);
      if (loc.accuracy != null) children.push(`      <hdop>${(loc.accuracy / 5).toFixed(1)}</hdop>`);
      if (loc.altitude != null) children.push(`      <ele>${loc.altitude}</ele>`);
      if (loc.speed != null) children.push(`      <extensions><speed>${loc.speed}</speed></extensions>`);
      return `    <trkpt ${attrs.join(' ')}>\n${children.join('\n')}\n    </trkpt>`;
    })
    .join('\n');
  const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="FasonRat" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>FasonRat GPS Track</name>
    <time>${new Date().toISOString()}</time>
  </metadata>
  <trk>
    <name>Device Track</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;
  const name = filename ?? timestampedFilename('gps_track');
  downloadFile(gpx, name.endsWith('.gpx') ? name : `${name}.gpx`, 'application/gpx+xml');
}

export function exportKML(locations: GpsLocation[], filename?: string): void {
  if (locations.length === 0) return;
  const sorted = [...locations].sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());
  const coordinates = sorted.map((loc) => `${loc.longitude},${loc.latitude},${loc.altitude ?? 0}`).join(' ');
  const placemarks = sorted
    .map(
      (loc, i) => `      <Placemark>
        <name>Point ${i + 1}</name>
        <TimeStamp><when>${toGpxTime(loc.time)}</when></TimeStamp>
        <Point><coordinates>${loc.longitude},${loc.latitude},${loc.altitude ?? 0}</coordinates></Point>
      </Placemark>`,
    )
    .join('\n');
  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>FasonRat GPS Track</name>
    <Style id="trackStyle">
      <LineStyle><color>ff0000ff</color><width>2</width></LineStyle>
    </Style>
    <Placemark>
      <name>Track Path</name>
      <styleUrl>#trackStyle</styleUrl>
      <LineString>
        <tessellate>1</tessellate>
        <coordinates>${coordinates}</coordinates>
      </LineString>
    </Placemark>
${placemarks}
  </Document>
</kml>`;
  const name = filename ?? timestampedFilename('gps_track');
  downloadFile(kml, name.endsWith('.kml') ? name : `${name}.kml`, 'application/vnd.google-earth.kml+xml');
}

interface NominatimResponse {
  display_name?: string;
  address?: {
    road?: string;
    house_number?: string;
    city?: string;
    town?: string;
    village?: string;
    state?: string;
    country?: string;
    country_code?: string;
  };
}

const geocodeCache = new Map<string, string>();
const geocodeInflight = new Map<string, Promise<string>>();
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/reverse';
const MIN_GEOCODE_INTERVAL_MS = 1100;
let lastGeocodeTime = 0;

export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  const cached = geocodeCache.get(key);
  if (cached) return cached;
  const inflight = geocodeInflight.get(key);
  if (inflight) return inflight;
  const promise = (async () => {
    const now = Date.now();
    const elapsed = now - lastGeocodeTime;
    if (elapsed < MIN_GEOCODE_INTERVAL_MS) {
      await new Promise((r) => setTimeout(r, MIN_GEOCODE_INTERVAL_MS - elapsed));
    }
    lastGeocodeTime = Date.now();
    try {
      const url = `${NOMINATIM_URL}?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`;
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',

          Referer: window.location.origin,
        },
      });
      if (!res.ok) return '';
      const data = (await res.json()) as NominatimResponse;
      const addr = data.address;
      if (!addr) return data.display_name ?? '';

      const parts: string[] = [];
      if (addr.road) {
        const road = addr.house_number ? `${addr.house_number} ${addr.road}` : addr.road;
        parts.push(road);
      }
      const city = addr.city || addr.town || addr.village;
      if (city) parts.push(city);
      if (addr.state) parts.push(addr.state);
      if (addr.country) parts.push(addr.country);
      const formatted = parts.join(', ') || data.display_name || '';
      geocodeCache.set(key, formatted);

      if (geocodeCache.size > 500) {
        const firstKey = geocodeCache.keys().next().value;
        if (firstKey) geocodeCache.delete(firstKey);
      }
      return formatted;
    } catch {
      return '';
    } finally {
      geocodeInflight.delete(key);
    }
  })();
  geocodeInflight.set(key, promise);
  return promise;
}

export function clearGeocodeCache(): void {
  geocodeCache.clear();
  geocodeInflight.clear();
}
