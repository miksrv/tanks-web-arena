import * as THREE from 'three'
import { BALKENKREUZ, HANGAR, type Nation } from '@game/config'

/** The texture's width, px; its height follows the cloth's proportions. */
const WIDTH = 256
/** How fast the cloth's waves run, and how far its free edge swings and droops, m. */
const WAVE = { speed: 6.6, swing: 0.22, ripple: 0.08, droop: 0.15 }

/**
 * Paint a flag: the cloth in `colour`, and a nation's sign on it (the colours of the hangar's banners,
 * `HANGAR.looks`): the USSR's small star in the top corner by the pole, Germany's Balkenkreuz in the middle.
 * No nation: a plain cloth (a neutral base).
 */
function paint(ctx: CanvasRenderingContext2D, nation: Nation | null, colour: string) {
	const { width: w, height: h } = ctx.canvas
	ctx.fillStyle = colour
	ctx.fillRect(0, 0, w, h)
	if (!nation) return
	const look = HANGAR.looks[nation]
	if (nation === 'ussr') {
		const cx = w * 0.14
		const cy = h * 0.2
		ctx.fillStyle = look.emblem
		ctx.beginPath()
		for (let i = 0; i < 10; i++) {
			const r = i % 2 ? h * 0.045 : h * 0.11
			const a = -Math.PI / 2 + (i * Math.PI) / 5
			ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
		}
		ctx.fill()
		return
	}
	// The Balkenkreuz (`BALKENKREUZ`): the edge and the core in the emblem's colour, the band between them white
	const cx = w / 2
	const cy = h / 2
	const a = h * 0.36
	const layer = (t: number, color: string) => {
		ctx.fillStyle = color
		ctx.fillRect(cx - a, cy - t, 2 * a, 2 * t)
		ctx.fillRect(cx - t, cy - a, 2 * t, 2 * a)
	}
	layer(a * BALKENKREUZ.edge, look.emblem)
	if (look.emblemRim) layer(a * BALKENKREUZ.rim, look.emblemRim)
	layer(a * BALKENKREUZ.core, look.emblem)
}

/** A cloth texture `aspect` (width / height) wide, painted for `nation` (null: plain) on `colour`. */
export function flagTexture(nation: Nation | null, colour: string, aspect: number): THREE.CanvasTexture {
	const canvas = document.createElement('canvas')
	canvas.width = WIDTH
	canvas.height = Math.round(WIDTH / aspect)
	const ctx = canvas.getContext('2d')
	if (!ctx) throw new Error('2D canvas is not available')
	paint(ctx, nation, colour)
	const map = new THREE.CanvasTexture(canvas)
	map.colorSpace = THREE.SRGBColorSpace
	return map
}

/** A cloth `w` by `h` m in folds enough to wave, hanging from its top corner by the pole at the origin, along +x. */
export function clothGeometry(w: number, h: number): THREE.PlaneGeometry {
	return new THREE.PlaneGeometry(w, h, 16, 6).translate(w / 2, -h / 2, 0)
}

/**
 * The cloth's material: it waves in the wind, the more the farther from the pole, by `time` (seconds, set every
 * frame; one clock may drive many flags).
 */
export function wavingClothMaterial(map: THREE.Texture, time: { value: number }): THREE.MeshLambertMaterial {
	const mat = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide })
	mat.onBeforeCompile = (shader) => {
		shader.uniforms.uTime = time
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', '#include <common>\nuniform float uTime;')
			.replace(
				'#include <begin_vertex>',
				`#include <begin_vertex>
float k = uv.x; // 0 at the pole, 1 at the free edge
float phase = uTime * ${WAVE.speed.toFixed(2)} - uv.x * 7.0;
transformed.z += k * (${WAVE.swing.toFixed(2)} * sin(phase) + ${WAVE.ripple.toFixed(2)} * sin(phase * 2.3 + uv.y * 3.0));
transformed.y -= k * k * ${WAVE.droop.toFixed(2)};`,
			)
	}
	return mat
}
