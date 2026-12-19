import * as THREE from 'three';

export const RAIN_VERTEX_SHADER_GLSL3 = `
precision highp float;

out vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const RAIN_FRAGMENT_SHADER_GLSL3 = `
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uAtlas;
uniform vec2 uResolution;
uniform float uTime;
uniform vec4 uMouse;
uniform vec2 uMouseVel;
uniform vec4 uParams;
uniform vec4 uAtlasInfo;
uniform vec3 uHeadColor;
uniform vec3 uPrimaryColor;
uniform vec3 uSecondaryColor;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float sampleAtlas(float glyphIndex, vec2 cellUv) {
  float cols = max(1.0, uAtlasInfo.x);
  float rows = max(1.0, uAtlasInfo.y);
  float col = mod(glyphIndex, cols);
  float row = floor(glyphIndex / cols);

  vec2 padded = clamp(cellUv * 0.86 + 0.07, 0.02, 0.98);
  float u = (col + padded.x) / cols;
  float v = 1.0 - (row + padded.y) / rows;
  return texture(uAtlas, vec2(u, v)).a;
}

vec4 computeLayer(vec2 screenUv, float scaleFactor, float speedScale, float seedOffset, float layerAlpha) {
  float densityNorm = clamp((uParams.x - 0.3) / 1.7, 0.0, 1.0);
  float cellPx = mix(30.0, 14.0, densityNorm) * scaleFactor;
  vec2 gridDims = max(vec2(8.0), uResolution / cellPx);

  float aspect = uResolution.x / max(1.0, uResolution.y);
  vec2 delta = screenUv - uMouse.xy;
  vec2 aspectDelta = vec2(delta.x * aspect, delta.y);
  float dist = length(aspectDelta);
  float radius = 0.22;
  float influence = smoothstep(radius, 0.0, dist) * uMouse.z * clamp(uParams.w, 0.0, 2.0);
  float wave = sin(dist * 20.0 - uTime * 1.6) * 0.5 + 0.5;

  vec2 dir = dist > 0.0001 ? aspectDelta / dist : vec2(0.0);
  vec2 warpedUv = screenUv
    + dir * (influence * 0.005 * (0.6 + wave * 0.4))
    + uMouseVel * (influence * 0.08);

  vec2 gridPos = warpedUv * gridDims;
  vec2 cellId = floor(gridPos);
  vec2 cellUv = fract(gridPos);

  float colSeed = hash11(cellId.x + seedOffset * 131.7);
  float colSeed2 = hash11(cellId.x * 1.37 + seedOffset * 53.1 + 19.3);

  float activeProb = clamp(0.18 + densityNorm * 0.34, 0.14, 0.62);
  float isActiveCol = step(1.0 - activeProb, colSeed2);

  float colSpeed = (0.42 + colSeed * 0.68) * uParams.y * speedScale * 1.85;
  float cycleLen = gridDims.y + 42.0 + colSeed * 24.0;
  float phase = colSeed2 * cycleLen;
  float headY = mod(uTime * colSpeed + phase, cycleLen) - 4.0;

  float distBehind = headY - cellId.y;
  float trailLen = mix(24.0, 9.0, clamp((uParams.z - 0.3) / 2.2, 0.0, 1.0)) * (0.72 + colSeed * 0.56);

  float inTrail = step(0.0, distBehind) * step(distBehind, trailLen);
  float headMask = smoothstep(1.2, 0.0, distBehind) * step(0.0, distBehind);
  float trailFade = clamp(1.0 - (distBehind / max(1.0, trailLen)), 0.0, 1.0);
  float decayCurve = pow(trailFade, mix(1.35, 2.5, clamp((uParams.z - 0.3) / 2.2, 0.0, 1.0)));

  // Coherent descending sequence: bits travel with the stream with rare slow flips.
  float seqPos = floor(distBehind);
  float bitRand = hash12(vec2(cellId.x + seedOffset * 3.1, seqPos + floor(colSeed2 * 37.0)));
  float slowTick = floor(uTime * (0.09 + colSeed * 0.11) + bitRand * 12.0);
  float flipMask = step(0.92, hash12(vec2(cellId.x + slowTick * 1.7, seqPos + slowTick)));
  float glyphCount = max(1.0, uAtlasInfo.z);
  float baseIdx = floor(mod(bitRand * glyphCount, glyphCount));
  float altIdx = floor(mod(baseIdx + 1.0, glyphCount));
  float glyphIndex = mix(baseIdx, altIdx, flipMask);

  float glyphMask = sampleAtlas(glyphIndex, cellUv);

  float secondaryMix = smoothstep(0.55, 1.0, fract(colSeed * 3.17 + screenUv.y * 0.18 + influence * 0.25)) * 0.45;
  vec3 trailColor = mix(uPrimaryColor, uSecondaryColor, secondaryMix);
  vec3 finalRgb = mix(trailColor, uHeadColor, clamp(headMask * 0.85 + influence * 0.15, 0.0, 1.0));

  float hc = uAtlasInfo.w;
  float contrastMask = hc > 0.5 ? smoothstep(0.18, 0.55, glyphMask) : glyphMask;
  float lumBoost = hc > 0.5 ? 1.3 : (0.85 + headMask * 0.28 + influence * 0.16);
  float colDepth = 0.55 + colSeed * 0.45;

  float alpha = contrastMask * inTrail * max(headMask * 0.68, decayCurve * 0.36) * isActiveCol * colDepth * layerAlpha;
  return vec4(finalRgb * lumBoost, clamp(alpha, 0.0, 1.0));
}

void main() {
  vec2 screenUv = vec2(vUv.x, 1.0 - vUv.y);

  vec4 fg = computeLayer(screenUv, 1.0, 1.0, 1.0, 0.72);
  vec4 bg = computeLayer(screenUv + vec2(0.021, 0.0), 1.55, 0.55, 7.3, 0.26);

  vec3 blendedRgb = fg.rgb * fg.a + bg.rgb * bg.a * (1.0 - fg.a * 0.65);
  float blendedAlpha = clamp(fg.a + bg.a * (1.0 - fg.a), 0.0, 1.0);

  if (blendedAlpha < 0.004) {
    discard;
  }

  fragColor = vec4(blendedRgb, blendedAlpha);
}
`;

export const RAIN_VERTEX_SHADER_GLSL1 = `
precision highp float;

varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const RAIN_FRAGMENT_SHADER_GLSL1 = `
precision highp float;

varying vec2 vUv;

uniform sampler2D uAtlas;
uniform vec2 uResolution;
uniform float uTime;
uniform vec4 uMouse;
uniform vec2 uMouseVel;
uniform vec4 uParams;
uniform vec4 uAtlasInfo;
uniform vec3 uHeadColor;
uniform vec3 uPrimaryColor;
uniform vec3 uSecondaryColor;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float sampleAtlas(float glyphIndex, vec2 cellUv) {
  float cols = max(1.0, uAtlasInfo.x);
  float rows = max(1.0, uAtlasInfo.y);
  float col = mod(glyphIndex, cols);
  float row = floor(glyphIndex / cols);

  vec2 padded = clamp(cellUv * 0.86 + 0.07, 0.02, 0.98);
  float u = (col + padded.x) / cols;
  float v = 1.0 - (row + padded.y) / rows;
  return texture2D(uAtlas, vec2(u, v)).a;
}

vec4 computeLayer(vec2 screenUv, float scaleFactor, float speedScale, float seedOffset, float layerAlpha) {
  float densityNorm = clamp((uParams.x - 0.3) / 1.7, 0.0, 1.0);
  float cellPx = mix(30.0, 14.0, densityNorm) * scaleFactor;
  vec2 gridDims = max(vec2(8.0), uResolution / cellPx);

  float aspect = uResolution.x / max(1.0, uResolution.y);
  vec2 delta = screenUv - uMouse.xy;
  vec2 aspectDelta = vec2(delta.x * aspect, delta.y);
  float dist = length(aspectDelta);
  float radius = 0.22;
  float influence = smoothstep(radius, 0.0, dist) * uMouse.z * clamp(uParams.w, 0.0, 2.0);
  float wave = sin(dist * 20.0 - uTime * 1.6) * 0.5 + 0.5;

  vec2 dir = dist > 0.0001 ? aspectDelta / dist : vec2(0.0);
  vec2 warpedUv = screenUv
    + dir * (influence * 0.005 * (0.6 + wave * 0.4))
    + uMouseVel * (influence * 0.08);

  vec2 gridPos = warpedUv * gridDims;
  vec2 cellId = floor(gridPos);
  vec2 cellUv = fract(gridPos);

  float colSeed = hash11(cellId.x + seedOffset * 131.7);
  float colSeed2 = hash11(cellId.x * 1.37 + seedOffset * 53.1 + 19.3);

  float activeProb = clamp(0.18 + densityNorm * 0.34, 0.14, 0.62);
  float isActiveCol = step(1.0 - activeProb, colSeed2);

  float colSpeed = (0.42 + colSeed * 0.68) * uParams.y * speedScale * 1.85;
  float cycleLen = gridDims.y + 42.0 + colSeed * 24.0;
  float phase = colSeed2 * cycleLen;
  float headY = mod(uTime * colSpeed + phase, cycleLen) - 4.0;

  float distBehind = headY - cellId.y;
  float trailLen = mix(24.0, 9.0, clamp((uParams.z - 0.3) / 2.2, 0.0, 1.0)) * (0.72 + colSeed * 0.56);

  float inTrail = step(0.0, distBehind) * step(distBehind, trailLen);
  float headMask = smoothstep(1.2, 0.0, distBehind) * step(0.0, distBehind);
  float trailFade = clamp(1.0 - (distBehind / max(1.0, trailLen)), 0.0, 1.0);
  float decayCurve = pow(trailFade, mix(1.35, 2.5, clamp((uParams.z - 0.3) / 2.2, 0.0, 1.0)));

  // Coherent descending sequence: bits travel with the stream with rare slow flips.
  float seqPos = floor(distBehind);
  float bitRand = hash12(vec2(cellId.x + seedOffset * 3.1, seqPos + floor(colSeed2 * 37.0)));
  float slowTick = floor(uTime * (0.09 + colSeed * 0.11) + bitRand * 12.0);
  float flipMask = step(0.92, hash12(vec2(cellId.x + slowTick * 1.7, seqPos + slowTick)));
  float glyphCount = max(1.0, uAtlasInfo.z);
  float baseIdx = floor(mod(bitRand * glyphCount, glyphCount));
  float altIdx = floor(mod(baseIdx + 1.0, glyphCount));
  float glyphIndex = mix(baseIdx, altIdx, flipMask);

  float glyphMask = sampleAtlas(glyphIndex, cellUv);

  float secondaryMix = smoothstep(0.55, 1.0, fract(colSeed * 3.17 + screenUv.y * 0.18 + influence * 0.25)) * 0.45;
  vec3 trailColor = mix(uPrimaryColor, uSecondaryColor, secondaryMix);
  vec3 finalRgb = mix(trailColor, uHeadColor, clamp(headMask * 0.85 + influence * 0.15, 0.0, 1.0));

  float hc = uAtlasInfo.w;
  float contrastMask = hc > 0.5 ? smoothstep(0.18, 0.55, glyphMask) : glyphMask;
  float lumBoost = hc > 0.5 ? 1.3 : (0.85 + headMask * 0.28 + influence * 0.16);
  float colDepth = 0.55 + colSeed * 0.45;

  float alpha = contrastMask * inTrail * max(headMask * 0.68, decayCurve * 0.36) * isActiveCol * colDepth * layerAlpha;
  return vec4(finalRgb * lumBoost, clamp(alpha, 0.0, 1.0));
}

void main() {
  vec2 screenUv = vec2(vUv.x, 1.0 - vUv.y);

  vec4 fg = computeLayer(screenUv, 1.0, 1.0, 1.0, 0.72);
  vec4 bg = computeLayer(screenUv + vec2(0.021, 0.0), 1.55, 0.55, 7.3, 0.26);

  vec3 blendedRgb = fg.rgb * fg.a + bg.rgb * bg.a * (1.0 - fg.a * 0.65);
  float blendedAlpha = clamp(fg.a + bg.a * (1.0 - fg.a), 0.0, 1.0);

  if (blendedAlpha < 0.004) {
    discard;
  }

  gl_FragColor = vec4(blendedRgb, blendedAlpha);
}
`;

export interface RainShaderUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uAtlas: THREE.IUniform<THREE.Texture>;
  uResolution: THREE.IUniform<THREE.Vector2>;
  uTime: THREE.IUniform<number>;
  uMouse: THREE.IUniform<THREE.Vector4>;
  uMouseVel: THREE.IUniform<THREE.Vector2>;
  uParams: THREE.IUniform<THREE.Vector4>;
  uAtlasInfo: THREE.IUniform<THREE.Vector4>;
  uHeadColor: THREE.IUniform<THREE.Color>;
  uPrimaryColor: THREE.IUniform<THREE.Color>;
  uSecondaryColor: THREE.IUniform<THREE.Color>;
}

export function createRainShaderMaterial(
  atlasTexture: THREE.Texture,
  isWebGL2: boolean,
): { material: THREE.ShaderMaterial; uniforms: RainShaderUniforms } {
  const uniforms: RainShaderUniforms = {
    uAtlas: { value: atlasTexture },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uTime: { value: 0 },
    uMouse: { value: new THREE.Vector4(0.5, 0.5, 0, 0) },
    uMouseVel: { value: new THREE.Vector2(0, 0) },
    uParams: { value: new THREE.Vector4(1.0, 1.0, 1.0, 1.0) },
    uAtlasInfo: { value: new THREE.Vector4(8, 8, 64, 0) },
    uHeadColor: { value: new THREE.Color('#F5FFFA') },
    uPrimaryColor: { value: new THREE.Color('#3EB991') },
    uSecondaryColor: { value: new THREE.Color('#E0218A') },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: isWebGL2 ? RAIN_VERTEX_SHADER_GLSL3 : RAIN_VERTEX_SHADER_GLSL1,
    fragmentShader: isWebGL2 ? RAIN_FRAGMENT_SHADER_GLSL3 : RAIN_FRAGMENT_SHADER_GLSL1,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    glslVersion: isWebGL2 ? THREE.GLSL3 : THREE.GLSL1,
  });

  return { material, uniforms };
}
