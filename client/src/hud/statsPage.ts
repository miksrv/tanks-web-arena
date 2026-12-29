import { restoreAll, type Records } from '../records'
import { lang, t } from '../i18n'
import { api, type PlayerCard } from '../net/api'
import { playerLink, type Route } from '../router'
import { AccountPanel } from './account'
import { rankHtml, StatsView } from './careerStats'
import { $, escape } from './dom'
import { Modal } from './modal'

/**
 * The picture on a player's card until players have their own: a tanker in a padded helmet, head and shoulders, in a
 * ring (a 64 × 64 box, drawn here).
 */
const AVATAR =
	'<svg class="avatar" viewBox="0 0 64 64" aria-hidden="true"><circle class="ring" cx="32" cy="32" r="30.5"/>' +
	// The helmet with its pads and ear flaps, then the shoulders
	'<path d="M32,10C23,10 18,16 18,25V33C18,36 19.5,38 21.5,38.5V27H42.5V38.5C44.5,38 46,36 46,33V25C46,16 41,10 32,10Z' +
	'M27,11.5h2v12h-2ZM35,11.5h2v12h-2Z' +
	'M12.5,55C14,50 19.5,47.5 25.5,46.5L32,51L38.5,46.5C44.5,47.5 50,50 51.5,55A30,30 0 0 1 12.5,55Z"/>' +
	'<path class="face" d="M22.5,28H41.5V35C41.5,41 37.5,45.5 32,45.5C26.5,45.5 22.5,41 22.5,35Z"/></svg>'

/** The pages over the garage (each has its own address: `client/src/router.ts`). */
type PageRoute = Exclude<Route, { page: 'garage' }>

/**
 * The pages over the garage, one frame with the garage's top bar over it:
 *
 * - a registered player's page (`/player/<name>`): their name, since when, and their battle history, anyone's to see.
 *   The player's own (signed in) has their account beside it instead: the name in the game, the link to share, the
 *   email and password, signing out;
 * - a guest's statistics: the same history, without an address of its own (a guest has no page);
 * - «Страница не найдена» (Page not found): any other address, or a player nobody is.
 *
 * The first two are the API's: offline (the installed game keeps only what playing needs, never a player's page)
 * each is «Нет подключения» (No connection) instead. (The summary of a battle just fought is a screen of its own:
 * `debrief.ts`.)
 */
export class StatsPage {
	/** The page was opened or closed: the garage under it rests while it is covered. */
	onShow: ((on: boolean) => void) | null = null
	/** The page's «В меню» (To menu) or Esc. */
	onBack: (() => void) | null = null
	/** The player's own page is to open (they have just signed in or registered). */
	onMine: (() => void) | null = null
	readonly account = new AccountPanel()
	private readonly stats = new StatsView($('career'))
	/** The player's own history (shared with the garage, refilled in place). */
	private own: Records = {}
	private route: PageRoute | null = null
	/** Each question for another player's page: an answer to an older one is dropped. */
	private asking = 0

	constructor() {
		$('statsBack').onclick = () => this.onBack?.()
		// Before the modals' own Esc (capture): Esc that closes a modal over the page leaves the page open
		window.addEventListener(
			'keydown',
			(e) => {
				if (e.code === 'Escape' && this.isOpen && !Modal.anyOpen()) this.onBack?.()
			},
			true,
		)
		$('statsPage').addEventListener('click', (e) => {
			const el = (e.target as HTMLElement).closest<HTMLElement>('[data-go]')
			if (!el) return
			const go = el.dataset.go
			if (go === 'copy') void this.copyLink(el.dataset.name ?? '')
			else if (go === 'garage') this.onBack?.()
		})
		// Who the player is changed (signed in, out, renamed): the page shown is laid out anew
		this.account.onAccount = () => {
			if (this.route) this.show(this.route)
		}
		this.account.onSignedIn = () => this.onMine?.()
		// The connection lost or back: the page shown is laid out anew
		const again = () => {
			if (this.route) this.show(this.route)
		}
		window.addEventListener('online', again)
		window.addEventListener('offline', again)
	}

	set records(records: Records) {
		this.own = records
	}

	get isOpen() {
		return $('statsPage').classList.contains('on')
	}

	/**
	 * Open `route`; `tankId`: the vehicle the history opens on; `toVehicle`: the page opens at the vehicles, on that
	 * one (it was asked for from the vehicle's own record), not at its top.
	 */
	open(route: PageRoute, tankId = '', toVehicle = false) {
		const again = this.isOpen && JSON.stringify(route) === JSON.stringify(this.route)
		this.route = route
		this.show(route, tankId)
		if (!this.isOpen) {
			$('statsPage').classList.add('on')
			this.onShow?.(true)
		}
		if (!again) $('statsScroll').scrollTop = 0
		const vehicles = toVehicle ? $('career').querySelector<HTMLElement>('.vehicles') : null
		if (vehicles) {
			const scroll = $('statsScroll')
			const gap = 12
			scroll.scrollTop += vehicles.getBoundingClientRect().top - scroll.getBoundingClientRect().top - gap
		}
		this.account.refresh()
	}

	close() {
		this.route = null
		this.asking++
		this.stats.stop()
		if (!this.isOpen) return
		$('statsPage').classList.remove('on')
		this.onShow?.(false)
	}

	/** The player's battle history changed. */
	refresh() {
		if (!this.showsOwn()) return
		this.stats.render()
		this.rankOnCard()
	}

	/** The page shows the player's own history (a guest's statistics, or one's own `/player/<name>`). */
	private showsOwn(): boolean {
		const me = this.account.account
		const r = this.route
		return r?.page === 'stats' || (r?.page === 'player' && !!me && me.name.toLowerCase() === r.name.toLowerCase())
	}

	/**
	 * Lay out the page of `route`; `tankId`: the vehicle the history opens on (none: laid out again, when who the
	 * player is or the connection changes, the vehicle picked stays).
	 */
	private show(route: PageRoute, tankId?: string) {
		const me = this.account.account
		this.asking++
		$('statsPage').classList.remove('lost')
		if (route.page !== 'notFound' && !navigator.onLine) return this.offline()
		if (this.showsOwn()) {
			this.parts(true)
			this.stats.records = this.own
			if (me) {
				this.title(me.displayName, t('page.playerNote'))
				this.side(me, true)
			} else {
				this.title(t('page.stats'), t('page.statsNote'))
				this.side(null)
			}
			if (tankId === undefined) this.stats.render()
			else this.stats.select(tankId)
		} else if (route.page === 'player') void this.player(route.name)
		else this.lost()
	}

	/** Which of the page's parts is shown: a history, or «not found» (and «no connection»). */
	private parts(history: boolean) {
		$('career').hidden = !history
		$('notFound').hidden = history
	}

	private title(title: string, note: string) {
		$('pageTitle').textContent = title
		$('pageNote').textContent = note
	}

	/** Another player's page: asked of the API, anyone may see it. */
	private async player(name: string) {
		const asked = this.asking
		this.parts(true)
		this.title(name, t('page.playerNote'))
		this.side(null)
		$('career').innerHTML = `<section class="gpanel"><p class="none">${t('page.loading')}</p></section>`
		const page = await api.player(name)
		if (asked !== this.asking) return
		if (page === null) return this.lost()
		if (page === undefined) return this.offline()
		this.title(page.player.displayName, t('page.playerNote'))
		this.stats.records = restoreAll(page.records)
		this.side(page.player, false)
		this.stats.select('')
	}

	/**
	 * The column beside the history: a registered player's name and since when; on one's own page their account too
	 * (`own`). null: none, the history takes the page's width. The card carries the rank of the history shown
	 * (`this.stats.records`, set before this), which then has no rank panel of its own.
	 */
	private side(player: PlayerCard | null, own = false) {
		$('pside').hidden = !player
		$('settingsBody').hidden = !own
		$('statsPage').classList.toggle('solo', !player)
		this.stats.rank = !player
		if (!player) return
		const since = new Date(player.registeredAt * 1000).toLocaleDateString(lang)
		$('playerCard').innerHTML =
			`<div class="pwho">${AVATAR}<div><h2>${escape(player.displayName)}</h2>` +
			`<p class="since">${t('profile.account.since', { date: since })}</p></div></div>` +
			`<div class="rank"></div>` +
			(own
				? `<div class="row"><button type="button" class="btn" data-go="copy" data-name="${escape(player.name)}">${t('profile.card.copy')}</button></div>`
				: '')
		this.rankOnCard()
		if (own) this.account.renderSettings()
	}

	/** The rank on the player's card, by the history shown. */
	private rankOnCard() {
		const box = $('playerCard').querySelector('.rank')
		if (box) box.innerHTML = rankHtml(Object.values(this.stats.records), false)
	}

	/** «Страница не найдена» (Page not found): one for any address, the whole screen, a way back and nothing else. */
	private lost() {
		this.parts(false)
		this.side(null)
		$('statsPage').classList.add('lost')
		$('notFound').classList.remove('gpanel')
		$('notFound').innerHTML =
			`<div class="code">404</div>` +
			`<h2>${t('page.notFound.title')}</h2>` +
			`<p>${t('page.notFound.text')}</p>` +
			`<button type="button" class="btn" data-go="garage">${t('page.notFound.back')}</button>`
	}

	/** «Нет подключения» (No connection): the API's pages are not kept for offline. */
	private offline() {
		this.parts(false)
		this.side(null)
		$('notFound').classList.add('gpanel')
		this.title(t('page.offline.title'), t('page.offline.note'))
		$('notFound').innerHTML =
			`<svg class="sign" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 18.5a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2ZM2.3 3.7 3.7 2.3l18 18-1.4 1.4-6.1-6.1a4.6 4.6 0 0 0-5.6.9L7.2 15a7.4 7.4 0 0 1 4.2-2.1L8.6 10a10.4 10.4 0 0 0-3.7 2.3L3.5 10.9A12.4 12.4 0 0 1 7 8.4L4.7 6.1A15.4 15.4 0 0 0 1.4 8.5L0 7.1a17.4 17.4 0 0 1 3.3-2.4Zm9.7 2.3c4.4 0 8.5 1.7 11.6 4.6l-1.4 1.4a14.6 14.6 0 0 0-7.4-3.7Zm0 4.4c2.6 0 5.2 1 7.1 2.8l-1.4 1.4a8.2 8.2 0 0 0-2.4-1.5Z"/></svg>` +
			`<h2>${t('page.offline.title')}</h2>` +
			`<p>${t('page.offline.text')}</p>` +
			`<button type="button" class="btn" data-go="garage">${t('page.notFound.back')}</button>`
	}

	private async copyLink(name: string) {
		const link = playerLink(name)
		try {
			await navigator.clipboard.writeText(link)
		} catch {
			window.prompt('', link) // no clipboard (an old browser, a page not over https): the link to copy by hand
			return
		}
		const box = $('playerCard')
		box.querySelector('.done')?.remove()
		box.insertAdjacentHTML('beforeend', `<p class="done">${t('profile.card.copied')}</p>`)
	}
}
