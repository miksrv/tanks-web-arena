import * as THREE from 'three'
import { HOWITZER, howitzerSolve, howitzerSpeed, speedForRange, type HowitzerSolution } from '@game/combat/ballistics'
import { traceShot } from '@game/combat/trace'
import type { WorldRefs } from '@game/tank/tank'
import { reticleClass } from '@game/combat/armor'
import type { Tank } from '@game/tank/tank'
import type { CameraRig } from '../camera'
import type { Shells } from '@game/combat/shells'
import { ARTY_VIEW } from '@game/config'
import { colorTable } from '@game/core/geometryBuilder'
import { FatLine } from './fatLine'

const { ringSegments, arcSegments, gunSegments, markers: markerCount, blockSlack, lines: L } = ARTY_VIEW
const colors = colorTable(ARTY_VIEW.colors)
const arcColor = new THREE.Color(ARTY_VIEW.arcColor)

/**
 * Artillery (satellite) view, WoT-style: the reticle is the dispersion circle drawn on the ground (shells land inside
 * it), coloured by convergence, with a dark outline; the
 * crosshair takes the colour of the enemy under it. The planned trajectory is drawn as an arc from the muzzle and
 * turns red when a hill or a house is in its way; the player's shells in flight carry a bright marker so the fall of
 * shot is easy to follow. The lines are a steady width on screen (`FatLine`).
 */
export class ArtyView {
	readonly group = new THREE.Group()
	/** The planned arc comes down short of the aim point (a hill or a house in the way). */
	blocked = false
	private ring = new FatLine(ringSegments + 1, { color: colors.white, ...L.ring, order: 20 })
	private outline = new FatLine(ringSegments + 1, { color: ARTY_VIEW.outlineColor, ...L.outline, order: 19 })
	private cross = new FatLine(4, { color: colors.white, ...L.cross, order: 20 }, true)
	private arc = new FatLine(arcSegments + 1, { color: arcColor, ...L.arc, order: 20 })
	/** Where the barrel, as it points right now, would actually drop the shell. */
	private gunRing = new FatLine(gunSegments + 1, { color: ARTY_VIEW.gunColor, ...L.gun, order: 20 })
	private markers: THREE.Mesh[] = []
	private muzzle = new THREE.Vector3()
	private muzzleDir = new THREE.Vector3()
	private land = new THREE.Vector3()
	private planDir = new THREE.Vector3()

	constructor() {
		for (const l of [this.outline, this.ring, this.cross, this.arc, this.gunRing]) this.group.add(l.mesh)
		const mg = new THREE.SphereGeometry(1, 10, 8)
		const mm = new THREE.MeshBasicMaterial({ color: '#ffb347', depthTest: false, transparent: true, opacity: 0.95 })
		for (let i = 0; i < markerCount; i++) {
			const m = new THREE.Mesh(mg, mm)
			m.renderOrder = 21
			m.visible = false
			this.markers.push(m)
			this.group.add(m)
		}
		this.group.visible = false
	}

	update(active: boolean, player: Tank, rig: CameraRig, w: WorldRefs, shells: Shells) {
		this.group.visible = active
		if (!active) {
			this.blocked = false
			return
		}
		const terrain = w.terrain
		const aim = rig.aimPoint
		player.view.muzzle(this.muzzle, this.muzzleDir)
		const dx = aim.x - player.pos.x
		const dz = aim.z - player.pos.z
		const d = Math.max(5, Math.hypot(dx, dz))
		const ux = dx / d
		const uz = dz / d
		const sol = howitzerSolve(d, aim.y - this.muzzle.y, player.def.gun)
		const inRange = sol !== null
		// Reticle: radius = reticle (m at 100 m) scaled to the range
		const r = (player.reticle / 100) * d
		this.circle([this.ring, this.outline], terrain, aim.x, aim.z, r, 0.4)
		const cp = this.cross
		const c = Math.max(1.5, r * 0.35)
		const y = aim.y + 0.4
		cp.set(0, aim.x - c * uz, y, aim.z + c * ux)
		cp.set(1, aim.x + c * uz, y, aim.z - c * ux)
		cp.set(2, aim.x - c * ux, y, aim.z - c * uz)
		cp.set(3, aim.x + c * ux, y, aim.z + c * uz)
		cp.commit()
		const at = rig.aimedTank
		this.ring.mat.color.copy(inRange ? colors[player.aimClass] : colors.red)
		this.cross.mat.color.copy(
			!inRange
				? colors.red
				: at && at.alive && at.team !== player.team
					? colors[reticleClass(player, at)]
					: colors.white,
		)
		// Planned trajectory from the muzzle to the aim point; does it get there, or is a hill or a house in the way?
		const mx = aim.x - this.muzzle.x
		const mz = aim.z - this.muzzle.z
		const md = Math.max(5, Math.hypot(mx, mz))
		const plan = this.plannedArc(player, md, aim.y - this.muzzle.y)
		this.arc.visible = plan !== null
		this.blocked = false
		if (plan) {
			const px = (mx / md) * plan.vx
			const pz = (mz / md) * plan.vx
			const ap = this.arc
			for (let i = 0; i <= arcSegments; i++) {
				const t = (i / arcSegments) * plan.time
				ap.set(
					i,
					this.muzzle.x + px * t,
					this.muzzle.y + plan.vy * t - 0.5 * HOWITZER.gravity * t * t,
					this.muzzle.z + pz * t,
				)
			}
			ap.commit()
			this.planDir.set(px, plan.vy, pz).normalize()
			traceShot(w, this.muzzle, this.planDir, plan.speed, HOWITZER.gravity, plan.time + 2, player, this.land)
			const miss = Math.hypot(this.land.x - aim.x, this.land.z - aim.z)
			this.blocked = miss > Math.max(blockSlack, player.def.gun.splash ?? 0)
		}
		this.arc.mat.color.copy(this.blocked ? colors.red : arcColor)
		this.arc.mat.opacity = this.blocked ? ARTY_VIEW.arcBlockedOpacity : L.arc.opacity
		// Gun marker: the real fall of shot for the barrel's current lay (the turret and the gun lag behind the aim point)
		const atStop = player.pitchWant > player.def.gun.elevMax
		const speed = howitzerSpeed(atStop, Math.asin(this.muzzleDir.y), aim.y - this.muzzle.y, md, player.def.gun)
		traceShot(w, this.muzzle, this.muzzleDir, speed, HOWITZER.gravity, ARTY_VIEW.traceTime, player, this.land)
		const gr = Math.max(ARTY_VIEW.gunRing.min, r * ARTY_VIEW.gunRing.share)
		this.circle([this.gunRing], terrain, this.land.x, this.land.z, gr, 0.5)
		// The player's shells in flight: a marker whose size holds steady on screen
		let k = 0
		for (const s of shells.list) {
			if (s.owner !== player || k >= markerCount) continue
			const m = this.markers[k++]
			m.visible = true
			m.position.set(s.x, s.y, s.z)
			m.scale.setScalar(Math.max(0.6, m.position.distanceTo(rig.camera.position) * 0.0045))
		}
		for (; k < markerCount; k++) this.markers[k].visible = false
	}

	/**
	 * The arc a shot will fly to a point `range` m from the muzzle and `dy` above it: the solved one, or, with the
	 * barrel at its stop below the solution (short range), the flatter one it really flies (see `howitzerSpeed`).
	 */
	private plannedArc(player: Tank, range: number, dy: number): HowitzerSolution | null {
		const plan = howitzerSolve(range, dy, player.def.gun)
		if (!plan || player.pitchWant <= player.def.gun.elevMax) return plan
		const elev = Math.asin(this.muzzleDir.y)
		const v = speedForRange(elev, dy, range)
		if (!v) return plan
		const vx = v * Math.cos(elev)
		return { elev, speed: v, time: range / vx, vx, vy: v * Math.sin(elev) }
	}

	/** A ring of radius `r` around (x, z) on the ground, `lift` m above it, drawn by each of `lines` (of one length). */
	private circle(
		lines: readonly FatLine[],
		terrain: WorldRefs['terrain'],
		x: number,
		z: number,
		r: number,
		lift: number,
	) {
		const n = lines[0] === this.gunRing ? gunSegments : ringSegments
		for (let i = 0; i <= n; i++) {
			const a = (i / n) * Math.PI * 2
			const px = x + Math.cos(a) * r
			const pz = z + Math.sin(a) * r
			const y = terrain.height(px, pz) + lift
			for (const l of lines) l.set(i, px, y, pz)
		}
		for (const l of lines) l.commit()
	}
}
