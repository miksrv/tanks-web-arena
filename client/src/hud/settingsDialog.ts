import type { GraphicsId } from '@game/config'
import { num, t } from '../i18n'
import { saveSettings, settings, type Volume } from '../settings'
import { $, createEl } from './dom'
import { Modal } from './modal'

/** The ways to draw the picture (`GRAPHICS`), with a line on what each means. */
const GRAPHICS_ITEMS: { id: GraphicsId; name: string; note: string }[] = [
	{ id: 'standard', name: t('garage.settings.standard'), note: t('garage.settings.standardNote') },
	{ id: 'light', name: t('garage.settings.light'), note: t('garage.settings.lightNote') },
]

/**
 * «Настройки» (Settings), the gear in the garage's top bar and a button on a battle's pause: a row for each setting, its name on the left and its value
 * on the right. The graphics are read once on start, so another choice reloads the page; the volumes are heard at
 * once. A new setting is a row here and a field in `settings.ts`.
 */
export class SettingsDialog {
	private readonly modal = new Modal('prefs')
	/** A volume's slider is moving (`settings` has the new value), and `done` once it is let go. */
	onVolume: ((kind: Volume, done: boolean) => void) | null = null

	/** `battle`: opened from the pause of a battle, which a reload would lose: the graphics are only shown there. */
	open(battle = false) {
		const body = $('prefsBody')
		body.innerHTML = ''
		this.graphicsRow(body, battle)
		this.volumeRow(body, 'music', t('garage.settings.music'))
		this.volumeRow(body, 'effects', t('garage.settings.effects'))
		this.modal.open()
	}

	/** A row: the setting's name, and the box its control goes into. */
	private row(body: HTMLElement, name: string): HTMLElement {
		const row = createEl('div', 'prow', body)
		createEl('span', 'pname', row).textContent = name
		return createEl('div', 'pvalue', row)
	}

	private graphicsRow(body: HTMLElement, battle: boolean) {
		const value = this.row(body, t('garage.settings.graphics'))
		const group = createEl('div', 'pseg', value)
		group.setAttribute('role', 'group')
		group.setAttribute('aria-label', t('garage.settings.graphics'))
		const note = createEl('p', 'pnote', value)
		const say = (id: GraphicsId) =>
			(note.textContent = battle
				? t('garage.settings.inGarage')
				: (GRAPHICS_ITEMS.find((i) => i.id === id)?.note ?? ''))
		say(settings.graphics)
		for (const { id, name } of GRAPHICS_ITEMS) {
			const on = id === settings.graphics
			const btn = createEl('button', on ? 'on' : '', group)
			btn.textContent = name
			btn.disabled = battle
			btn.setAttribute('aria-pressed', String(on))
			btn.onmouseenter = btn.onfocus = () => say(id)
			btn.onmouseleave = btn.onblur = () => say(settings.graphics)
			btn.onclick = () => {
				// With the storage blocked nothing would be left of the choice after the reload
				if (id !== settings.graphics && saveSettings({ graphics: id })) location.reload()
			}
		}
	}

	private volumeRow(body: HTMLElement, kind: Volume, name: string) {
		const value = this.row(body, name)
		const line = createEl('div', 'pslide', value)
		const slider = createEl('input', '', line)
		const shown = createEl('output', '', line)
		slider.type = 'range'
		slider.min = '0'
		slider.max = '100'
		slider.step = '5'
		slider.value = String(Math.round(settings[kind] * 100))
		slider.setAttribute('aria-label', name)
		const show = () => {
			shown.textContent = t('garage.settings.percent', { n: num(slider.valueAsNumber) })
			slider.style.setProperty('--at', `${slider.value}%`)
		}
		show()
		const set = (done: boolean) => {
			saveSettings({ [kind]: slider.valueAsNumber / 100 })
			show()
			this.onVolume?.(kind, done)
		}
		slider.oninput = () => set(false)
		slider.onchange = () => set(true)
	}
}
