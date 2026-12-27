import { AMMO, AMMO_IDS, AMMO_LOAD, CREW_ROLES, HUD, type AmmoId } from '@game/config'
import type { Resupply } from '@game/tank/ammo'
import type { Tank } from '@game/tank/tank'
import { $, createEl, setAttr, setClass, setStyle, setText, show } from './dom'
import { TankSchema, type HitZone } from './tankSchema'
import { t } from '../i18n'
import { ammoName, roleName, vehicleName } from '../i18n/names'

/**
 * A shell lying nose to the right (drawn nose up, then turned): pointed armour-piercing, the slim core of the
 * sub-calibre one, blunt high explosive.
 */
const shell = (body: string, mark: string) =>
	`<svg viewBox="0 0 26 10" aria-hidden="true"><g transform="rotate(90) translate(0 -26)">` +
	`<path class="body" d="${body}"/><path class="mark" d="${mark}"/></g></svg>`
const SHELL_ART: Record<AmmoId, string> = {
	ap: shell('M5,0 C7.6,4 9,8 9,12 V26 H1 V12 C1,8 2.4,4 5,0 Z', 'M1,20 H9'),
	apcr: shell('M5,0 L6.4,9 L9,13 V26 H1 V13 L3.6,9 Z', 'M5,1 L5,9'),
	he: shell('M5,3 C7.8,3 9,6 9,10 V26 H1 V10 C1,6 2.2,3 5,3 Z', 'M1,11 H9'),
}

const hpColor = (frac: number) => (frac > 0.5 ? '#4caf3a' : frac > 0.25 ? '#e89a1c' : '#e8392e')
/** Shows a damage tag while its condition holds. */
const tag = (el: HTMLElement, on: boolean) => show(el, on, 'inline-block')

/** Rounds left in a magazine gun's magazines (none while they are changed); null for any other gun. */
function magazineLeft(t: Tank): number | null {
	const mag = t.def.gun.magazine
	if (!mag) return null
	return t.magLeft || (t.reload > 0 ? 0 : mag.size)
}

/**
 * The player's vehicle panel (the vehicle's diagram or the health bar, by `HUD.status.style`; modules, consumables,
 * ammo) and the hit flash.
 */
export class StatusPanel {
	private readonly ammoEls: HTMLElement[] = []
	private readonly ammoCounts: HTMLElement[] = []
	private readonly crewEls = CREW_ROLES.map(
		(r) => $('crew').querySelector<HTMLElement>(`[data-crew="${r}"]`) ?? createEl('span', '', $('crew')),
	)
	private readonly schema = HUD.status.style === 'schema' ? new TankSchema() : null
	private hitFlash = 0
	private lastHits = 0

	constructor() {
		if (this.schema) $('status').classList.add('schema')
		for (const id of AMMO_IDS) {
			const el = createEl('div', 'chip', $('ammo'))
			el.dataset.key = `Digit${AMMO[id].key}` // a tap on a tablet loads it (`touch.ts`)
			el.innerHTML = `<kbd>${AMMO[id].key}</kbd>${SHELL_ART[id]}<span>${ammoName(id)}</span><b></b>`
			this.ammoEls.push(el)
			this.ammoCounts.push(el.querySelector('b') ?? el)
		}
	}

	/** A new battle, or (with the player's hit count so far) the player's tank back in a mode with returns. */
	reset(hits = 0) {
		this.lastHits = hits
		this.schema?.reset()
	}

	/** A hit on the player from `angle` (rad from the hull's nose, + = to the left): the diagram lights that side. */
	hitSide(angle: number) {
		this.schema?.hitFrom(angle)
	}

	/** A shell struck that part of the player's vehicle: the diagram lights it. */
	hitZone(zone: HitZone) {
		this.schema?.hitAt(zone)
	}

	/** `restock`: the player's side can take on shells in this battle (at its own supply station). */
	update(dt: number, player: Tank, resupplying: Resupply, restock: boolean) {
		this.updateVehicle(dt, player)
		this.updateAmmo(player, resupplying, restock)
		this.updateHitFlash(dt, player)
	}

	private updateVehicle(dt: number, player: Tank) {
		const d = player.def
		setText($('tankName'), vehicleName(d))
		setText($('tankRole'), roleName(d.role))
		setText($('hpText'), `${Math.ceil(player.hp)} / ${d.hp}`)
		setStyle($('hpBar'), 'width', `${(player.hpFrac * 100).toFixed(1)}%`)
		setStyle($('hpBar'), 'background', hpColor(player.hpFrac))
		this.schema?.update(dt, player)
		// Only what is broken or wounded is listed, as tags above the panel (it keeps its size)
		setText($('mTrack'), t('hud.status.track', { s: player.tracked.toFixed(0) }))
		tag($('mTrack'), player.tracked > 0)
		tag($('mEngine'), player.engineDamaged > 0)
		tag($('mFire'), player.burning > 0)
		tag($('mGun'), player.gunDamaged > 0)
		tag($('mRing'), d.shape.turret && player.ringDamaged > 0)
		tag($('mRack'), player.rackDamaged > 0)
		// One tag per man: in a small crew the commander's wound is not repeated under the roles he also does
		CREW_ROLES.forEach((r, i) => tag(this.crewEls[i], player.crew.wounded[r] && player.crew.seatOf(r) === r))
		setClass($('cRepair'), player.repairKit ? '' : 'used')
		setClass($('cExt'), player.extinguisher ? '' : 'used')
		setClass($('cMed'), player.crew.medkit ? '' : 'used')
		// A siege mortar's set-up key: lit once the hull is down
		const setUp = $('cSetUp')
		if (setUp.hidden !== !d.gun.siege) setUp.hidden = !d.gun.siege
		setClass(setUp, player.siege.setUp >= 1 ? 'on' : '')
	}

	/**
	 * One tile per shell type: its key, a drawing of the shell, its name and the rounds left; the loaded type is
	 * lit. A type the vehicle does not carry is hidden. Under them, the base top-up line.
	 */
	private updateAmmo(player: Tank, resupplying: Resupply, restock: boolean) {
		const inMag = magazineLeft(player)
		this.ammoEls.forEach((el, i) => {
			const id = AMMO_IDS[i]
			const cnt = player.ammoCount[id]
			show(el, player.ammoFull[id] > 0, 'flex')
			// A magazine gun's loaded shell: the rounds left in its magazines before the rest
			setText(
				this.ammoCounts[i],
				inMag !== null && id === player.ammo ? `${Math.min(inMag, cnt)} / ${cnt}` : String(cnt),
			)
			setClass(el, `chip ${id}${id === player.ammo ? ' on' : ''}${cnt <= 0 ? ' empty' : ''}`)
		})
		const low = player.alive && player.ammoShare < AMMO_LOAD.lowShare
		const line = $('resupply')
		// The ring fills up to the next shells; with a full rack, up to the consumables coming back
		const next = player.ammoShare < 1 ? player.rack.progress : player.kitTimer / AMMO_LOAD.kitTime
		setAttr($('resupplyArc'), 'stroke-dasharray', `${Math.round(Math.min(next, 1) * 100)} 100`)
		setText(
			$('resupplyText'),
			resupplying === 'repair'
				? t('hud.status.repairing')
				: resupplying
					? t('hud.status.restocking')
					: restock
						? t('hud.status.ammoLowStation')
						: t('hud.status.ammoLow'),
		)
		// Shown by its class (the ribbons above move up with it)
		setClass(line, resupplying ? 'on' : low ? 'low' : '')
	}

	/** Red flash on a hit (fire ticks do not count: `hits` only advances on impacts). */
	private updateHitFlash(dt: number, player: Tank) {
		if (player.hits !== this.lastHits) {
			this.hitFlash = HUD.status.hitFlash
			this.lastHits = player.hits
		}
		this.hitFlash = Math.max(0, this.hitFlash - dt)
		const bg = this.hitFlash > 0 ? `rgba(255,40,20,${(this.hitFlash * 0.5).toFixed(3)})` : 'transparent'
		setStyle($('hit'), 'background', bg)
	}
}
