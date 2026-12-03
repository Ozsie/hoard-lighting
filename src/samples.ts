import {
  DEFAULT_FALLOFF_PROFILE,
  falloffScalar,
  type LightFalloffProfile,
} from './falloff';
import type { Position } from './types';

// Receiver sampling (M4): pure light samples at a world-space point, for
// consumers that shade actors or other receivers from a set of resolved
// lights. The lit-area polygon is plain input data — resolved by the
// consumer against its own occlusion world — so this module only tests
// containment and attenuates; it never computes visibility itself and
// never changes any blocking semantics.
//
// Coordinate units: world pixels, the same unit as the polygon, the
// center and `radiusPx` (the light's radius in cells × cellSize).
//
// Compatibility: a source with an empty polygon (aura/sparkle effects,
// which have no lit area) samples 0 everywhere; a point outside the
// polygon samples 0, so the hard visibility boundary holds for samples
// exactly as it does for the rendered glow.

// Ray-cast point-in-polygon: whether `point` lies inside `polygon` (all
// in the same world-pixel unit). Polygons with fewer than 3 vertices
// contain nothing. Boundary points are decided by the standard
// even-odd rule; a NaN point reads as outside.
export const pointInPolygon = (
  point: Position,
  polygon: Position[],
): boolean => {
  if (polygon.length < 3) return false;
  if (Number.isNaN(point.x) || Number.isNaN(point.y)) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i];
    const b = polygon[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
};

// One resolved light as a sample source, all in world pixels:
// - `center`: the glow center (alignment/sway/visual position applied).
// - `radiusPx`: the light's radius in world pixels (cells × cellSize).
// - `peak`: the peak brightness in [0, 1] — descriptor intensity times
//   the per-frame animation scale; clamped defensively.
// - `polygon`: the lit-area polygon in world pixels; empty for effects
//   without a lit area (aura, sparkle).
export type LightSampleSource = {
  center: Position;
  radiusPx: number;
  peak: number;
  polygon: Position[];
};

// The sample of one light at a point, in [0, 1]: 0 when the polygon is
// empty or the point lies outside it (the hard visibility boundary),
// otherwise `peak × falloff` at the normalized distance from the center.
// A zero/invalid radiusPx means no reach beyond the center point itself
// (the same semantics as `lightFalloffAt`); a NaN distance reads as 0.
export const lightSampleAt = (
  source: LightSampleSource,
  point: Position,
  profile: LightFalloffProfile | undefined = DEFAULT_FALLOFF_PROFILE,
): number => {
  if (source.polygon.length < 3) return 0;
  if (!pointInPolygon(point, source.polygon)) return 0;
  const distance = Math.hypot(
    point.x - source.center.x,
    point.y - source.center.y,
  );
  const t =
    source.radiusPx > 0
      ? distance / source.radiusPx
      : distance <= 0
        ? 0
        : Number.POSITIVE_INFINITY;
  const peak = Number.isNaN(source.peak)
    ? 0
    : Math.min(1, Math.max(0, source.peak));
  const sample = peak * falloffScalar(profile, t);
  return Number.isNaN(sample) ? 0 : sample;
};

// The result of sampling several lights at one point.
export type IlluminationSample = {
  // One scalar per source, aligned with the input array, each in [0, 1].
  samples: number[];
  // The plain sum of the samples — deliberately unclamped: consumers
  // clamp it to [0, 1] for artwork/actor illumination, while glow
  // compositing may want the raw overlap amount.
  total: number;
};

// Samples every source at `point`: per-light scalars plus their sum.
// Sources with empty polygons (aura/sparkle) or whose polygon does not
// contain the point contribute 0, so undiscovered or walled-off areas
// stay dark. An unnamed profile evaluates as the compatibility default.
export const sampleIlluminationAt = (
  sources: LightSampleSource[],
  point: Position,
  profile?: LightFalloffProfile,
): IlluminationSample => {
  const samples = sources.map((source) =>
    lightSampleAt(source, point, profile),
  );
  return {
    samples,
    total: samples.reduce((sum, value) => sum + value, 0),
  };
};
