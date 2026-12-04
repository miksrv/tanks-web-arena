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
		/** The flag (it shrinks to its top part while the circle is being taken) and the taker's colour rising under it. */
		flag: THREE.Mesh
		fill: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
		/** Capture progress the flag shows, 0…1 (-1: not drawn yet). */
		shown: number
	}[] = []

	constructor(private readonly parent: THREE.Object3D) {}

	show(zones: CaptureZone[], t: Terrain) {
		this.clear()
		this.group = new THREE.Group()
		this.painted = buildZoneMeshes(this.group, zones, t)
		this.parent.add(this.group)
	}

	/**
	 * A circle that changed hands gets its new owner's colours; one being taken has the taker's colour rising up its
	 * flag from the bottom with the capture (two scaled planes: nothing is rebuilt or uploaded).
	 */
	update(zones: readonly CaptureZone[]) {
		this.painted.forEach((p, i) => {
			const z = zones[i]
			if (!z) return
			if (z.owner !== p.owner) {
				p.owner = z.owner
				p.cloth.color.set(zoneColour(z))
				p.ring.color.set(zoneColour(z))
			}
			const k = Math.min(1, z.points / CAPTURE.points)
			if (z.capturing !== null) p.fill.material.color.set(CAPTURE.teamFlag[z.capturing])
			if (k === p.shown) return
			p.shown = k
			p.fill.visible = k > 0
			p.fill.scale.y = Math.max(k, 0.001)
			p.flag.scale.y = Math.max(1 - k, 0.001)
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

const zoneColour = (z: CaptureZone) => (z.owner === -1 ? CAPTURE.neutralFlag : CAPTURE.teamFlag[z.owner])

/** Flags and the ring of stakes for each circle; the ring band lies on the ground. Returns what is repainted. */
function buildZoneMeshes(g: THREE.Group, zones: CaptureZone[], t: Terrain): ZoneMarkers['painted'] {
	const painted: ZoneMarkers['painted'] = []
	const pole = new THREE.CylinderGeometry(0.08, 0.1, CAPTURE.poleHeight, 6).translate(0, CAPTURE.poleHeight / 2, 0)
	// The flag hangs from its top edge and the capture colour stands on its bottom edge: each is scaled along Y
	const [fw, fh] = CAPTURE.flag
	const flag = new THREE.PlaneGeometry(fw, fh).translate(fw / 2, -fh / 2, 0)
	const rising = new THREE.PlaneGeometry(fw, fh).translate(fw / 2, fh / 2, 0)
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
		const fill = new THREE.Mesh(rising, cloth.clone())
		fill.position.set(z.x, y + top - fh, z.z)
		fill.rotation.y = f.rotation.y
		fill.castShadow = true
		fill.visible = false
		const stakes = new THREE.InstancedMesh(stake, wood, CAPTURE.stakes)
		const m = new THREE.Matrix4()
		for (let i = 0; i < CAPTURE.stakes; i++) {
			const a = (i / CAPTURE.stakes) * Math.PI * 2
			const sx = z.x + Math.cos(a) * CAPTURE.radius
			const sz = z.z + Math.sin(a) * CAPTURE.radius
			stakes.setMatrixAt(i, m.makeTranslation(sx, t.height(sx, sz), sz))
		}
		stakes.castShadow = true
		const ring = groundRing(z, t, colour)
		g.add(p, f, fill, stakes, ring)
		painted.push({ owner: z.owner, cloth, ring: ring.material, flag: f, fill, shown: -1 })
	}
	return painted
}

/** A painted band on the ground along the circle, each vertex set onto the terrain. */
function groundRing(
	z: CaptureZone,
	t: Terrain,
	colour: string,
): THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> {
	const geo = new THREE.RingGeometry(CAPTURE.radius - 0.5, CAPTURE.radius + 0.5, 72, 1).rotateX(-Math.PI / 2)
	const pos = geo.attributes.position as THREE.BufferAttribute
	for (let i = 0; i < pos.count; i++) {
		const x = z.x + pos.getX(i)
		const zz = z.z + pos.getZ(i)
		pos.setXYZ(i, x, t.height(x, zz) + 0.12, zz)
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
