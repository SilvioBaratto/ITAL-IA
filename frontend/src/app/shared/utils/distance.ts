const EARTH_RADIUS_KM = 6371;
const DEGREES_PER_HALF_TURN = 180;

/** A point on Earth, in decimal degrees. */
export interface Coordinates {
  latitude: number;
  longitude: number;
}

const toRadians = (degrees: number) => (degrees * Math.PI) / DEGREES_PER_HALF_TURN;

/**
 * The distance between two points along the surface of the Earth, taken as a sphere.
 *
 * @param from - one end
 * @param to - the other end
 * @returns the distance in kilometres
 */
export function distanceKm(from: Coordinates, to: Coordinates): number {
  const latitudeHalfChord = Math.sin(toRadians(to.latitude - from.latitude) / 2);
  const longitudeHalfChord = Math.sin(toRadians(to.longitude - from.longitude) / 2);
  const haversine =
    latitudeHalfChord ** 2 +
    Math.cos(toRadians(from.latitude)) * Math.cos(toRadians(to.latitude)) * longitudeHalfChord ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(haversine));
}
