import { HUD } from '@game/config'
import type { Tank } from '@game/tank/tank'
import { $, createEl, setText } from './dom'
import { t } from '../i18n'

/** One ribbon: its title and the counter it follows on the player's tank. */
interface RibbonDef {
	id: 'kill' | 'pen' | 'crit' | 'fire' | 'track' | 'spot' | 'assist' | 'blocked' | 'ram' | 'capture' | 'defence'
	count: (t: Tank) => number
}

/** WoT-style battle ribbons, in the order they line up. */
const RIBBONS: RibbonDef[] = [
	{ id: 'kill', count: (t) => t.kills },
	{ id: 'pen', count: (t) => t.stats.pens },
	{ id: 'crit', count: (t) => t.stats.crits },
	{ id: 'fire', count: (t) => t.stats.fires },
	{ id: 'track', count: (t) => t.stats.tracks },
	{ id: 'spot', count: (t) => t.spots },
	{ id: 'assist', count: (t) => t.stats.assistHits },
	{ id: 'blocked', count: (t) => t.stats.blockedHits },
	{ id: 'ram', count: (t) => t.stats.rams },
	{ id: 'capture', count: (t) => (t.stats.capture > 0 ? 1 : 0) },
	{ id: 'defence', count: (t) => (t.stats.defense > 0 ? 1 : 0) },
]

/** Ribbons above the ammo row: each appears with an event, keeps its running count and leaves after `HUD.ribbons.life`. */
export class Ribbons {
	private readonly els: (HTMLElement | null)[] = RIBBONS.map(() => null)
	private readonly last = RIBBONS.map(() => 0)
	private readonly pulse = RIBBONS.map(() => 0)
	private readonly life = RIBBONS.map(() => 0)

	reset() {
		$('ribbons').innerHTML = ''
		this.els.fill(null)
		this.last.fill(0)
		this.pulse.fill(0)
		this.life.fill(0)
	}

	update(dt: number, player: Tank) {
		RIBBONS.forEach((r, i) => {
			const n = r.count(player)
			if (n !== this.last[i]) {
				this.last[i] = n
				if (n > 0) this.show(i, n)
			}
			if (this.pulse[i] > 0) {
				this.pulse[i] -= dt
				if (this.pulse[i] <= 0) this.els[i]?.classList.remove('new')
			}
			const el = this.els[i]
			if (!el) return
			this.life[i] -= dt
			if (this.life[i] <= 0) {
				el.remove()
				this.els[i] = null
			} else if (this.life[i] <= HUD.ribbons.fade) el.classList.add('out')
		})
	}

	private show(i: number, n: number) {
		let el = this.els[i]
		if (!el) {
			el = createEl('span', 'ribbon', $('ribbons'))
			el.innerHTML = `<b></b>${t(`hud.ribbons.${RIBBONS[i].id}`)}`
			// Keep the fixed order however the ribbons arrive
			const next = this.els.slice(i + 1).find((e) => e)
			if (next) $('ribbons').insertBefore(el, next)
			this.els[i] = el
		}
		setText(el.firstElementChild as HTMLElement, n > 1 ? `×${n}` : '')
		el.classList.remove('new', 'out')
		void el.offsetWidth // restart the pulse animation
		el.classList.add('new')
		this.pulse[i] = HUD.ribbons.pulse
		this.life[i] = HUD.ribbons.life
	}
}
