import * as THREE from 'three'
import { GROUND_SHADE, WORLD_HALF } from '@game/config'
import type { BattleMap } from '@game/world/map'

const { size, tree, bush, rock, building } = GROUND_SHADE

/**
 * The map's baked ground shade: white where the ground is open, soft dark patches under the trees, bushes and rocks
 * and along the foot of every building. Drawn once per map on a canvas (a few ms), one texture across the whole map;
 * pixel (x, y) is the world (x, z), no flip.
 */
export function bakeGroundShade(map: BattleMap): THREE.CanvasTexture {
	const c = document.createElement('canvas')
	c.width = c.height = size
	const ctx = c.getContext('2d')
	if (!ctx) throw new Error('no 2D canvas for the ground shade')
	ctx.fillStyle = '#fff'
	ctx.fillRect(0, 0, size, size)
	const k = size / (WORLD_HALF * 2)
	const px = (x: number) => (x + WORLD_HALF) * k
	const blob = (x: number, z: number, r: number, dark: number) => {
		const cx = px(x)
		const cy = px(z)
		const rr = Math.max(1.5, r * k)
		const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rr)
		g.addColorStop(0, `rgba(0,0,0,${dark})`)
		g.addColorStop(0.5, `rgba(0,0,0,${dark * 0.55})`)
		g.addColorStop(1, 'rgba(0,0,0,0)')
		ctx.fillStyle = g
		ctx.fillRect(cx - rr, cy - rr, rr * 2, rr * 2)
	}
	for (const t of map.props.trees) if (t.pole === undefined) blob(t.x, t.z, tree.r * t.s, tree.k)
	for (const b of map.props.bushes) blob(b.x, b.z, bush.r * b.r, bush.k)
	for (const r of map.props.rocks) blob(r.x, r.z, rock.r * r.r, rock.k)
	// A building: nested rounded boxes, each a little wider and fainter, as a blur would leave it
	for (const b of map.buildings.list) {
		const { box } = b
		ctx.save()
		ctx.translate(px(box.x), px(box.z))
		ctx.rotate(-box.rot)
		ctx.fillStyle = `rgba(0,0,0,${building.k / building.rings})`
		for (let i = 1; i <= building.rings; i++) {
			const pad = (building.pad * i) / building.rings
			const w = (box.hw + pad) * k
			const d = (box.hd + pad) * k
			ctx.beginPath()
			ctx.roundRect(-w, -d, w * 2, d * 2, pad * k)
			ctx.fill()
		}
		ctx.restore()
	}
	const tex = new THREE.CanvasTexture(c)
	tex.flipY = false
	tex.colorSpace = THREE.NoColorSpace
	tex.generateMipmaps = true
	tex.minFilter = THREE.LinearMipmapLinearFilter
	return tex
}

/** The uniforms and GLSL that read the shade at a world point (shared by the ground and the grass). */
export const shadeUniforms = () => ({
	uShadeMap: { value: null as THREE.Texture | null },
	uShadeHalf: { value: WORLD_HALF },
	uShadeFloor: { value: GROUND_SHADE.floor },
	uMacro: { value: GROUND_SHADE.macro },
	uMicro: { value: GROUND_SHADE.micro },
	uHue: { value: 0 },
})

export const SHADE_GLSL = /* glsl */ `
uniform sampler2D uShadeMap;
uniform float uShadeHalf;
uniform float uShadeFloor;
uniform float uMacro;
uniform float uMicro;
uniform float uHue;
float gHash( vec2 p ) {
	return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}
float gNoise( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = fract( p );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( gHash( i ), gHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( gHash( i + vec2( 0.0, 1.0 ) ), gHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
// The baked shade at p, times the broad patches of lighter and darker ground
float groundShade( vec2 p ) {
	float tone = 1.0 + ( gNoise( p / 31.0 ) - 0.5 ) * uMacro + ( gNoise( p / 9.0 + 17.0 ) - 0.5 ) * uMacro * 0.6;
	return max( uShadeFloor, texture2D( uShadeMap, ( p + uShadeHalf ) / ( 2.0 * uShadeHalf ) ).r ) * tone;
}
// The hue of the ground in broad patches: drier and yellower here, deeper and bluer there
vec3 groundHue( vec2 p ) {
	float h = ( gNoise( p / 23.0 + 40.0 ) - 0.5 ) * uHue;
	return vec3( 1.0 + h, 1.0 + h * 0.3, 1.0 - h );
}
// The fine grain of bare ground
float groundGrain( vec2 p ) {
	return 1.0 + ( gNoise( p * 0.9 ) - 0.5 ) * uMicro + ( gNoise( p * 2.3 + 5.0 ) - 0.5 ) * uMicro * 0.5;
}
`

/**
 * The ground's material (and its road ribbons') darkened by the map's shade: the fragment's world point reads the
 * texture and multiplies the paint.
 */
export function shadeGroundMaterial(material: THREE.Material, uniforms: ReturnType<typeof shadeUniforms>) {
	material.onBeforeCompile = (shader) => {
		Object.assign(shader.uniforms, uniforms)
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', '#include <common>\nvarying vec2 vShadeW;')
			.replace(
				'#include <begin_vertex>',
				'#include <begin_vertex>\nvShadeW = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;',
			)
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', `#include <common>\nvarying vec2 vShadeW;\n${SHADE_GLSL}`)
			.replace(
				'#include <color_fragment>',
				'#include <color_fragment>\ndiffuseColor.rgb *= groundShade( vShadeW ) * groundGrain( vShadeW ) * groundHue( vShadeW );',
			)
	}
	material.customProgramCacheKey = () => 'groundShade'
	material.needsUpdate = true
}
