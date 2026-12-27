import { $, createEl } from './dom'
import { Modal } from './modal'

/** One card of the picker. */
export interface ChoiceItem {
	id: string
	name: string
	/** What it is, in a sentence: shown under the row for the card pointed at, or else the picked one. */
	note?: string
	/** The picture: markup (an image or an inline SVG). */
	art: string
}

/**
 * The garage's picker dialog (season, battle mode, weather): one row of cards with a picture and a name, and a line
 * under it that says what the card pointed at is. A click on a card picks it and closes the dialog; closing it as any
 * modal leaves the choice as it was.
 */
export class ChoiceDialog {
	private readonly modal = new Modal('choice')

	open(title: string, items: ChoiceItem[], current: string, onPick: (id: string) => void) {
		$('choiceTitle').textContent = title
		const body = $('choiceBody')
		body.innerHTML = ''
		// One row: five cards at full size, more of them smaller, two or three in a row of their own number everywhere
		const row = createEl('div', items.length > 5 ? 'cards small' : items.length < 4 ? 'cards few' : 'cards', body)
		row.style.setProperty('--cols', String(items.length))
		const note = createEl('p', 'note', body)
		const say = (item: ChoiceItem | undefined) => (note.textContent = item?.note ?? '')
		const picked = items.find((i) => i.id === current)
		say(picked)
		note.hidden = !items.some((i) => i.note)
		for (const item of items) {
			const card = createEl('button', item.id === current ? 'card on' : 'card', row)
			createEl('div', 'art', card).innerHTML = item.art
			createEl('b', '', card).textContent = item.name
			card.onmouseenter = card.onfocus = () => say(item)
			card.onmouseleave = card.onblur = () => say(picked)
			card.onclick = () => {
				onPick(item.id)
				this.modal.close()
			}
		}
		this.modal.open()
	}
}
