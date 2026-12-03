import { describe, expect, it } from 'vitest';
import {
  lightSampleAt,
  pointInPolygon,
  sampleIlluminationAt,
  type LightSampleSource,
} from './samples';
import {
  DEFAULT_FALLOFF_PROFILE,
  LightFalloffProfile,
  lightFalloffAt,
} from './falloff';
import type { LightSource } from './types';

const CELL = 32;

// A large square polygon in world pixels: big enough that sample points
// near and beyond the 4-cell radius stay inside it, so the radius (not
// the polygon) decides those cases.
const SQUARE = [
  { x: -512, y: -512 },
  { x: 512, y: -512 },
  { x: 512, y: 512 },
  { x: -512, y: 512 },
];

// A concave (L-shaped) polygon: the notch (50..100, 50..100) is outside.
const L_SHAPE = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 50 },
  { x: 50, y: 50 },
  { x: 50, y: 100 },
  { x: 0, y: 100 },
];

const source = (
  overrides: Partial<LightSampleSource> = {},
): LightSampleSource => ({
  center: { x: 50, y: 50 },
  radiusPx: 4 * CELL,
  peak: 0.5,
  polygon: SQUARE,
  ...overrides,
});

describe('pointInPolygon', () => {
  it('classifies inside, outside and notch points of a concave polygon', () => {
    expect(pointInPolygon({ x: 25, y: 25 }, SQUARE)).toBe(true);
    expect(pointInPolygon({ x: 600, y: 50 }, SQUARE)).toBe(false);
    expect(pointInPolygon({ x: 25, y: 75 }, L_SHAPE)).toBe(true);
    expect(pointInPolygon({ x: 75, y: 75 }, L_SHAPE)).toBe(false);
    expect(pointInPolygon({ x: 75, y: 25 }, L_SHAPE)).toBe(true);
  });

  it('treats degenerate polygons as empty and NaN points as outside', () => {
    expect(pointInPolygon({ x: 1, y: 1 }, [])).toBe(false);
    expect(
      pointInPolygon({ x: 1, y: 1 }, [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ]),
    ).toBe(false);
    expect(pointInPolygon({ x: Number.NaN, y: 1 }, SQUARE)).toBe(false);
  });
});

describe('lightSampleAt', () => {
  it('is 0 outside the polygon and at/beyond the radius, full peak at the center', () => {
    const s = source();
    expect(lightSampleAt(s, { x: 50, y: 50 })).toBeCloseTo(0.5, 10);
    expect(lightSampleAt(s, { x: 600, y: 50 })).toBe(0); // outside polygon
    expect(lightSampleAt(s, { x: 50, y: 50 + 4 * CELL })).toBe(0); // at radius edge
    expect(lightSampleAt(s, { x: 50, y: 50 + 8 * CELL })).toBe(0); // beyond
    expect(lightSampleAt(s, { x: 50, y: 50 + 2 * CELL })).toBeGreaterThan(0);
  });

  it('matches the shared falloff curve at the same normalized distance', () => {
    const s = source({ peak: 1 });
    const distance = 2 * CELL;
    const light: LightSource = { position: { x: 0, y: 0 }, radius: 4 };
    for (const profile of [
      undefined,
      LightFalloffProfile.LEGACY,
      LightFalloffProfile.LINEAR,
      LightFalloffProfile.SMOOTH,
    ]) {
      expect(lightSampleAt(s, { x: 50 + distance, y: 50 }, profile)).toBe(
        lightFalloffAt(
          light,
          CELL,
          distance,
          profile ?? DEFAULT_FALLOFF_PROFILE,
        ),
      );
    }
  });

  it('scales by peak and clamps an out-of-range peak', () => {
    expect(lightSampleAt(source({ peak: 0.25 }), { x: 50, y: 50 })).toBeCloseTo(
      0.25,
      10,
    );
    expect(lightSampleAt(source({ peak: 3 }), { x: 50, y: 50 })).toBeCloseTo(
      1,
      10,
    );
    expect(lightSampleAt(source({ peak: Number.NaN }), { x: 50, y: 50 })).toBe(
      0,
    );
  });

  it('treats an empty polygon as no area light and a zero radius as center-only', () => {
    expect(lightSampleAt(source({ polygon: [] }), { x: 50, y: 50 })).toBe(0);
    const s = source({ radiusPx: 0 });
    expect(lightSampleAt(s, { x: 50, y: 50 })).toBeCloseTo(0.5, 10);
    expect(lightSampleAt(s, { x: 51, y: 50 })).toBe(0);
    const invalid = source({ radiusPx: Number.NaN });
    expect(lightSampleAt(invalid, { x: 50, y: 50 })).toBeCloseTo(0.5, 10);
    expect(lightSampleAt(invalid, { x: 51, y: 50 })).toBe(0);
  });

  it('reads a NaN point as 0', () => {
    expect(lightSampleAt(source(), { x: Number.NaN, y: 50 })).toBe(0);
  });
});

describe('sampleIlluminationAt', () => {
  it('returns per-light samples and their unclamped sum', () => {
    const near = source({ peak: 0.5 });
    const far = source({ center: { x: 50, y: 50 + 3 * CELL }, peak: 0.8 });
    const point = { x: 50, y: 50 };
    const result = sampleIlluminationAt(
      [near, far],
      point,
      LightFalloffProfile.LINEAR,
    );
    expect(result.samples).toHaveLength(2);
    expect(result.samples[0]).toBeCloseTo(0.5, 10); // at its own center
    // far is 3 cells away of a 4-cell radius: linear falloff 0.25, peak 0.8.
    expect(result.samples[1]).toBeCloseTo(0.8 * 0.25, 10);
    expect(result.total).toBeCloseTo(0.5 + 0.2, 10);
    // Unclamped: two full-peak centers sum past 1.
    const overlap = sampleIlluminationAt(
      [source({ peak: 1 }), source({ peak: 1 })],
      point,
    );
    expect(overlap.total).toBeCloseTo(2, 10);
  });

  it('drops lights whose polygon does not contain the point (visibility boundary)', () => {
    const walledOff = source({
      polygon: [
        { x: 200, y: 200 },
        { x: 300, y: 200 },
        { x: 300, y: 300 },
        { x: 200, y: 300 },
      ],
    });
    const result = sampleIlluminationAt([source(), walledOff], {
      x: 50,
      y: 50,
    });
    expect(result.samples[1]).toBe(0);
    expect(result.total).toBeCloseTo(result.samples[0], 10);
  });

  it('handles an empty source list', () => {
    expect(sampleIlluminationAt([], { x: 0, y: 0 })).toEqual({
      samples: [],
      total: 0,
    });
  });
});
