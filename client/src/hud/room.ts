import type { Tank } from '@game/tank/tank'
import type { RoomSnap } from '@game/protocol'
import { $, setHtml, setText, show } from './dom'

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/**
 * The room before a network battle, over the map the people already stand on: who is here, on which vehicle, who is
 * ready; «Готов» (Ready) and «Выйти» (Leave). The battle begins when everyone is ready, or a minute after the first
 * one was.
 */
export class RoomPanel {
	onReady: (() => void) | null = null
	onLeave: (() => void) | null = null
	isOpen = false

	constructor() {
		$('roomReady').onclick = () => this.onReady?.()
		$('roomLeave').onclick = () => this.onLeave?.()
	}

	/** `room`: the server's word on the room (null: there is none, the panel is hidden); `me`: the player's seat. */
	update(room: RoomSnap | null, tanks: readonly Tank[], me: number) {
		this.isOpen = room !== null
		show($('room'), this.isOpen, 'flex')
		if (!room) return
		const rows = room.people.map((seat) => {
			const t = tanks.at(seat)
			if (!t) return ''
			const ready = room.ready.includes(seat)
			const side = t.team === 0 ? 'ussr' : 'germany'
			return (
				`<li class="${ready ? 'ready' : ''}${seat === me ? ' me' : ''}"><i class="${side}"></i>` +
				`<b>${esc(t.name)}</b><span>${esc(t.def.name)}</span><em>${ready ? 'Готов' : 'Не готов'}</em></li>`
			)
		})
		setHtml($('roomList'), rows.join(''))
		const mine = room.ready.includes(me)
		setText(
			$('roomNote'),
			room.counting
				? `Бой начнётся через ${clock(room.left)} или когда все будут готовы`
				: 'Бой начнётся, когда все будут готовы. Первый готовый запускает отсчёт: 1 минута',
		)
		const btn = $('roomReady') as HTMLButtonElement
		btn.disabled = mine
		setText(btn, mine ? 'Ждём остальных' : 'Готов (Enter)')
	}
}
