import * as THREE from 'three'
import { BREAKTHROUGH, CAPTURE, FRONTLINE, type BattleMode } from '../config'
import type { Tank } from '../tank/tank'
import type { Terrain } from '../world/terrain'

/**
 * A base circle. `owner` is the side whose base it is (−1: neutral, either side may take it). The capture points
 * belong to the capturing side: they stay when its tanks leave the circle or are hit, and are lost only when the
 * other side stands in the circle with none of the capturers left in it.
 */
export interface CaptureZone {
	x: number
	z: number
	owner: 0 | 1 | -1
	/** 0…CAPTURE.points. */
	points: number
	/** The side taking it right now, or null. */
	capturing: 0 | 1 | null
	/** Capturers in the circle, but no more of them than of the other side: the capture stands still. */
	contested: boolean
	/** Frontline: the side whose base this is (it changes hands like any point), null for a middle point. */
	home: 0 | 1 | null
	/** Frontline: a middle point (neither side's base). */
	point: boolean
	/** The circle's letter, in every mode: «A» is the USSR's base (or the only circle), the last one Germany's. */
	label: string
	/** Capture points per second per tank. */
	rate: number
	/** Breakthrough: not fought over now (a sector already taken, or one the front has not reached): nobody takes it. */
	locked: boolean
}

/** The base circles of a map for its battle mode. */
export function zonesFor(t: Terrain, mode: BattleMode): CaptureZone[] {
	const zone = (x: number, z: number, owner: CaptureZone['owner'], more: Partial<CaptureZone> = {}): CaptureZone => ({
		x,
		z,
		owner,
		points: 0,
		capturing: null,
		contested: false,
		home: null,
		point: false,
		label: '',
		rate: CAPTURE.rate,
		locked: false,
		...more,
	})
	return lettered(circles(t, mode, zone))
}

function circles(
	t: Terrain,
	mode: BattleMode,
	zone: (x: number, z: number, owner: CaptureZone['owner'], more?: Partial<CaptureZone>) => CaptureZone,
): CaptureZone[] {
	if (mode === 'frontline') {
		const { captureRate, baseCaptureRate } = FRONTLINE
		return [
			...t.bases.map((b, i) => zone(b.x, b.z, i as 0 | 1, { home: i as 0 | 1, rate: baseCaptureRate })),
			...t.neutrals.map((n) => zone(n.x, n.z, -1, { point: true, rate: captureRate })),
		]
	}
	if (mode === 'breakthrough') {
		// The sector points, the defenders' at the start; only the one nearest the attackers is fought over
		const first = t.defender === 1 ? 0 : t.neutrals.length - 1
		const rate = BREAKTHROUGH.captureRate
		return t.neutrals.map((p, i) => zone(p.x, p.z, t.defender, { point: true, rate, locked: i !== first }))
	}
	const n = t.neutrals[0]
	if (mode === 'encounter' && n) return [zone(n.x, n.z, -1)]
	if (mode === 'assault') {
		const b = t.bases[t.defender]
		return [zone(b.x, b.z, t.defender)]
	}
	return t.bases.map((b, i) => zone(b.x, b.z, i as 0 | 1))
}

/**
 * Letters the circles from the USSR's side to Germany's: its base (if it is a circle of this battle), the neutral
 * ones in their order, the other base. The list keeps its order.
 */
function lettered(zones: CaptureZone[]): CaptureZone[] {
	const side = (z: CaptureZone) => (z.home ?? z.owner) as number
	const rank = (z: CaptureZone) => (z.point || side(z) === -1 ? 0 : side(z) === 0 ? -1 : 1)
	const order = [...zones].sort((a, b) => rank(a) - rank(b))
	order.forEach((z, i) => (z.label = CAPTURE.letters[i] ?? ''))
	return zones
}

/** Can `team` take this circle? */
export const capturableBy = (z: CaptureZone, team: 0 | 1) => z.owner === -1 || z.owner !== team

export const inZone = (z: CaptureZone, x: number, zz: number) => Math.hypot(x - z.x, zz - z.z) < CAPTURE.radius

/**
 * Base capture for one battle. Capturers outnumbering the other side in the circle add points at the zone's rate per
 * tank of the difference (up to `maxTanks`); with as many or more of the other side the capture stands still; the
 * other side alone in the circle knocks it down to zero. The side that completes a capture wins — or, with
 * `changeHands` (a frontline), becomes the circle's owner, and the other side may take it back.
 */
export class Capture {
	/** A capture was knocked down by `by` standing in the circle (who earns the defence points). */
	onReset?: (zone: CaptureZone, by: Tank, points: number) => void
	/** A circle changed hands (`changeHands` only). */
	onTaken?: (zone: CaptureZone, by: 0 | 1) => void

	constructor(
		readonly zones: CaptureZone[],
		private readonly changeHands = false,
	) {}

	/** Advance every circle; returns the side that has just captured one, −1 if both did in the same frame, else null. */
	update(dt: number, tanks: Tank[]): 0 | 1 | -1 | null {
		let won: 0 | 1 | -1 | null = null
		for (const z of this.zones) {
			if (z.locked) continue
			const side = this.updateZone(z, dt, tanks)
			if (side === null) continue
			if (this.changeHands) {
				z.owner = side
				z.points = 0
				z.capturing = null
				z.contested = false
				this.onTaken?.(z, side)
			} else won = won === null || won === side ? side : -1
		}
		return won
	}

	/** Circles `team` holds. */
	held(team: 0 | 1): number {
		return this.zones.filter((z) => z.owner === team).length
	}

	private updateZone(z: CaptureZone, dt: number, tanks: Tank[]): 0 | 1 | null {
		const inside = tanks.filter((t) => t.alive && inZone(z, t.pos.x, t.pos.z))
		const count = [0, 0]
		for (const t of inside) count[t.team]++
		z.capturing ??= challenger(z, count)
		z.contested = false
		const side = z.capturing
		if (side === null) return null
		const attackers = count[side]
		const defenders = count[1 - side]
		if (attackers > defenders) {
			const gain = z.rate * dt * Math.min(attackers - defenders, CAPTURE.maxTanks)
			z.points = Math.min(CAPTURE.points, z.points + gain)
			for (const t of inside) if (t.team === side) t.stats.capture += gain / attackers
		} else if (attackers > 0) z.contested = true
		else if (defenders > 0) {
			// Only the other side in the circle: the capture is knocked down, the defenders share the credit
			const lost = z.points
			z.points = 0
			z.capturing = null
			if (lost > 0) {
				for (const t of inside) {
					t.stats.defense += lost / defenders
					this.onReset?.(z, t, lost / defenders)
				}
			}
		}
		return z.points >= CAPTURE.points ? side : null
	}
}

/** Who starts taking a circle nobody is taking: the enemy of its owner if in it; in a neutral one, the side with more tanks there. */
function challenger(z: CaptureZone, count: number[]): 0 | 1 | null {
	if (z.owner !== -1) return count[1 - z.owner] > 0 ? ((1 - z.owner) as 0 | 1) : null
	return count[0] > count[1] ? 0 : count[1] > count[0] ? 1 : null
}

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
