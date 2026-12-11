import type { Tank } from '@game/tank/tank'
import type { RoomSnap } from '@game/protocol'
import { t } from '../i18n'
import { tankName, vehicleName } from '../i18n/names'
import { $, escape, setHtml, setText, show } from './dom'
import { Minimap } from './minimap'
import { whoMark } from './scoreboard'

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/**
 * The room before a network battle, over the map the people already stand on: the battle it gathers for (the map's
 * picture with the side's vehicles, the map, the mode and the task), who is here, on which vehicle, who is ready;
 * «Готов» (Ready) and «Выйти» (Leave). The battle begins when everyone is ready, or a minute after the first one was.
 */
export class RoomPanel {
	onReady: (() => void) | null = null
	onLeave: (() => void) | null = null
	isOpen = false
	/** The map in the panel: the live minimap's drawing, the whole battlefield (drawn by the HUD while the room is open). */
	readonly map = new Minimap($('roomMap') as HTMLCanvasElement)

	constructor() {
		$('roomReady').onclick = () => this.onReady?.()
		$('roomLeave').onclick = () => this.onLeave?.()
	}

	/**
	 * `room`: the server's word on the room (null: there is none, the panel is hidden); `me`: the player's seat;
	 * `brief`: the battle's card (asked for only while the room is open).
	 */
	update(room: RoomSnap | null, tanks: readonly Tank[], me: number, brief: () => string) {
		this.isOpen = room !== null
		show($('room'), this.isOpen, 'flex')
		if (!room) return
		setHtml($('roomBrief'), brief())
		const rows = room.people.map((seat) => {
			const tank = tanks.at(seat)
			if (!tank) return ''
			const ready = room.ready.includes(seat)
			const side = tank.team === 0 ? 'ussr' : 'germany'
			return (
				`<li class="${ready ? 'ready' : ''}${seat === me ? ' me' : ''}"><i class="${side}"></i>` +
				`<b>${whoMark(false, tank.level)}${escape(tankName(tank.name))}</b><span>${escape(vehicleName(tank.def))}</span>` +
				`<em>${ready ? t('garage.room.ready') : t('garage.room.notReady')}</em></li>`
			)
		})
		setHtml($('roomList'), rows.join(''))
		const mine = room.ready.includes(me)
		setText(
			$('roomNote'),
			room.counting ? t('garage.room.startsIn', { time: clock(room.left) }) : t('garage.room.startsWhenReady'),
		)
		const btn = $('roomReady') as HTMLButtonElement
		btn.disabled = mine
		setText(btn, mine ? t('garage.room.waiting') : t('garage.room.readyKey'))
	}
}
