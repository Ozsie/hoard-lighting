import { lightCenter } from './alignment';
import {
  DEFAULT_FALLOFF_PROFILE,
  lightFalloffAt,
  type LightFalloffProfile,
} from './falloff';
import type { LightSource } from './types';

// Height-aware surface geometry (M3): optional emitter/receiver contracts
// plus pure distance and diffuse-facing math, so consumers can shade
// surfaces that sit at different heights (floors, wall faces, ceilings)
// without this package knowing what a wall or a floor is.
//
// Coordinate units: all 3D coordinates are in WORLD PIXELS — the same
// unit as `cellSize` and the 2D world plane the visibility polygons live
// in (`lightCenter` output). The floor plane is z = 0 and z grows
// upward, so a light's 2D glow center lifts to 3D as
// (center.x, center.y, heightPx).
//
// Defaults and compatibility behavior:
// - An emitter without a height sits on the floor plane (z = 0) —
//   `DEFAULT_EMITTER_HEIGHT_PX` — which is exactly the current 2D
//   behavior: the 3D distance then equals the 2D distance.
// - A receiver without a normal is treated as fully facing the emitter
//   (facing = 1), reproducing the current floor-only shading.
// - An unnamed profile evaluates as DEFAULT_FALLOFF_PROFILE ('legacy'),
//   like everywhere else in the package.
// - With a floor-plane emitter and a normal-less receiver,
//   `surfaceIllumination` returns exactly
//   `lightFalloffAt(light, cellSize, distance2D, profile)`.
//
// These calculations are pure surface shading: they never touch the
// visibility polygon, occlusion or any blocking semantics.

// A point or direction in 3D world space, in world pixels (floor plane
// z = 0, z grows upward).
export type Vec3 = {
  x: number;
  y: number;
  z: number;
};

// The default emitter height above the floor plane, in world pixels: on
// the floor itself — the 2D compatibility default.
export const DEFAULT_EMITTER_HEIGHT_PX = 0;

// An emitter's geometry: its position in 3D world space. Future finite-
// emitter work (soft shadows, M5) can extend this shape; the position is
// all the surface shading needs.
export type EmitterGeometry = {
  position: Vec3;
};

// A receiver's geometry: a sample point on the receiving surface in 3D
// world space, plus the surface's outward normal at that point. The
// normal is optional: without it the receiver is treated as fully facing
// the emitter (facing = 1) — the 2D compatibility behavior. Normals need
// not be unit length; they are normalized defensively.
export type ReceiverGeometry = {
  point: Vec3;
  normal?: Vec3;
};

// The result of sampling one receiver against one emitter: the pure
// pieces, so consumers can combine them however their renderer needs.
export type SurfaceSample = {
  // The 3D distance from the emitter to the receiver point, world pixels.
  distance: number;
  // The falloff scalar at that distance (profile applied), in [0, 1].
  falloff: number;
  // The diffuse (Lambert) facing in [0, 1]: 1 when the receiver has no
  // normal (compatibility), else the clamped dot product of the surface
  // normal with the direction to the emitter.
  facing: number;
  // falloff * facing: the surface illumination scalar in [0, 1], before
  // the light's intensity and animation scale.
  scalar: number;
};

// The emitter position of a light in 3D world space: the 2D glow center
// (alignment, sway and visual position applied) lifted to `heightPx`
// above the floor plane. Without `heightPx` the emitter sits on the
// floor plane (z = 0) — the compatibility default.
export const emitterPosition3D = (
  light: LightSource,
  cellSize: number,
  timeMs = 0,
  heightPx: number = DEFAULT_EMITTER_HEIGHT_PX,
): Vec3 => {
  const center = lightCenter(light, cellSize, timeMs);
  return { x: center.x, y: center.y, z: heightPx };
};

// The 3D distance between two points, in the same world-pixel units as
// their coordinates. Non-finite components read as NaN distance.
export const distance3D = (a: Vec3, b: Vec3): number =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// The diffuse (Lambert) facing of a surface normal toward a point, in
// [0, 1]: the dot product of the normalized normal with the normalized
// direction from `from` to `to`, clamped at 0 (light behind the surface
// contributes nothing). Degenerate cases: a zero-length normal faces
// nothing (0); a zero-length direction (emitter exactly on the receiver
// point) faces fully (1); non-finite input reads as 0.
export const diffuseFacing = (normal: Vec3, from: Vec3, to: Vec3): number => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const length = Math.hypot(dx, dy, dz);
  const normalLength = Math.hypot(normal.x, normal.y, normal.z);
  if (!Number.isFinite(length) || !Number.isFinite(normalLength)) return 0;
  if (normalLength === 0) return 0;
  if (length === 0) return 1;
  const dot =
    (normal.x * dx + normal.y * dy + normal.z * dz) / (normalLength * length);
  if (Number.isNaN(dot)) return 0;
  return Math.min(1, Math.max(0, dot));
};

// Samples one receiver against one emitter: the 3D distance, the
// falloff scalar at that distance (the light's radius in cells converted
// through cellSize, exactly like the 2D `lightFalloffAt`), the diffuse
// facing, and their product — the illumination scalar in [0, 1] before
// intensity and animation. `receiver.normal` omitted means facing 1, so
// a floor-plane emitter and a normal-less receiver reproduce the pure 2D
// falloff bit-for-bit. The scalar is the raw surface response; consumers
// multiply it by the light's intensity, color and animation scale as
// they already do.
export const surfaceIllumination = (
  light: LightSource,
  emitter: EmitterGeometry,
  receiver: ReceiverGeometry,
  cellSize: number,
  profile: LightFalloffProfile | undefined = DEFAULT_FALLOFF_PROFILE,
): SurfaceSample => {
  const distance = distance3D(emitter.position, receiver.point);
  const falloff = lightFalloffAt(light, cellSize, distance, profile);
  const facing =
    receiver.normal === undefined
      ? 1
      : diffuseFacing(receiver.normal, receiver.point, emitter.position);
  const scalar = falloff * facing;
  return {
    distance,
    falloff,
    facing,
    scalar: Number.isNaN(scalar) ? 0 : scalar,
  };
};
