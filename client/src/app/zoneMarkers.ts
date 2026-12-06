import * as THREE from 'three'
import { CAPTURE } from '@game/config'
import type { CaptureZone } from '@game/match/capture'
import type { Terrain } from '@game/world/terrain'

/** The base markers of the current battle in the scene: shown at round start, freed at the next. */
export class ZoneMarkers {
	private group: THREE.Group | null = null
	/** Per circle: the owner its flag and ring are painted for, and their materials. */
	private painted: {
		owner: CaptureZone['owner']
		cloth: THREE.MeshStandardMaterial
		ring: THREE.MeshBasicMaterial
		/** The flag: it comes down the pole and goes up again in the taker's colour while the circle is being taken. */
		flag: THREE.Mesh
		/** Height of the flag's top edge at the head of the pole, m. */
		top: number
		/** How far the flag is down the pole, 0…1, and in whose colour (-1: not drawn yet). */
		shown: number
		shownBy: 0 | 1 | -1
	}[] = []

	constructor(private readonly parent: THREE.Object3D) {}

	/** `blocked`: something stands at (x, z) (a building, a rock): no stake is driven in there. */
	show(zones: CaptureZone[], t: Terrain, blocked: (x: number, z: number) => boolean = () => false) {
		this.clear()
		this.group = new THREE.Group()
		this.painted = buildZoneMeshes(this.group, zones, t, blocked)
		this.parent.add(this.group)
	}

	/**
	 * A circle that changed hands gets its new owner's colours. One being taken shows the capture on its flag, as
	 * the returns read it: in the first half the holder's flag comes down the pole, at half it is at the foot (the
	 * holder can no longer come back there), in the second half the taker's goes up.
	 */
	update(zones: readonly CaptureZone[]) {
		this.painted.forEach((p, i) => {
			const z = zones[i]
			if (!z) return
			if (z.owner !== p.owner) {
				p.owner = z.owner
				p.ring.color.set(zoneColour(z))
				p.shown = -1
			}
			const k = z.capturing !== null ? Math.min(1, z.points / CAPTURE.points) : 0
			const by = k >= 0.5 && z.capturing !== null ? z.capturing : -1
			const down = by === -1 ? k * 2 : 2 - k * 2
			if (down === p.shown && by === p.shownBy) return
			if (by !== p.shownBy || p.shown < 0) p.cloth.color.set(by === -1 ? zoneColour(z) : CAPTURE.teamFlag[by])
			p.shown = down
			p.shownBy = by
			p.flag.position.y = p.top - down * (CAPTURE.poleHeight - CAPTURE.flag[1] - FLAG_FOOT)
		})
	}

	clear() {
		if (!this.group) return
		this.parent.remove(this.group)
		disposeZoneMeshes(this.group)
		this.group = null
		this.painted = []
	}
}

/** m of pole left bare under a flag at its foot. */
const FLAG_FOOT = 0.6

const zoneColour = (z: CaptureZone) => (z.owner === -1 ? CAPTURE.neutralFlag : CAPTURE.teamFlag[z.owner])

/**
 * Flags and the ring of stakes for each circle (as many stakes a metre as a base's 30 m circle has, none where
 * something stands); the ring band lies on the ground. Returns what is repainted.
 */
function buildZoneMeshes(
	g: THREE.Group,
	zones: CaptureZone[],
	t: Terrain,
	blocked: (x: number, z: number) => boolean,
): ZoneMarkers['painted'] {
	const painted: ZoneMarkers['painted'] = []
	const pole = new THREE.CylinderGeometry(0.08, 0.1, CAPTURE.poleHeight, 6).translate(0, CAPTURE.poleHeight / 2, 0)
	// The flag hangs from its top edge: it is moved along the pole
	const [fw, fh] = CAPTURE.flag
	const flag = new THREE.PlaneGeometry(fw, fh).translate(fw / 2, -fh / 2, 0)
	const top = CAPTURE.poleHeight - 0.2
	const stake = new THREE.CylinderGeometry(0.07, 0.07, 1.2, 5).translate(0, 0.6, 0)
	const wood = new THREE.MeshStandardMaterial({ color: '#5a4a36', roughness: 0.9 })
	for (const z of zones) {
		const y = t.height(z.x, z.z)
		const colour = zoneColour(z)
		const p = new THREE.Mesh(pole, wood)
		p.position.set(z.x, y, z.z)
		p.castShadow = true
		const cloth = new THREE.MeshStandardMaterial({ color: colour, side: THREE.DoubleSide, roughness: 0.9 })
		const f = new THREE.Mesh(flag, cloth)
		f.position.set(z.x, y + top, z.z)
		f.rotation.y = Math.random() * Math.PI * 2
		f.castShadow = true
		const n = Math.round((CAPTURE.stakes * z.radius) / CAPTURE.radius)
		const stakes = new THREE.InstancedMesh(stake, wood, n)
		const m = new THREE.Matrix4()
		let put = 0
		for (let i = 0; i < n; i++) {
			const a = (i / n) * Math.PI * 2
			const sx = z.x + Math.cos(a) * z.radius
			const sz = z.z + Math.sin(a) * z.radius
			if (blocked(sx, sz)) continue
			stakes.setMatrixAt(put++, m.makeTranslation(sx, t.height(sx, sz), sz))
		}
		stakes.count = put
		stakes.castShadow = true
		const ring = groundRing(z, t, colour)
		g.add(p, f, stakes, ring)
		painted.push({ owner: z.owner, cloth, ring: ring.material, flag: f, top: y + top, shown: -1, shownBy: -1 })
	}
	return painted
}

/** A painted band on the ground along the circle, each vertex set onto the terrain (a vertex every 1.5 m or so). */
function groundRing(
	z: CaptureZone,
	t: Terrain,
	colour: string,
): THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> {
	const segments = Math.max(72, Math.round((z.radius * Math.PI * 2) / 1.5))
	const geo = new THREE.RingGeometry(z.radius - 0.5, z.radius + 0.5, segments, 1).rotateX(-Math.PI / 2)
	const pos = geo.attributes.position as THREE.BufferAttribute
	for (let i = 0; i < pos.count; i++) {
		const x = z.x + pos.getX(i)
		const zz = z.z + pos.getZ(i)
		pos.setXYZ(i, x, t.height(x, zz) + 0.15, zz)
	}
	const mat = new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.55, depthWrite: false })
	return new THREE.Mesh(geo, mat)
}

/** Free the zone meshes' GPU buffers. */
function disposeZoneMeshes(g: THREE.Group) {
	g.traverse((o) => {
		if (!(o instanceof THREE.Mesh)) return
		;(o.geometry as THREE.BufferGeometry).dispose()
		;(o.material as THREE.Material).dispose()
		if (o instanceof THREE.InstancedMesh) o.dispose() // the instance buffers
	})
}
