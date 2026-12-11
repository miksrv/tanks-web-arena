import type * as THREE from 'three'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { viewport } from '../viewport'

/**
 * A line of a steady width in screen pixels, whatever the device's pixel ratio or the adaptive resolution (a plain
 * `THREE.Line` is one pixel of the drawing buffer: half a pixel on a retina screen, thicker and blurred when the
 * resolution drops). Its points are rewritten in place every frame, with no new buffers: a polyline of `points`
 * points, or (`pairs`) separate segments, two points each. Drawn over everything (no depth test).
 */
export class FatLine {
	readonly mesh: LineSegments2
	readonly mat: LineMaterial
	private readonly buf: THREE.InterleavedBuffer

	constructor(
		private readonly points: number,
		style: { color: THREE.ColorRepresentation; width: number; opacity: number; order: number },
		private readonly pairs = false,
	) {
		const segments = pairs ? points / 2 : points - 1
		const geo = new LineSegmentsGeometry()
		geo.setPositions(new Float32Array(segments * 6))
		this.buf = (geo.attributes.instanceStart as THREE.InterleavedBufferAttribute).data
		this.mat = new LineMaterial({
			color: style.color,
			linewidth: style.width,
			transparent: true,
			opacity: style.opacity,
			depthTest: false,
			depthWrite: false,
		})
		this.mesh = new LineSegments2(geo, this.mat)
		this.mesh.frustumCulled = false
		this.mesh.renderOrder = style.order
	}

	/** Point `i`: in a polyline the end of one segment and the start of the next. */
	set(i: number, x: number, y: number, z: number) {
		if (this.pairs) {
			this.put(i * 3, x, y, z)
			return
		}
		if (i < this.points - 1) this.put(i * 6, x, y, z)
		if (i > 0) this.put((i - 1) * 6 + 3, x, y, z)
	}

	private put(at: number, x: number, y: number, z: number) {
		const a = this.buf.array as Float32Array
		a[at] = x
		a[at + 1] = y
		a[at + 2] = z
	}

	/** Upload the points written this frame; the width stays in CSS pixels at the current window size. */
	commit() {
		this.buf.needsUpdate = true
		this.mat.resolution.set(viewport.w, viewport.h)
	}

	set visible(v: boolean) {
		this.mesh.visible = v
	}
}
