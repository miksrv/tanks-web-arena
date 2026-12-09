import * as THREE from 'three'
import { COMBAT, CREW, GRAVITY, HE_FRAG, MORTAR, ZONES, type CrewRole, type FragKind } from '../config'
import type { Station } from '../match/stations'
import type { Structure } from '../world/buildings'
import type { ShotParams, Tank, WorldRefs } from '../tank/tank'
import { hitBoxes, skirted, trackGuard, testShell, type HitResult, type ShellSpec } from './armor'
import { HOWITZER } from './ballistics'
import { dropFromFallen } from './bridgeFall'

export interface Shell {
	/** Its number in the battle (an online battle names the shell in what it sends about it). */
	id: number
	x: number
	y: number
	z: number
	vx: number
	vy: number
	vz: number
	owner: Tank
	spec: ShellSpec
	he: boolean
	splash: number
	/** What its fragments do (`HE_FRAG`). */
	frag: FragKind
	howitzer: boolean
	gravity: number
	life: number
	/** Distance flown, for the tracer length. */
	dist: number
	/** Rocket mortar round: leaves a smoke trail and bursts with a shock wave. */
	shock: boolean
	/** s until the next puff of its trail. */
	trail: number
	/** Where the first step is swept from (the gun's pivot), so a tank inside the barrel's reach is not passed through. */
	from: THREE.Vector3 | null
	/** Only drawn: it ends at whatever it meets, doing nothing there (the online player's own shot, `ShellLook`). */
	ghost: boolean
	/** Not drawn, no trail: it only waits for the server to say where it landed (`ShellLook`). */
	hidden: boolean
}

/**
 * How a shell of an online battle's browser shows (`Shells.fire`). The player's own shot is shown at the click (the
 * flash, the sound, a `ghost` tracer that ends at what it meets); the server's shell for it comes a round trip later
 * `quiet` (no second flash) and `hidden`, and its impact is the server's as for any other shell.
 */
export interface ShellLook {
	quiet?: boolean
	ghost?: boolean
	hidden?: boolean
}

export interface Impact {
	x: number
	y: number
	z: number
	he: boolean
	splash: number
	/** The burst of a rocket mortar round. */
	shock: boolean
	/** m around the burst in which trees, haystacks and fences go down (0: none): a rocket mortar's, an artillery shell's. */
	fell: number
	/** It burst on something hard above the ground (a building, a rock, a tree, a supply station): a burst is shown. */
	solid: boolean
	/** It struck a building or a bridge: bits of it fly. */
	wall: boolean
}

/** What an HE blast did to a vehicle beside it (not the one it struck). */
export interface SplashHit {
	dmg: number
	/** A track knocked off (it was whole). */
	tracked: boolean
	/** Crew wounded, by their own titles. */
	crew: CrewRole[]
	/** The turret ring jammed. */
	ring: boolean
}

/**
 * How far around its burst a shell brings trees, haystacks and fences down: a rocket mortar's shock wave beyond its
 * blast (`MORTAR.fellRadius`), an artillery HE shell its blast circle (the ring the player aims with), others nothing.
 */
function fellRadius(s: Shell): number {
	if (s.shock) return s.splash * MORTAR.fellRadius
	return s.he && s.owner.def.role === 'spg' ? s.splash : 0
}

/** The fragments' kind of a shot: by the gun that fired it. */
function fragKind(p: Pick<ShotParams, 'shock' | 'rocket' | 'howitzer' | 'caliber'>): FragKind {
	if (p.shock) return 'shock'
	if (p.rocket) return 'rockets'
	if (p.howitzer) return 'howitzer'
	return p.caliber >= HE_FRAG.heavyCaliber ? 'heavy' : 'gun'
}

type ContactKind = 'tank' | 'wreck' | 'building' | 'ground'

/** The earliest thing a shell meets on this frame's step. */
interface Contact {
	t: number
	kind: ContactKind
	tank: Tank | null
	hit: HitResult | null
	/** A supply station it struck (`kind` 'building', like a rock or a tree). */
	station?: Station
	/** The index of the building's collider it struck (`Buildings.shellHit` names the structure). */
	wall?: number
}

/** Shells in flight: segment-swept each frame against tanks (alive or wrecked), buildings, rocks, trees and the ground. */
export class Shells {
	readonly lines: THREE.LineSegments
	readonly list: Shell[] = []
	private readonly pos = new Float32Array(COMBAT.maxShells * 6)
	/** Every shot, right after it is added (muzzle flash, sound, shake). */
	onFire?: (owner: Tank, shot: ShotParams) => void
	onTankHit?: (target: Tank, by: Tank, hit: HitResult, shell: ShellSpec) => void
	onImpact?: (imp: Impact, by: Tank, id: number) => void
	/** An HE blast hurt a vehicle beside it: hit points, a track, the crew or the turret ring. */
	onSplash?: (target: Tank, by: Tank, hit: SplashHit) => void
	/** A puff of the smoke trail behind a rocket mortar round. */
	onTrail?: (x: number, y: number, z: number) => void
	/** Debug counters for balancing. */
	stats = { fired: 0, tank: 0, wreck: 0, building: 0, ground: 0, pen: 0, nonpen: 0, ricochet: 0, expired: 0 }
	/**
	 * An online battle in the browser: the shells only fly and are drawn; what they hit is the server's business
	 * (`remove` takes a shell away when the server says where it landed).
	 */
	passive = false
	private nextId = 1

	constructor() {
		const geo = new THREE.BufferGeometry()
		geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
		geo.setDrawRange(0, 0)
		const mat = new THREE.LineBasicMaterial({ color: '#ffd080', transparent: true, opacity: 0.9 })
		this.lines = new THREE.LineSegments(geo, mat)
		this.lines.frustumCulled = false
	}

	/** `id`: the shell's number as the server gave it (a local battle numbers its own). */
	fire(owner: Tank, p: ShotParams, id = this.nextId++, look: ShellLook = {}) {
		if (this.list.length >= COMBAT.maxShells) this.list.shift()
		this.stats.fired++
		this.list.push({
			id,
			x: p.origin.x,
			y: p.origin.y,
			z: p.origin.z,
			vx: p.dir.x * p.speed,
			vy: p.dir.y * p.speed,
			vz: p.dir.z * p.speed,
			owner,
			spec: { pen: p.pen, dmg: p.dmg, caliber: p.caliber, ammo: p.ammo },
			he: p.ammo.he,
			splash: p.splash,
			frag: fragKind(p),
			howitzer: p.howitzer,
			gravity: p.howitzer ? HOWITZER.gravity : GRAVITY,
			life: p.howitzer ? COMBAT.howitzerShellLife : p.shock ? MORTAR.shellLife : COMBAT.shellLife,
			dist: 0,
			shock: p.shock,
			trail: 0,
			from: p.breech,
			ghost: !!look.ghost,
			hidden: !!look.hidden,
		})
		if (!look.quiet) this.onFire?.(owner, p)
	}

	/** The shell is gone (an online battle: the server reported its impact). */
	remove(id: number) {
		const i = this.list.findIndex((s) => s.id === id)
		if (i >= 0) this.list.splice(i, 1)
	}

	update(dt: number, w: WorldRefs) {
		for (let i = this.list.length - 1; i >= 0; i--) {
			const s = this.list[i]
			// The barrel may already reach into a tank alongside: tanks only (a barrel poking through a wall or over
			// a rock is not a hit on it) from the gun's pivot to the muzzle, before the first step
			const from = this.passive || s.ghost ? null : s.from
			s.from = null
			if (from) {
				const c0 = this.sweepTanks(s, w, from.x, from.y, from.z, s.x, s.y, s.z, null)
				if (c0) {
					this.resolve(s, w, c0, from.x, from.y, from.z, s.x, s.y, s.z)
					this.list.splice(i, 1)
					continue
				}
			}
			const ax = s.x
			const ay = s.y
			const az = s.z
			// The exact parabola over the step, so the fall of shot does not depend on the frame rate
			const bx = s.x + s.vx * dt
			const by = s.y + s.vy * dt - 0.5 * s.gravity * dt * dt
			const bz = s.z + s.vz * dt
			s.vy -= s.gravity * dt
			s.life -= dt
			s.dist += Math.hypot(bx - s.x, by - s.y, bz - s.z)
			const c = this.passive && !s.ghost ? null : this.sweep(s, w, ax, ay, az, bx, by, bz)
			if (!c) {
				s.x = bx
				s.y = by
				s.z = bz
				if (s.shock && !s.hidden && (s.trail -= dt) <= 0) {
					s.trail = MORTAR.trailStep
					this.onTrail?.(s.x, s.y, s.z)
				}
				if (s.life <= 0 || Math.abs(s.x) > COMBAT.outOfWorld || Math.abs(s.z) > COMBAT.outOfWorld) {
					this.list.splice(i, 1)
					this.stats.expired++
				}
				continue
			}
			if (!s.ghost) this.resolve(s, w, c, ax, ay, az, bx, by, bz)
			this.list.splice(i, 1)
		}
		dropFromFallen(w)
		this.writeTracers()
	}

	/** The shell meets `c` on the step a → b: the hit, the impact and the splash. */
	private resolve(
		s: Shell,
		w: WorldRefs,
		c: Contact,
		ax: number,
		ay: number,
		az: number,
		bx: number,
		by: number,
		bz: number,
	) {
		// Only the tank actually hit rolls for penetration, damage and modules
		if (c.kind === 'tank' && c.tank && !c.hit) c.hit = testShell(c.tank, ax, ay, az, bx, by, bz, s.spec)
		this.count(c)
		if (c.kind === 'tank' && c.tank && c.hit) this.applyHit(s, c.tank, c.hit)
		const x = ax + (bx - ax) * c.t
		const y = ay + (by - ay) * c.t
		const z = az + (bz - az) * c.t
		// A building or a bridge takes the shell; the blast then hurts the others round it
		const heavy = s.howitzer || s.shock
		let struck: Structure | null = null
		if (c.wall !== undefined) struck = w.buildings.shellHit(c.wall, s.spec.dmg, s.spec.ammo.id, heavy)
		else if (c.kind === 'ground') struck = w.buildings.deckHit(x, y, z, s.spec.dmg, s.spec.ammo.id, heavy)
		const imp: Impact = {
			x,
			y,
			z,
			he: s.he,
			splash: s.splash,
			shock: s.shock,
			fell: fellRadius(s),
			solid: c.kind === 'building',
			wall: !!struck,
		}
		this.onImpact?.(imp, s.owner, s.id)
		if (s.he && s.splash > 0) w.buildings.blast(x, y, z, s.splash, s.spec.dmg, heavy, struck)
		if (imp.fell > 0) w.props.blast(imp.x, imp.z, imp.fell)
		// A supply station has no armour: any shell that strikes it, or an artillery shell bursting close enough, destroys it
		if (c.station) w.stations?.destroy(c.station, s.owner)
		if (s.he && s.splash > 0) w.stations?.blast(imp.x, imp.z, s.splash, s.owner)
		if (s.he && s.splash > 0) this.splash(imp, s, w, c.tank)
	}

	/** The earliest tank or wreck on the step a → b (earlier than `best`, if given); boxes only, no dice yet. */
	private sweepTanks(
		s: Shell,
		w: WorldRefs,
		ax: number,
		ay: number,
		az: number,
		bx: number,
		by: number,
		bz: number,
		best: Contact | null,
	): Contact | null {
		for (const t of w.tanks) {
			if (t === s.owner || !t.nearSegment(ax, az, bx, bz)) continue
			const h = hitBoxes(t, ax, ay, az, bx, by, bz)
			if (h && h.t < (best?.t ?? 2)) best = { t: h.t, kind: t.alive ? 'tank' : 'wreck', tank: t, hit: null }
		}
		return best
	}

	/** The earliest contact on the step a → b: tanks and wrecks, buildings, the ground, then rocks and trees (a tree hit falls). */
	private sweep(
		s: Shell,
		w: WorldRefs,
		ax: number,
		ay: number,
		az: number,
		bx: number,
		by: number,
		bz: number,
	): Contact | null {
		let best = this.sweepTanks(s, w, ax, ay, az, bx, by, bz, null)
		const tb = w.buildings.raySegment(ax, ay, az, bx, by, bz)
		// A wall or the ground in front of a tank: the tank behind it is not the one hit (and takes the blast)
		if (tb >= 0 && tb < (best?.t ?? 2))
			best = { t: tb, kind: 'building', tank: null, hit: null, wall: w.buildings.lastHit }
		const st = w.stations?.raySegment(ax, ay, az, bx, by, bz, (x, z) => w.terrain.height(x, z), s.owner.team)
		if (st && st.t < (best?.t ?? 2)) best = { t: st.t, kind: 'building', tank: null, hit: null, station: st.s }
		const tg = this.groundContact(w, ax, ay, az, bx, by, bz)
		if (tg >= 0 && tg < (best?.t ?? 2)) best = { t: tg, kind: 'ground', tank: null, hit: null }
		// Rocks: on the way to whatever the shell reaches this step, not only on a step that reaches nothing
		const k = best?.t ?? 1
		const ex = ax + (bx - ax) * k
		const ey = ay + (by - ay) * k
		const ez = az + (bz - az) * k
		const tr = k > 0 ? w.props.rockContact(ax, ay, az, ex, ey, ez) : -1
		if (tr >= 0) best = { t: k * tr, kind: 'building', tank: null, hit: null }
		// The first tree on the way to that: it falls, and the shell bursts on it
		const kt = best?.t ?? 1
		const tt =
			kt > 0 ? w.props.shellTree(ax, ay, az, ax + (bx - ax) * kt, ay + (by - ay) * kt, az + (bz - az) * kt) : -1
		if (tt >= 0) best = { t: kt * tt, kind: 'building', tank: null, hit: null }
		return best
	}

	/**
	 * Where the step first goes under the ground (parameter 0..1), or −1: sampled every `groundStep`, then the
	 * crossing is narrowed down between the last sample above and the first below, so the burst is on the surface.
	 */
	private groundContact(w: WorldRefs, ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
		const below = (tt: number) => ay + (by - ay) * tt < w.terrain.height(ax + (bx - ax) * tt, az + (bz - az) * tt)
		const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / COMBAT.groundStep))
		for (let k = 1; k <= steps; k++) {
			if (!below(k / steps)) continue
			let lo = (k - 1) / steps
			let hi = k / steps
			for (let i = 0; i < COMBAT.groundRefine; i++) {
				const mid = (lo + hi) / 2
				if (below(mid)) hi = mid
				else lo = mid
			}
			return hi
		}
		return -1
	}

	private count(c: Contact) {
		this.stats[c.kind]++
		if (c.kind !== 'tank' || !c.hit) return
		if (c.hit.ricochet) this.stats.ricochet++
		else if (c.hit.penetrated) this.stats.pen++
		else this.stats.nonpen++
	}

	/** Damage and module effects of a direct hit on a live tank. */
	private applyHit(s: Shell, target: Tank, hit: HitResult) {
		// A tank just back at its base (a frontline) takes nothing: the shell counts as stopped
		if (target.shield > 0) {
			hit.damage = 0
			hit.penetrated = hit.tracked = hit.fire = hit.gunHit = hit.engine = hit.ring = false
			hit.crew = hit.crew2 = hit.ammoRack = null
			hit.frag = false
			this.onTankHit?.(target, s.owner, hit, s.spec)
			return
		}
		if (s.he && !hit.penetrated && !hit.ricochet) this.fragments(s, target, hit)
		this.tally(s, target, hit)
		if (hit.damage > 0 || hit.frag) {
			if (hit.tracked && target.tracked <= 0) target.tracked = COMBAT.trackRepair
			if (hit.fire && target.burning <= 0) target.burning = COMBAT.fireTime
			if (hit.gunHit) target.gunDamaged = COMBAT.gunDamageTime
			if (hit.engine) target.engineDamaged = COMBAT.engineTime
			if (hit.ring) target.ringDamaged = COMBAT.ringTime
			if (hit.crew) target.crew.wound(hit.crew)
			if (hit.crew2) target.crew.wound(hit.crew2)
			if (hit.ammoRack === 'damaged') target.rackDamaged = COMBAT.rackDamageTime
			// A detonation takes whatever is left of the tank
			if (hit.ammoRack === 'boom') {
				target.detonated = true
				hit.damage = Math.max(hit.damage, target.hp)
			}
			if (hit.damage > 0) target.damage(hit.damage, s.owner)
		} else if (hit.tracked && target.tracked <= 0 && hit.part === 'tracks') {
			target.tracked = COMBAT.trackRepair
		}
		this.onTankHit?.(target, s.owner, hit, s.spec)
	}

	/** The shooter's and the target's battle stats for a direct hit. */
	private tally(s: Shell, target: Tank, hit: HitResult) {
		const by = s.owner.stats
		const enemy = s.owner.team !== target.team
		if (enemy && hit.penetrated) {
			by.pens++
			if (Math.hypot(target.pos.x - s.owner.pos.x, target.pos.z - s.owner.pos.z) >= COMBAT.longShot) by.longPens++
			if (hit.fire && target.burning <= 0) by.fires++
		}
		if (enemy && (hit.penetrated || hit.frag) && (hit.crew || hit.ammoRack || hit.gunHit || hit.engine || hit.ring))
			by.crits++
		if (enemy && hit.tracked && target.tracked <= 0) by.tracks++
		if (enemy && !hit.penetrated && hit.part !== 'tracks' && hit.damage < s.spec.dmg) {
			target.stats.blocked += s.spec.dmg - hit.damage
			target.stats.blockedHits++
		}
	}

	/**
	 * A direct HE hit that did not go through: its fragments may still break the track, wound the crew or jam the
	 * ring (`HE_FRAG`), whatever the armour kept out. A burst on the turret is far from the running gear.
	 */
	private fragments(s: Shell, target: Tank, hit: HitResult) {
		const f = HE_FRAG.kinds[s.frag]
		if (!f.direct || (f.roof && hit.damage <= 0)) return
		const fx = rollFragments(target, f, 1, hit.part === 'turret' ? HE_FRAG.turretTrack : 1)
		hit.tracked ||= fx.tracked
		hit.ring ||= fx.ring
		hit.crew = fx.crew[0] ?? null
		hit.crew2 = fx.crew[1] ?? null
		hit.frag = fx.tracked || fx.ring || fx.crew.length > 0
	}

	/**
	 * HE blast: every tank within the radius takes falling damage through its roof armour, and its fragments may break
	 * a track, wound the crew and jam the ring (`HE_FRAG`), big HE even where the armour took all the damage.
	 */
	private splash(imp: Impact, s: Shell, w: WorldRefs, direct: Tank | null) {
		const f = HE_FRAG.kinds[s.frag]
		const by = s.owner
		for (const t of w.tanks) {
			if (!t.alive || t === direct || t.shield > 0) continue
			// Height counts too: a burst on a roof or a cliff top is far from a tank below it
			const top = t.pos.y + t.view.hullTop + t.def.shape.tH
			const dy = imp.y < t.pos.y ? t.pos.y - imp.y : imp.y > top ? imp.y - top : 0
			const d = Math.hypot(t.pos.x - imp.x, dy, t.pos.z - imp.z) - t.radius * COMBAT.splashHullShare
			if (d > s.splash) continue
			const k = 1 - Math.max(0, d) / s.splash
			const raw = s.spec.dmg * COMBAT.splashDamage * k * (1 + (Math.random() - 0.5) * COMBAT.splashRng)
			const screen = skirted(t) ? ZONES.screenSplash : 1
			const dmg = Math.max(0, raw - t.def.armor.top * COMBAT.heArmorFactor) * screen
			if (dmg <= 0 && f.roof) continue
			const fx = rollFragments(t, f, f.edge + (1 - f.edge) * k, 1)
			if (fx.tracked) t.tracked = COMBAT.trackRepair
			if (fx.ring) t.ringDamaged = COMBAT.ringTime
			for (const r of fx.crew) t.crew.wound(r)
			if (by.team !== t.team) {
				if (fx.tracked) by.stats.tracks++
				if (fx.ring || fx.crew.length) by.stats.crits++
			}
			if (dmg > 0) t.damage(dmg, by)
			if (dmg > 0 || fx.tracked || fx.ring || fx.crew.length) this.onSplash?.(t, by, { dmg, ...fx })
		}
	}

	/** Tracer streaks behind every shell in flight. */
	private writeTracers() {
		const arr = this.pos
		let k = 0
		for (const s of this.list) {
			if (k >= COMBAT.maxShells) break
			if (s.hidden) continue
			const v = Math.hypot(s.vx, s.vy, s.vz) || 1
			const tl = Math.min(COMBAT.tracerLen, s.dist)
			const o = k * 6
			arr[o] = s.x
			arr[o + 1] = s.y
			arr[o + 2] = s.z
			arr[o + 3] = s.x - (s.vx / v) * tl
			arr[o + 4] = s.y - (s.vy / v) * tl
			arr[o + 5] = s.z - (s.vz / v) * tl
			k++
		}
		const g = this.lines.geometry
		g.setDrawRange(0, k * 2)
		;(g.attributes.position as THREE.BufferAttribute).needsUpdate = true
	}
}

/**
 * Dice for HE fragments on `t` at `k` (1 at the centre of the blast) of their full chances: a track that is whole, a
 * turret ring not jammed yet, one man and maybe another one beside him (open-topped vehicles take far more, those
 * with Schürzen less, and their tracks less often too).
 */
function rollFragments(t: Tank, f: (typeof HE_FRAG.kinds)[FragKind], k: number, trackK: number) {
	const guard = skirted(t) ? ZONES.screenGuard : 1
	const tracked = t.tracked <= 0 && Math.random() < f.track * k * trackK * trackGuard(t)
	const ring = t.def.shape.turret && t.ringDamaged <= 0 && Math.random() < f.ring * k * guard
	const open = (t.def.shape.openTop ? CREW.openTopSplash : 1) * guard
	const crew: CrewRole[] = []
	if (Math.random() < Math.min(HE_FRAG.maxCrew, f.crew * k * open)) {
		const seats = t.crew.seats
		const first = seats[Math.floor(Math.random() * seats.length)]
		crew.push(first)
		const rest = seats.filter((r) => r !== first)
		if (rest.length && Math.random() < Math.min(HE_FRAG.maxCrew, f.crew2 * k * open))
			crew.push(rest[Math.floor(Math.random() * rest.length)])
	}
	return { tracked, ring, crew }
}
