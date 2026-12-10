import * as THREE from 'three'
import { BALKENKREUZ, HANGAR, type Nation } from '@game/config'

/** The texture's width, px; its height follows the cloth's proportions. */
const WIDTH = 512
/** How fast the cloth's waves run, how far its free edge swings (m), and how it hangs: m down per m from the pole. */
const WAVE = { speed: 6.6, swing: 0.22, ripple: 0.08, droop: 0.2 }

/**
 * The USSR's flag as drawn (Wikimedia Commons, "Flag of the Soviet Union", public domain): the outlined star, the
 * hammer and the sickle as SVG paths on a cloth 600 units high, its top corner by the pole at the origin. The hammer
 * and the sickle are laid through `SOVIET.matrix`.
 */
const SOVIET = {
	height: 600,
	matrix: [0.98931879, 0, 0, 0.98673811, 3.8297658, 3.7659398] as const,
	star: 'm 200.0005,37.5 -8.41933,25.911886 H 164.336 L 186.37777,79.426122 177.95844,105.338 200.0005,89.323465 222.04257,105.338 213.62324,79.426122 235.665,63.411886 h -27.24516 z m 0,13.499987 5.38828,16.583473 h 17.43718 l -14.107,10.249496 5.38827,16.583472 L 200.0005,84.167224 185.89378,94.416428 191.28205,77.832956 177.17504,67.58346 h 17.43718 z',
	tools: [
		'm 137.43744,171.69421 18.86296,18.9937 17.78834,-17.66589 c 27.05847,29.021 55.43807,56.99501 82.28704,86.12782 4.03444,4.06233 10.59815,4.085 14.66056,0.0506 4.06232,-4.03445 4.08499,-10.59815 0.0506,-14.66056 -28.81871,-27.1901 -57.72545,-54.60143 -86.55328,-81.89095 l 23.96499,-23.80003 -33.34026,-4.61605 z',
		'm 198.2887,110.1955 c 15.51743,8.7394 27.29872,21.28122 34.2484,34.3924 7.04394,13.28902 10.13959,27.16218 10.20325,38.25433 0.13054,22.74374 -18.43771,41.18184 -41.18183,41.18184 -12.13597,0 -23.04607,-5.24868 -30.58302,-13.60085 l -4.16863,3.51033 c -0.70999,-0.27231 -1.46387,-0.41221 -2.22429,-0.41276 -1.82948,1.9e-4 -3.56621,0.80531 -4.74859,2.20136 -2.97368,0.38896 -5.46251,2.44529 -6.40534,5.29224 -3.13486,6.28843 -8.63524,11.21997 -15.29104,13.4776 -0.0637,0.0216 -0.11992,0.05 -0.1758,0.0783 -3.07749,1.12758 -6.16259,3.1643 -8.78919,5.80245 -5.19155,5.23656 -7.72858,11.93658 -6.30024,16.63822 -0.14098,0.40857 -0.21361,0.83759 -0.21498,1.26979 1.5e-4,2.17082 1.75991,3.93058 3.93073,3.93073 0.54341,-0.002 1.08053,-0.11639 1.57745,-0.33632 4.69369,1.05881 11.06885,-1.54582 16.05444,-6.55917 2.82624,-2.85072 4.94356,-6.22349 5.98303,-9.53062 2.31696,-6.62278 7.29699,-12.01856 13.62281,-15.05312 0.15105,-0.0725 0.27303,-0.14714 0.38218,-0.22358 2.12082,-1.01408 3.67251,-2.92895 4.225,-5.2139 9.70222,11.44481 24.25255,18.75299 40.51876,19.13577 29.83352,0.70205 52.13299,-21.25802 53.16414,-52.83642 0.51894,-15.89259 -5.62993,-36.3847 -19.6412,-53.19089 -10.70835,-12.84441 -26.40987,-23.50795 -44.18699,-28.20777 z',
	],
}

/**
 * Paint a flag: the cloth in `colour`, and a nation's sign on it (the colours of the hangar's banners,
 * `HANGAR.looks`): the USSR's hammer and sickle under a star in the top corner by the pole, Germany's Balkenkreuz in
 * the middle. No nation: a plain cloth (a neutral base).
 */
function paint(ctx: CanvasRenderingContext2D, nation: Nation | null, colour: string) {
	const { width: w, height: h } = ctx.canvas
	ctx.fillStyle = colour
	ctx.fillRect(0, 0, w, h)
	if (!nation) return
	const look = HANGAR.looks[nation]
	if (nation === 'ussr') {
		const k = h / SOVIET.height
		ctx.fillStyle = look.emblem
		ctx.save()
		ctx.scale(k, k)
		ctx.fill(new Path2D(SOVIET.star))
		ctx.transform(...SOVIET.matrix)
		for (const d of SOVIET.tools) ctx.fill(new Path2D(d))
		ctx.restore()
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
transformed.y -= position.x * (0.5 + 0.5 * k) * ${WAVE.droop.toFixed(2)};`,
			)
	}
	return mat
}
