import { $ } from './dom'
import { Modal } from './modal'

/**
 * «Вы уверены?» (Are you sure?): the one dialog that asks before something that cannot be taken back. A title, a
 * line saying what will happen, the button that does it and «Отмена» (Cancel).
 */
class Confirm {
	private readonly modal = new Modal('confirm')
	private onYes: (() => void) | null = null

	constructor() {
		$('confirmNo').onclick = () => this.modal.close()
		$('confirmYes').onclick = () => {
			this.modal.close()
			this.onYes?.()
		}
	}

	ask(title: string, text: string, yes: string, onYes: () => void) {
		$('confirmTitle').textContent = title
		$('confirmText').textContent = text
		$('confirmYes').textContent = yes
		this.onYes = onYes
		this.modal.open()
	}
}

let dialog: Confirm | null = null

/** Asks in the one dialog of the page: `onYes` runs if the player agrees. */
export function askConfirm(title: string, text: string, yes: string, onYes: () => void) {
	dialog ??= new Confirm()
	dialog.ask(title, text, yes, onYes)
}
