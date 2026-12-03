export { isCeilingLight, lightCenter } from './alignment';
export {
  DEFAULT_LIGHT_RATE,
  SWAY_STEP_CELLS,
  animatedLightSignature,
  hash01,
  isAnimatedLight,
  lightBlurPx,
  lightIntensityScale,
  lightRate,
  lightSwayOffset,
  lightSweepAngle,
} from './effects';
export type { LightAnimationOptions } from './effects';
export {
  DEFAULT_FALLOFF_PROFILE,
  LightFalloffProfile,
  falloffScalar,
  lightFalloffAt,
  sampleFalloffProfile,
} from './falloff';
export {
  DEFAULT_EMITTER_HEIGHT_PX,
  diffuseFacing,
  distance3D,
  emitterPosition3D,
  surfaceIllumination,
} from './geometry';
export type {
  EmitterGeometry,
  ReceiverGeometry,
  SurfaceSample,
  Vec3,
} from './geometry';
export {
  DEFAULT_LIGHT_COLOR,
  DEFAULT_LIGHT_INTENSITY,
  DEFAULT_LIGHT_RADIUS,
  DEFAULT_LIGHT_SOFTNESS,
  createLight,
} from './lights';
export { lightBlockFromOcclusion, lightBlockInCell } from './occlusion';
export {
  MAX_LIGHT_POLYGON_CACHE_ENTRIES,
  computeLightPolygon,
  lightInViewport,
  lightPolygonFor,
} from './polygons';
export { computeSparkles } from './sparkles';
export type { Sparkle } from './sparkles';
export { lightSampleAt, pointInPolygon, sampleIlluminationAt } from './samples';
export type { IlluminationSample, LightSampleSource } from './samples';
export { LightAlignment, LightEffect, LightOcclusion } from './types';
export type {
  LightCellBlock,
  LightingEnv,
  LightSource,
  LightViewport,
  Position,
} from './types';
