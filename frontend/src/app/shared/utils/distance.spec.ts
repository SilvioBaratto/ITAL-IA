import { distanceKm } from './distance';

const TRIESTE = { latitude: 45.6495, longitude: 13.7768 };
const UDINE = { latitude: 46.0569, longitude: 13.2371 };

describe('distanceKm', () => {
  it('measures the way between two towns', () => {
    expect(distanceKm(TRIESTE, UDINE)).toBeCloseTo(61.7, 0);
    expect(distanceKm(UDINE, TRIESTE)).toBeCloseTo(61.7, 0);
  });

  it('is nothing from a point to itself', () => {
    expect(distanceKm(TRIESTE, TRIESTE)).toBe(0);
  });
});
