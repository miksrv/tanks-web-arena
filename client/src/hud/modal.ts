import { $ } from './dom'

/** The open modals, the last one on top: Esc closes only that one. */
const stack: Modal[] = []
let escBound = false

/**
 * One modal of the garage or the battle: a dimmed backdrop over the screen with a sheet in the middle, a title and a
 * cross. Its markup is `.modal > .sheet > .modal-x + h2 + body` in index.html (see docs/design-system.md). The cross,
 * a click on the backdrop and Esc close it.
 */
export class Modal {
	readonly el: HTMLElement
	/** What had the focus before it opened: it gets it back on close. */
	private opener: HTMLElement | null = null
	/** The press began on the backdrop (a drag out of the sheet that ends there is no click on it). */
	private downOnBackdrop = false

	constructor(id: string) {
		this.el = $(id)
		const cross = this.el.querySelector<HTMLElement>('.modal-x')
		if (cross) cross.onclick = () => this.close()
		this.el.addEventListener('mousedown', (e) => (this.downOnBackdrop = e.target === this.el))
		this.el.addEventListener('click', (e) => {
			if (e.target === this.el && this.downOnBackdrop) this.close()
		})
		if (!escBound) {
			escBound = true
			window.addEventListener('keydown', (e) => {
				if (e.code === 'Escape') stack.at(-1)?.close()
			})
		}
	}

	/** Any modal is open: the screen under it must not take the keys. */
	static anyOpen(): boolean {
		return stack.length > 0
	}

	get isOpen() {
		return stack.includes(this)
	}

	/** Every open modal closes (a battle begins). */
	static closeAll() {
		for (const m of [...stack].reverse()) m.close()
	}

	open() {
		if (this.isOpen) return
		this.el.classList.add('on')
		stack.push(this)
		// The focus goes into the sheet: Enter or Space must not press the button under the backdrop again
		this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
		const sheet = this.el.querySelector<HTMLElement>('.sheet')
		if (sheet) {
			sheet.tabIndex = -1
			sheet.focus({ preventScroll: true })
		}
	}

	close() {
		const i = stack.indexOf(this)
		if (i < 0) return
		stack.splice(i, 1)
		this.el.classList.remove('on')
		if (this.el.contains(document.activeElement)) this.opener?.focus({ preventScroll: true })
		this.opener = null
	}

	toggle() {
		if (this.isOpen) this.close()
		else this.open()
	}
}
