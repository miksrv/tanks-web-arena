/**
 * Soft puffs sized in world units: `aSize` metres → pixels via `uScale` (screen height / tan(fov / 2)), no larger
 * than `uMaxSize` pixels. `aFx` is the glow (0 = smoke or dust laid over the picture, 1 = fire added to it) and the
 * angle the puff's outline is turned by. One draw call for both kinds: the colour goes out multiplied by its opacity, and a
 * glowing puff covers less of what is behind it.
 */
export const PARTICLE_VERTEX = /* glsl */ `
attribute float aSize;
attribute vec3 aColor;
attribute float aAlpha;
attribute vec2 aFx;
uniform float uScale;
uniform float uMaxSize;
varying vec3 vC;
varying float vA;
varying float vGlow;
varying vec2 vTurn;

void main() {
	vC = aColor;
	vGlow = aFx.x;
	vTurn = vec2(cos(aFx.y), sin(aFx.y));
	vec4 mv = modelViewMatrix * vec4(position, 1.0);
	// Smoke right in front of the lens (the gun sight after a shot, dust under the chase camera) would cover the
	// screen in dozens of blended layers: cap the sprite and fade it out as it nears the camera
	vA = aAlpha * smoothstep(0.8, 3.5, -mv.z);
	gl_PointSize = min(aSize * uScale / max(1.0, -mv.z), uMaxSize);
	gl_Position = projectionMatrix * mv;
}
`

export const PARTICLE_FRAGMENT = /* glsl */ `
varying vec3 vC;
varying float vA;
varying float vGlow;
varying vec2 vTurn;

void main() {
	vec2 uv = gl_PointCoord - 0.5;
	// A three-lobed outline instead of a perfect disc, turned its own way on every puff: r · (1 + k · cos 3θ) written
	// without trigonometry (cos 3θ = (x³ − 3xy²) / r³), since smoke covers the screen many layers deep
	vec2 n = vec2(uv.x * vTurn.x - uv.y * vTurn.y, uv.x * vTurn.y + uv.y * vTurn.x);
	float r = length(uv);
	float d = r + 0.07 * n.x * (n.x * n.x - 3.0 * n.y * n.y) / max(r * r, 1e-4);
	float glow = vGlow;
	float a = smoothstep(0.5, mix(0.14, 0.04, glow), d) * vA;
	if (a < 0.01) discard;
	// Smoke and dust are lit from above, which gives a cloud of flat sprites some body; fire has a hot core
	float lit = mix(1.14, 0.72, gl_PointCoord.y);
	vec3 c = vC * mix(lit, 1.0 + 0.35 * smoothstep(0.3, 0.0, d), glow);
	gl_FragColor = vec4(c, 1.0);
	#include <colorspace_fragment>
	gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - 0.85 * glow));
}
`
