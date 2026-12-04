import * as THREE from 'three'
import { BREAKTHROUGH } from '@game/config'
import type { Terrain } from '@game/world/terrain'

const cfg = BREAKTHROUGH.border

/** The edge of the battle's square (a breakthrough's sector) as a painted band on the ground. */
export class ArenaBorder {
	private mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null

	constructor(private readonly parent: THREE.Object3D) {}

	/** Draw the square of `t` as it is now (nothing when the whole map is played). */
	show(t: Terrain) {
		this.clear()
		const a = t.arena
		if (!a) return
		const n = Math.ceil((a.half * 2) / cfg.step)
		const pos: number[] = []
		const idx: number[] = []
		// Four sides, each a strip of quads laid on the ground: the inner and the outer edge of the band
		const corners = [
			[-1, -1],
			[1, -1],
			[1, 1],
			[-1, 1],
		]
		corners.forEach(([cx, cz], side) => {
			const [nx, nz] = corners[(side + 1) % 4]
			for (let i = 0; i <= n; i++) {
				const k = i / n
				const ux = cx + (nx - cx) * k
				const uz = cz + (nz - cz) * k
				for (const half of [a.half, a.half + cfg.width]) {
					// The side runs along one axis: the band widens along the other
					const x = a.x + (cx === nx ? cx * half : ux * a.half)
					const z = a.z + (cz === nz ? cz * half : uz * a.half)
					pos.push(x, t.height(x, z) + cfg.lift, z)
				}
				if (i === n) continue
				const v = (side * (n + 1) + i) * 2
				idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2)
			}
		})
		const geo = new THREE.BufferGeometry()
		geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
		geo.setIndex(idx)
		const mat = new THREE.MeshBasicMaterial({
			color: cfg.color,
			transparent: true,
			opacity: cfg.opacity,
			depthWrite: false,
			side: THREE.DoubleSide,
		})
		this.mesh = new THREE.Mesh(geo, mat)
		this.parent.add(this.mesh)
	}

	clear() {
		if (!this.mesh) return
		this.parent.remove(this.mesh)
		this.mesh.geometry.dispose()
		this.mesh.material.dispose()
		this.mesh = null
	}
}
