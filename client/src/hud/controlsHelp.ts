import { offered, TANKS } from '@game/config'
import { t } from '../i18n'
import { $ } from './dom'
import { Modal } from './modal'

/** One line of the help: the keys as key caps, then what they do. */
interface HelpRow {
	keys: string[]
	text: string
}

/** A siege mortar can be taken (the Karl is hidden for now): only then does X do anything. */
const siegeOffered = () => Object.values(TANKS).some((d) => d.gun.siege && offered(d.id))

/** The keyboard's and the mouse's groups (built on use: the text is the player's language). */
const groups = (): { title: string; rows: HelpRow[] }[] => [
	{
		title: t('garage.help.groups.move'),
		rows: [
			{ keys: ['W', 'S'], text: t('garage.help.rows.throttle') },
			{ keys: ['A', 'D'], text: t('garage.help.rows.hull') },
			{ keys: [t('garage.help.keys.mouse')], text: t('garage.help.rows.aim') },
			{ keys: [t('garage.help.keys.lmb')], text: t('garage.help.rows.fire') },
			{ keys: [t('garage.help.keys.rmb')], text: t('garage.help.rows.look') },
			{ keys: ['Shift'], text: t('garage.help.rows.zoom') },
			{ keys: [t('garage.help.keys.wheel')], text: t('garage.help.rows.wheel') },
		],
	},
	{
		title: t('garage.help.groups.ammo'),
		rows: [
			{ keys: ['1', '2', '3'], text: t('garage.help.rows.shells') },
			{ keys: ['R'], text: t('garage.help.rows.repair') },
			{ keys: ['E'], text: t('garage.help.rows.medkit') },
			{ keys: ['F'], text: t('garage.help.rows.extinguisher') },
			...(siegeOffered() ? [{ keys: ['X'], text: t('garage.help.rows.setUp') }] : []),
		],
	},
	{
		title: t('garage.help.groups.ui'),
		rows: [
			{ keys: ['Q'], text: t('garage.help.rows.signals') },
			{ keys: ['Tab'], text: t('garage.help.rows.scores') },
			{ keys: ['H'], text: t('garage.help.rows.help') },
			{ keys: ['M'], text: t('garage.help.rows.sound') },
			{ keys: ['P'], text: t('garage.help.rows.fps') },
			{ keys: [t('garage.help.keys.space')], text: t('garage.help.rows.next') },
			{ keys: ['1–5', t('garage.help.keys.lmb')], text: t('garage.help.rows.spawn') },
			{ keys: ['Esc'], text: t('garage.help.rows.pause', { leave: t('page.hud.leave') }) },
		],
	},
]

/** A tablet's controls (`client/src/touch.ts`), shown before the keyboard's. */
const touchGroup = () => ({
	title: t('garage.help.groups.touch'),
	rows: [
		{ keys: [t('garage.help.keys.left')], text: t('garage.help.touchRows.stick') },
		{ keys: [t('garage.help.keys.right')], text: t('garage.help.touchRows.swipe') },
		{ keys: [t('garage.touch.fire')], text: t('garage.help.touchRows.fire') },
		{ keys: [t('garage.touch.zoom')], text: t('garage.help.touchRows.zoom') },
		{ keys: [t('garage.touch.signals')], text: t('garage.help.touchRows.signals') },
		{ keys: [t('garage.help.keys.shell'), t('garage.help.keys.consumable')], text: t('garage.help.touchRows.tap') },
		{ keys: [t('garage.touch.pause')], text: t('garage.help.touchRows.pause') },
	],
})

function rowHtml(r: HelpRow): string {
	const keys = r.keys.map((k) => `<kbd>${k}</kbd>`).join('')
	return `<div class="row"><span class="keys">${keys}</span><span>${r.text}</span></div>`
}

/**
 * The controls dialog: groups of rows (the first two on the left, the last one beside them), key caps on the left and the action on the right. Opened by the «?» button of
 * the garage and by H in battle; closed by H or as every modal is.
 */
export class ControlsHelp {
	private readonly modal = new Modal('help')

	/** `touch`: a tablet's controls come first. */
	constructor(touch: boolean) {
		const sections = (touch ? [touchGroup(), ...groups()] : groups()).map(
			(g) => `<section><h3>${g.title}</h3>${g.rows.map(rowHtml).join('')}</section>`,
		)
		$('helpBody').innerHTML = `<div class="groups">${sections.join('')}</div>`
		$('helpBtn').onclick = () => this.toggle()
	}

	toggle() {
		this.modal.toggle()
	}
}
