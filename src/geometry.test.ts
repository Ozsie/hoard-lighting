import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EMITTER_HEIGHT_PX,
  diffuseFacing,
  distance3D,
  emitterPosition3D,
  surfaceIllumination,
  type EmitterGeometry,
  type ReceiverGeometry,
  type Vec3,
} from './geometry';
import { lightCenter } from './alignment';
import {
  DEFAULT_FALLOFF_PROFILE,
  LightFalloffProfile,
  lightFalloffAt,
} from './falloff';
import { DEFAULT_LIGHT_RADIUS } from './lights';
import { LightAlignment, type LightSource } from './types';

const CELL = 32;

const light = (overrides: Partial<LightSource> = {}): LightSource => ({
  position: { x: 1, y: 1 },
  ...overrides,
});

const emitter = (position: Vec3): EmitterGeometry => ({ position });

const receiver = (point: Vec3, normal?: Vec3): ReceiverGeometry => ({
  point,
  normal,
});

const UP: Vec3 = { x: 0, y: 0, z: 1 };

describe('distance3D', () => {
  it('measures the 3D distance in the coordinate unit (world pixels)', () => {
    expect(distance3D({ x: 0, y: 0, z: 0 }, { x: 3, y: 4, z: 0 })).toBe(5);
    expect(distance3D({ x: 0, y: 0, z: 0 }, { x: 2, y: 3, z: 6 })).toBe(7);
    expect(distance3D({ x: 1, y: 2, z: 3 }, { x: 1, y: 2, z: 3 })).toBe(0);
    expect(distance3D({ x: -1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 })).toBe(2);
  });

  it('reduces to the 2D distance on the floor plane', () => {
    const a: Vec3 = { x: 0, y: 0, z: 0 };
    const b: Vec3 = { x: 30, y: 40, z: 0 };
    expect(distance3D(a, b)).toBe(Math.hypot(30, 40));
  });

  it('reads non-finite coordinates as NaN distance', () => {
    expect(Number.isNaN(distance3D({ x: Number.NaN, y: 0, z: 0 }, UP))).toBe(
      true,
    );
  });
});

describe('diffuseFacing', () => {
  const origin: Vec3 = { x: 0, y: 0, z: 0 };

  it('is 1 when the emitter is straight along the normal', () => {
    expect(diffuseFacing(UP, origin, { x: 0, y: 0, z: 10 })).toBe(1);
    expect(
      diffuseFacing({ x: 1, y: 0, z: 0 }, origin, { x: 5, y: 0, z: 0 }),
    ).toBe(1);
  });

  it('is the clamped cosine of the angle to the emitter', () => {
    // 45 degrees above the floor plane: cos(45°) = sqrt(2)/2.
    expect(diffuseFacing(UP, origin, { x: 10, y: 0, z: 10 })).toBeCloseTo(
      Math.SQRT1_2,
      10,
    );
    // Horizontal emitter seen by an up-facing surface: grazing, facing 0.
    expect(diffuseFacing(UP, origin, { x: 10, y: 0, z: 0 })).toBe(0);
  });

  it('is 0 when the emitter is behind the surface', () => {
    expect(diffuseFacing(UP, origin, { x: 0, y: 0, z: -10 })).toBe(0);
    expect(
      diffuseFacing({ x: -1, y: 0, z: 0 }, origin, { x: 5, y: 0, z: 0 }),
    ).toBe(0);
  });

  it('normalizes non-unit normals', () => {
    expect(
      diffuseFacing({ x: 0, y: 0, z: 7 }, origin, { x: 0, y: 0, z: 3 }),
    ).toBe(1);
    expect(
      diffuseFacing({ x: 0, y: 0, z: 2 }, origin, { x: 2, y: 0, z: 2 }),
    ).toBeCloseTo(Math.SQRT1_2, 10);
  });

  it('treats a co-located emitter as fully facing and a zero normal as facing nothing', () => {
    expect(diffuseFacing(UP, origin, origin)).toBe(1);
    expect(
      diffuseFacing({ x: 0, y: 0, z: 0 }, origin, { x: 1, y: 0, z: 0 }),
    ).toBe(0);
  });

  it('reads non-finite input as 0', () => {
    expect(diffuseFacing(UP, origin, { x: Number.NaN, y: 0, z: 1 })).toBe(0);
    expect(
      diffuseFacing({ x: Number.POSITIVE_INFINITY, y: 0, z: 0 }, origin, {
        x: 1,
        y: 0,
        z: 0,
      }),
    ).toBe(0);
  });
});

describe('emitterPosition3D', () => {
  it('lifts the 2D glow center to the given height', () => {
    const l = light({ radius: 4 });
    const center = lightCenter(l, CELL);
    expect(emitterPosition3D(l, CELL, 0, 24)).toEqual({
      x: center.x,
      y: center.y,
      z: 24,
    });
  });

  it('defaults to the floor plane (the compatibility default)', () => {
    expect(DEFAULT_EMITTER_HEIGHT_PX).toBe(0);
    const l = light();
    const atDefault = emitterPosition3D(l, CELL);
    const atZero = emitterPosition3D(l, CELL, 0, 0);
    expect(atDefault).toEqual(atZero);
    expect(atDefault.z).toBe(0);
    expect(atDefault.x).toBe(lightCenter(l, CELL).x);
    expect(atDefault.y).toBe(lightCenter(l, CELL).y);
  });

  it('follows the alignment and the animation time like the 2D center', () => {
    const l = light({ alignment: LightAlignment.TOP_LEFT });
    const lifted = emitterPosition3D(l, CELL, 0, 10);
    const center = lightCenter(l, CELL, 0);
    expect(lifted.x).toBe(center.x);
    expect(lifted.y).toBe(center.y);
    const swaying = light({ effect: 'sway', rate: 2 });
    expect(emitterPosition3D(swaying, CELL, 500, 5).z).toBe(5);
    expect(emitterPosition3D(swaying, CELL, 500, 5).x).toBe(
      lightCenter(swaying, CELL, 500).x,
    );
  });
});

describe('surfaceIllumination', () => {
  it('reproduces the pure 2D falloff for a floor-plane emitter and a normal-less receiver', () => {
    const l = light({ radius: 4 });
    const e = emitter(emitterPosition3D(l, CELL));
    for (const dx of [0, CELL, 2.5 * CELL, 4 * CELL, 9 * CELL]) {
      for (const dy of [0, 7, 2 * CELL]) {
        const r = receiver({
          x: e.position.x + dx,
          y: e.position.y + dy,
          z: 0,
        });
        for (const profile of [
          undefined,
          LightFalloffProfile.LEGACY,
          LightFalloffProfile.LINEAR,
          LightFalloffProfile.SMOOTH,
        ]) {
          const sample = surfaceIllumination(l, e, r, CELL, profile);
          const distance2D = Math.hypot(dx, dy);
          expect(sample.distance).toBeCloseTo(distance2D, 10);
          expect(sample.facing).toBe(1);
          expect(sample.falloff).toBe(
            lightFalloffAt(
              l,
              CELL,
              distance2D,
              profile ?? DEFAULT_FALLOFF_PROFILE,
            ),
          );
          expect(sample.scalar).toBe(sample.falloff);
        }
      }
    }
  });

  it('uses the 3D distance for the falloff when the emitter has a height', () => {
    const l = light({ radius: 4 });
    // Emitter 2 cells above a floor point: distance is 2 cells, t = 0.5.
    const e = emitter({ x: 0, y: 0, z: 2 * CELL });
    const r = receiver({ x: 0, y: 0, z: 0 }, UP);
    const sample = surfaceIllumination(
      l,
      e,
      r,
      CELL,
      LightFalloffProfile.LINEAR,
    );
    expect(sample.distance).toBe(2 * CELL);
    expect(sample.facing).toBe(1); // straight below an up-facing floor
    expect(sample.falloff).toBeCloseTo(0.5, 10);
    expect(sample.scalar).toBeCloseTo(0.5, 10);
  });

  it('combines height distance and diffuse facing for an off-axis floor receiver', () => {
    const l = light({ radius: 8 });
    // Emitter at height h above the origin; receiver on the floor at
    // horizontal distance d: distance = sqrt(d^2 + h^2), facing = h / distance.
    const h = 3 * CELL;
    const d = 4 * CELL;
    const e = emitter({ x: 0, y: 0, z: h });
    const r = receiver({ x: d, y: 0, z: 0 }, UP);
    const sample = surfaceIllumination(
      l,
      e,
      r,
      CELL,
      LightFalloffProfile.LINEAR,
    );
    const distance = 5 * CELL;
    expect(sample.distance).toBeCloseTo(distance, 10);
    expect(sample.facing).toBeCloseTo(h / distance, 10);
    expect(sample.falloff).toBeCloseTo(1 - distance / (8 * CELL), 10);
    expect(sample.scalar).toBeCloseTo(
      (1 - distance / (8 * CELL)) * (h / distance),
      10,
    );
  });

  it('shades a wall face by its normal: the facing side is lit, the away side is dark', () => {
    const l = light({ radius: 8 });
    // Floor emitter beside a wall; the wall face normal points at it.
    const e = emitter({ x: 0, y: 0, z: 0 });
    const groundWallPoint: Vec3 = { x: 2 * CELL, y: 0, z: 0 };
    const facing = surfaceIllumination(
      l,
      e,
      receiver(groundWallPoint, { x: -1, y: 0, z: 0 }),
      CELL,
      LightFalloffProfile.LINEAR,
    );
    expect(facing.facing).toBeCloseTo(1, 10); // emitter straight along the normal
    expect(facing.distance).toBeCloseTo(2 * CELL, 10);
    expect(facing.scalar).toBeCloseTo(1 - 2 / 8, 10);
    const away = surfaceIllumination(
      l,
      e,
      receiver(groundWallPoint, { x: 1, y: 0, z: 0 }),
      CELL,
      LightFalloffProfile.LINEAR,
    );
    expect(away.facing).toBe(0);
    expect(away.scalar).toBe(0);
    // A wall sample above the emitter is at a grazing angle: the facing
    // is the cosine, 2 / sqrt(2^2 + 1^2) in cell units.
    const raised = surfaceIllumination(
      l,
      e,
      receiver({ x: 2 * CELL, y: 0, z: CELL }, { x: -1, y: 0, z: 0 }),
      CELL,
      LightFalloffProfile.LINEAR,
    );
    expect(raised.facing).toBeCloseTo(2 / Math.sqrt(5), 10);
  });

  it('drops the wall-face response as the emitter rises above it', () => {
    const l = light({ radius: 8 });
    const wallPoint: Vec3 = { x: 2 * CELL, y: 0, z: CELL };
    const normal: Vec3 = { x: -1, y: 0, z: 0 };
    // Emitter on the floor: the wall sample is above it, grazing angle.
    // Emitter at the wall sample's own height: the direction is
    // horizontal, facing 1. Lifted above: facing falls with the cosine.
    const onFloor = surfaceIllumination(
      l,
      emitter({ x: 0, y: 0, z: 0 }),
      receiver(wallPoint, normal),
      CELL,
    );
    const atHeight = surfaceIllumination(
      l,
      emitter({ x: 0, y: 0, z: CELL }),
      receiver(wallPoint, normal),
      CELL,
    );
    const above = surfaceIllumination(
      l,
      emitter({ x: 0, y: 0, z: 3 * CELL }),
      receiver(wallPoint, normal),
      CELL,
    );
    expect(onFloor.facing).toBeCloseTo(2 / Math.sqrt(5), 10);
    expect(atHeight.facing).toBeCloseTo(1, 10);
    expect(above.facing).toBeCloseTo(1 / Math.SQRT2, 10);
    expect(above.facing).toBeLessThan(atHeight.facing);
    expect(above.distance).toBeCloseTo(Math.hypot(2 * CELL, 2 * CELL), 10);
  });

  it('is dark at and beyond the radius in 3D and fully lit at the emitter point', () => {
    const l = light({ radius: 4 });
    const e = emitter({ x: 0, y: 0, z: CELL });
    expect(
      surfaceIllumination(l, e, receiver({ x: 0, y: 0, z: CELL }, UP), CELL)
        .scalar,
    ).toBe(1);
    // 3D distance exactly at the radius (height counts): dark.
    const atEdge = surfaceIllumination(
      l,
      e,
      receiver({ x: 0, y: 0, z: CELL + 4 * CELL }, UP),
      CELL,
    );
    expect(atEdge.distance).toBe(4 * CELL);
    expect(atEdge.falloff).toBe(0);
    expect(atEdge.scalar).toBe(0);
    const beyond = surfaceIllumination(
      l,
      e,
      receiver({ x: 3 * CELL, y: 0, z: CELL + 4 * CELL }, UP),
      CELL,
    );
    expect(beyond.scalar).toBe(0);
  });

  it('treats a zero or invalid radius as no reach beyond the emitter point itself', () => {
    for (const radius of [0, -2, Number.NaN]) {
      const l = light({ radius });
      const e = emitter({ x: 0, y: 0, z: 0 });
      expect(
        surfaceIllumination(l, e, receiver({ x: 0, y: 0, z: 0 }, UP), CELL)
          .scalar,
      ).toBe(1);
      expect(
        surfaceIllumination(l, e, receiver({ x: 1, y: 0, z: 0 }, UP), CELL)
          .scalar,
      ).toBe(0);
    }
  });

  it('defaults to the compatibility profile and the default radius', () => {
    const l = light();
    const e = emitter({ x: 0, y: 0, z: 0 });
    const r = receiver({ x: DEFAULT_LIGHT_RADIUS * CELL - 1, y: 0, z: 0 });
    const sample = surfaceIllumination(l, e, r, CELL);
    expect(sample.falloff).toBeGreaterThan(0);
    expect(sample.falloff).toBe(
      lightFalloffAt(
        l,
        CELL,
        DEFAULT_LIGHT_RADIUS * CELL - 1,
        DEFAULT_FALLOFF_PROFILE,
      ),
    );
  });

  it('reads a NaN receiver point as dark', () => {
    const l = light({ radius: 4 });
    const e = emitter({ x: 0, y: 0, z: 0 });
    const sample = surfaceIllumination(
      l,
      e,
      receiver({ x: Number.NaN, y: 0, z: 0 }, UP),
      CELL,
    );
    expect(sample.falloff).toBe(0);
    expect(sample.facing).toBe(0);
    expect(sample.scalar).toBe(0);
  });

  it('never changes the hard visibility semantics: it only reads the light descriptor', () => {
    // The geometry math is pure surface shading — it takes no
    // environment, so occlusion/visibility cannot be affected by it.
    const l = light({ radius: 2 });
    const e = emitter(emitterPosition3D(l, CELL, 0, 5 * CELL));
    const r = receiver({ x: 100 * CELL, y: 0, z: 0 }, UP);
    expect(surfaceIllumination(l, e, r, CELL).scalar).toBe(0);
  });
});
