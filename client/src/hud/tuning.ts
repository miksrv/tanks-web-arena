import { AXIS_IDS, DRIVE, TANKS, TUNING, type AxisId, type Build, type TankDef, type TunedStat } from '@game/config'
import { cleanBuild, spent, vehicleStanding, type VehicleStanding } from '@game/match/progress'
import { endOf, tuned } from '@game/tank/tuning'
import { RAD_TO_DEG } from '@game/core/math'
import { num, pct, t } from '../i18n'
import { vehicleName } from '../i18n/names'
import { askConfirm } from './confirm'
import { $ } from './dom'
import { Modal } from './modal'
import { Hangar } from './hangar'
import type { FreeArea } from './titleScene'
import { loadBuilds, saveBuilds } from './tuningStore'

/** What the tuning asks the garage. */
export interface TuningHost {
	/** The experience of a vehicle: its summed battle scores. */
	xpOf(id: string): number
	/** A registered player: only they change a build (a guest's vehicles are as built). */
	registered(): boolean
	/** A page lies over the garage: Esc is the page's. */
	covered(): boolean
}

/** Is a larger number the better one? */
const MORE_IS_BETTER: Record<TunedStat, boolean> = {
	aimTime: false,
	dispersion: false,
	aimSpread: false,
	turretTurn: true,
	reload: false,
	crit: true,
	speed: true,
	accel: true,
	hullTurn: true,
	shift: false,
	viewRange: true,
	camo: true,
}

const fixed = (v: number, digits: number) => num(Math.round(v * 10 ** digits) / 10 ** digits)

/** A number of the table as text, by its unit: the value itself, or a difference (the sign is the caller's). */
const SHOW: Record<TunedStat, (v: number) => string> = {
	aimTime: (v) => t('garage.tuning.units.s', { n: fixed(v, 2) }),
	dispersion: (v) => t('garage.tuning.units.m', { n: fixed(v, 2) }),
	aimSpread: (v) => `×${fixed(v, 1)}`,
	turretTurn: (v) => t('garage.tuning.units.deg', { n: fixed(v * RAD_TO_DEG, 1) }),
	reload: (v) => t('garage.tuning.units.s', { n: fixed(v, 2) }),
	crit: (v) => pct(v),
	speed: (v) => t('garage.tuning.units.kmh', { n: fixed(v * 3.6, 1) }),
	accel: (v) => t('garage.tuning.units.ms2', { n: fixed(v, 2) }),
	hullTurn: (v) => t('garage.tuning.units.deg', { n: fixed(v * RAD_TO_DEG, 1) }),
	shift: (v) => t('garage.tuning.units.s', { n: fixed(v, 2) }),
	viewRange: (v) => t('garage.tuning.units.m', { n: fixed(v, 0) }),
	camo: (v) => pct(v),
}

/** The tuned numbers of a vehicle, in the table's order. */
function statValues(d: TankDef): [TunedStat, number][] {
	return [
		['aimTime', d.gun.aimTime],
		['dispersion', d.gun.dispersion],
		['aimSpread', d.aimSpread ?? DRIVE.aimSpread[d.role]],
		['turretTurn', d.turretTurn],
		['reload', d.gun.reload],
		['crit', d.crit ?? 1],
		['speed', d.speed],
		['accel', d.accel],
		['hullTurn', d.hullTurn],
		['shift', DRIVE.gearbox.shift * (d.shift ?? 1)],
		['viewRange', d.viewRange],
		['camo', d.camo],
	]
}

/**
 * A vehicle's tuning («Настройка», Tuning): the garage with the hangar in place of the battlefield, the vehicle on
 * its turntable, the axes of its build in the left column and its numbers on the right. Steps along the axes are
 * chosen first and then applied («Применить», with a question): an applied step is the vehicle's for good. Taking
 * steps back is to come later, for the game's currency.
 *
 * The builds are kept in the browser for now (`tuningStore.ts`) and go to the ranked server with the request to
 * come into a battle; they are to move to the API with the account, and then the server takes them from there.
 */
export class Tuning {
	isOpen = false
	/** A build was changed: the garage's numbers follow. */
	onChange: (() => void) | null = null
	onClose: (() => void) | null = null
	private hangar: Hangar | null = null
	private readonly builds = loadBuilds()
	private tankId = ''
	/** The steps chosen on the screen: the vehicle's own build and those not applied yet (dropped on leaving). */
	private draft: Build = {}

	constructor(private readonly host: TuningHost) {
		$('tuneBack').onclick = () => this.close()
		$('tuneApply').onclick = () => this.apply()
		// The dev server only: a build taken off, to try another (the game has no way back from a step applied)
		if (import.meta.env.DEV) {
			$('tuneReset').hidden = false
			$('tuneReset').onclick = () => this.keep({})
		}
		window.addEventListener('keydown', (e) => {
			// Esc on a dialog over the screen is the dialog's
			if (this.isOpen && e.code === 'Escape' && !e.defaultPrevented && !Modal.anyOpen() && !this.host.covered())
				this.close()
		})
	}

	standing(id: string): VehicleStanding {
		return vehicleStanding(this.host.xpOf(id))
	}

	/** The build a vehicle fights with: a registered player's own, within the points the vehicle has. */
	build(id: string): Build {
		if (!this.host.registered()) return {}
		return cleanBuild(this.builds[id], this.standing(id).points)
	}

	/** Points of the vehicle not spent yet (a guest spends none). */
	free(id: string): number {
		return this.host.registered() ? this.standing(id).points - spent(this.build(id)) : 0
	}

	/** The level a vehicle goes into battle at (the bots are matched to it): a guest tunes nothing, so the first. */
	battleLevel(id: string): number {
		return this.host.registered() ? this.standing(id).level : 1
	}

	/** The vehicle as it goes into battle. */
	def(id: string): TankDef {
		return tuned(TANKS[id], this.build(id))
	}

	open(id: string) {
		this.tankId = id
		this.isOpen = true
		$('garage').classList.add('tuning')
		$('garage').scrollTop = 0
		// The vehicle's card goes over the numbers the build moves; the left column is the level and the axes
		$('tuneSide').prepend($('pickCard'))
		this.hangar ??= new Hangar($('hangarScene') as HTMLCanvasElement)
		this.hangar.setNation(TANKS[id].nation)
		this.hangar.setTank(TANKS[id])
		$('tuneName').textContent = vehicleName(TANKS[id])
		this.draft = this.build(id)
		this.render()
	}

	close() {
		if (!this.isOpen) return
		this.isOpen = false
		$('garage').classList.remove('tuning')
		$('garageLeft').insertBefore($('pickCard'), $('tuneProgress'))
		this.onClose?.()
	}

	/** The room the vehicle has between the panels. */
	resize(free: FreeArea) {
		this.hangar?.resize(free)
	}

	frame(dt: number) {
		this.hangar?.frame(dt)
	}

	/** Keep `build` as the vehicle's own (the steps applied, or none: the dev server's reset). */
	private keep(build: Build) {
		this.builds[this.tankId] = build
		saveBuilds(this.builds)
		this.draft = { ...build }
		this.render()
		this.onChange?.()
	}

	/** «Применить» (Apply): the steps chosen become the vehicle's for good, once the player says so. */
	private apply() {
		const draft = this.draft
		askConfirm(t('garage.tuning.confirmTitle'), t('garage.tuning.confirmText'), t('garage.tuning.confirmYes'), () =>
			this.keep(draft),
		)
	}

	private render() {
		const id = this.tankId
		const standing = this.standing(id)
		const applied = this.build(id)
		const can = this.host.registered()
		const free = standing.points - spent(this.draft)
		// Nothing to spend: nothing is said
		$('tunePoints').textContent = can && free > 0 ? t('garage.tuning.points', { free: num(free) }) : ''
		// A guest is told why no step can be taken; otherwise the axes speak for themselves
		const note = can ? '' : t('garage.tuning.guest')
		$('tuneNote').textContent = note
		$('tuneNote').hidden = !note
		;($('tuneApply') as HTMLButtonElement).disabled = AXIS_IDS.every(
			(a) => (this.draft[a] ?? 0) === (applied[a] ?? 0),
		)
		this.renderAxes(applied, can ? standing.points : 0)
		this.renderStats(TANKS[id], tuned(TANKS[id], this.draft))
	}

	/**
	 * Each axis: its two ends and the steps between them, the middle one the vehicle as built. A step applied
	 * is filled, one chosen and not applied yet is a ring; what it changes shows in the numbers on the right.
	 */
	private renderAxes(applied: Build, points: number) {
		const box = $('tuneAxes')
		box.innerHTML = ''
		for (const axis of AXIS_IDS) {
			const at = this.draft[axis] ?? 0
			const kept = applied[axis] ?? 0
			const row = document.createElement('div')
			row.className = 'axis'
			const end = (side: 'plus' | 'minus') =>
				`<span class="end ${side}${Math.sign(at) === (side === 'plus' ? 1 : -1) ? ' on' : ''}">${t(`garage.tuning.axes.${axis}.${side}`)}</span>`
			const nodes = document.createElement('div')
			nodes.className = 'nodes'
			const rail = document.createElement('div')
			rail.className = 'rail'
			rail.innerHTML = end('plus') + end('minus')
			rail.insertBefore(nodes, rail.lastChild)
			row.innerHTML = `<b>${t(`garage.tuning.axes.${axis}.name`)}</b>`
			row.appendChild(rail)
			// The first end is on the left: +steps … 0 … −steps
			for (let step = TUNING.steps; step >= -TUNING.steps; step--) {
				const node = document.createElement('button')
				const within = (of: number) =>
					step !== 0 && Math.sign(step) === Math.sign(of) && Math.abs(step) <= Math.abs(of)
				const fresh = within(at) && !within(kept)
				node.className = `node${step === 0 ? ' mid' : ''}${within(at) ? ' on' : ''}${fresh ? ' new' : ''}${step === at ? ' at' : ''}`
				const next = this.reach(applied, axis, step, points)
				node.disabled = step === at || !next
				node.setAttribute('aria-label', this.stepLabel(axis, step))
				node.title = this.stepLabel(axis, step)
				node.onclick = () => {
					if (!next) return
					this.draft = next
					this.render()
				}
				nodes.appendChild(node)
			}
			box.appendChild(row)
		}
	}

	/**
	 * The draft with `axis` at `step`, or null when it cannot go there: the points do not reach that far, or the
	 * step would take back one already applied (an applied step stays, and so does its side of the axis).
	 */
	private reach(applied: Build, axis: AxisId, step: number, points: number): Build | null {
		const kept = applied[axis] ?? 0
		if (kept && (Math.sign(step) !== Math.sign(kept) || Math.abs(step) < Math.abs(kept))) return null
		const next = { ...this.draft, [axis]: step }
		return spent(next) <= points ? next : null
	}

	/** What a step of an axis changes, each number with its share: [name, share, is it for the better]. */
	private effects(axis: AxisId, step: number): [string, number, boolean][] {
		const effects = endOf(axis, step)
		return (Object.keys(effects) as TunedStat[]).map((stat) => {
			const share = (effects[stat] ?? 0) * Math.abs(step)
			return [t(`garage.tuning.stats.${stat}`), share, share > 0 === MORE_IS_BETTER[stat]]
		})
	}

	private static share = (v: number) => `${v > 0 ? '+' : '−'}${pct(Math.abs(v))}`

	/** What a step of an axis does, in a line: «Быстрая наводка: сведение −10 %, круг +8 %». */
	private stepLabel(axis: AxisId, step: number): string {
		if (!step) return t('garage.tuning.stock')
		const parts = this.effects(axis, step).map(([name, share]) => `${name} ${Tuning.share(share)}`)
		return `${t(`garage.tuning.axes.${axis}.${step > 0 ? 'plus' : 'minus'}`)}: ${parts.join(', ')}`
	}

	/**
	 * The numbers a build moves: each as the vehicle is built, and beside it what the steps on the axes (applied, and
	 * chosen just now) add to it or take from it, marked for the better or the worse.
	 */
	private renderStats(base: TankDef, next: TankDef) {
		const has = statValues(base)
		$('tuneStats').innerHTML = statValues(next)
			.map(([stat, value], i) => {
				const diff = value - has[i][1]
				const text = SHOW[stat](Math.abs(diff)).replace(/^×/, '')
				// A difference too small to show in the number's digits is none
				const same = Math.abs(diff) < 1e-9 || !/[1-9]/.test(text)
				const better = diff > 0 === MORE_IS_BETTER[stat]
				const change = same
					? '<em></em>'
					: `<em class="${better ? 'better' : 'worse'}">${diff > 0 ? '+' : '−'}${text}</em>`
				return `<div class="trow"><span>${t(`garage.tuning.stats.${stat}`)}</span>${change}<b>${SHOW[stat](has[i][1])}</b></div>`
			})
			.join('')
	}
}
