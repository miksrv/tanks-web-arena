import * as THREE from 'three'
import { ENVIRONMENT, GRADE } from '@game/config'
import { graphics } from '../settings'
import { viewport } from '../viewport'

// The filmic curve, then the grade (`GRADE`: saturation around the pixel's luminance, a little contrast, cool shade
// and warm light): three.js leaves this hook for a custom curve, so the grade costs no extra pass.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
	'vec3 CustomToneMapping( vec3 color ) { return color; }',
	`vec3 CustomToneMapping( vec3 color ) {
	vec3 c = NeutralToneMapping( color );
	float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	c = clamp( mix( vec3( l ), c, ${GRADE.saturation.toFixed(3)} ), 0.0, 1.0 );
	c = mix( c, c * c * ( 3.0 - 2.0 * c ), ${GRADE.contrast.toFixed(3)} );
	c *= mix( vec3( ${GRADE.shade.join(', ')} ), vec3( ${GRADE.light.join(', ')} ), smoothstep( 0.0, 1.0, l ) );
	return clamp( c, 0.0, 1.0 );
}`,
)

// The haze of every lit material: eased, so it gathers through the middle distance (`ENVIRONMENT.hazeCurve`)
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace(
	'float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );',
	`float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
		fogFactor = mix( fogFactor, 1.0 - ( 1.0 - fogFactor ) * ( 1.0 - fogFactor ), ${ENVIRONMENT.hazeCurve.toFixed(3)} );`,
)

/** Full-page WebGL renderer with (as the graphics setting has it) smooth edges and shadows, and the graded filmic tone mapping, attached to the page. */
export function createRenderer(pixelRatio: number): THREE.WebGLRenderer {
	const renderer = new THREE.WebGLRenderer({ antialias: graphics.antialias, powerPreference: 'high-performance' })
	renderer.setPixelRatio(pixelRatio)
	// The canvas fills the page by its own rule (`.battle-view`); only its drawing buffer is sized here and on a resize
	renderer.domElement.className = 'battle-view'
	renderer.setSize(viewport.w, viewport.h, false)
	renderer.shadowMap.enabled = graphics.shadows
	renderer.shadowMap.type = THREE.PCFShadowMap // PCFSoft costs ~2× the shadow taps for a barely visible difference
	renderer.toneMapping = THREE.CustomToneMapping
	renderer.toneMappingExposure = GRADE.exposure
	document.body.prepend(renderer.domElement)
	return renderer
}

/**
 * Calls `cb` whenever the device pixel ratio changes (the window moved to another monitor, the page was zoomed): a
 * resize event does not always come with it, a media query on the current ratio does.
 */
export function onPixelRatioChange(cb: () => void) {
	matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener(
		'change',
		() => {
			cb()
			onPixelRatioChange(cb)
		},
		{ once: true },
	)
}

/**
 * Nothing moves (the garage, a paused battle): render the shadow map once more and keep it, instead of
 * redrawing every caster each frame.
 */
export function freezeShadows(renderer: THREE.WebGLRenderer, still: boolean) {
	const { shadowMap } = renderer
	if (still && shadowMap.autoUpdate) shadowMap.needsUpdate = true
	shadowMap.autoUpdate = !still
}
