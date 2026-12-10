import type { Records } from '../app/records'
import { lang, t } from '../i18n'
import { api, type Account, type AccountAnswer } from '../net/api'
import { $ } from './dom'
import { Modal } from './modal'
import { StatsView } from './statsDialog'

/** An account's limits: the same as the API's (`api/app/Config/Game.php`), which checks them again. */
const NAME = { min: 3, max: 20, chars: /^[\p{L}\p{N}_-]+$/u }
const PASSWORD = { min: 6, max: 72 }
const EMAIL = { max: 254, shape: /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/ }

/** What the player is told for each of the API's refusals, and for what the form finds itself. */
const REFUSAL: Record<string, () => string> = {
	'no name': () => t('profile.refusal.noName'),
	'short name': () => t('profile.refusal.shortName', { min: NAME.min }),
	'long name': () => t('profile.refusal.longName', { max: NAME.max }),
	'bad name': () => t('profile.refusal.badName'),
	'no password': () => t('profile.refusal.noPassword'),
	'short password': () => t('profile.refusal.shortPassword', { min: PASSWORD.min }),
	'bad password': () => t('profile.refusal.badPassword', { min: PASSWORD.min, max: PASSWORD.max }),
	'bad email': () => t('profile.refusal.badEmail'),
	'no current': () => t('profile.refusal.noCurrent'),
	server: () => t('profile.refusal.server'),
	'name taken': () => t('profile.refusal.nameTaken'),
	'email taken': () => t('profile.refusal.emailTaken'),
	'wrong name or password': () => t('profile.refusal.wrongNameOrPassword'),
	'wrong password': () => t('profile.refusal.wrongPassword'),
	'too many': () => t('profile.refusal.tooMany'),
	banned: () => t('profile.refusal.banned'),
	registered: () => t('profile.refusal.registered'),
	guest: () => t('profile.refusal.guest'),
	'': () => t('profile.refusal.noAnswer'),
}

/** The field an API's refusal is about. */
const FIELD_OF: Record<string, string> = {
	'bad name': 'name',
	'name taken': 'name',
	'bad password': 'password',
	'bad email': 'email',
	'email taken': 'email',
	'wrong password': 'current',
}

const say = (error: string) => (Object.hasOwn(REFUSAL, error) ? REFUSAL[error]() : t('profile.refusal.other'))

/** The byte length the API counts a password's limit in (bcrypt reads 72 bytes). */
const bytes = (s: string) => new TextEncoder().encode(s).length

function nameProblem(name: string): string | null {
	const length = [...name].length
	if (!length) return 'no name'
	if (length < NAME.min) return 'short name'
	if (length > NAME.max) return 'long name'
	return NAME.chars.test(name) ? null : 'bad name'
}

function passwordProblem(password: string): string | null {
	if (!password) return 'no password'
	if ([...password].length < PASSWORD.min) return 'short password'
	return bytes(password) > PASSWORD.max ? 'bad password' : null
}

function emailProblem(email: string): string | null {
	return email === '' || (email.length <= EMAIL.max && EMAIL.shape.test(email)) ? null : 'bad email'
}

const escape = (s: string) =>
	s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c)

type Tab = 'register' | 'signIn'

/**
 * The player's account. A guest's account button («Войти», Sign in) opens a dialog to register or sign in; a
 * registered player's (their name) opens «Профиль» (Profile), a page over the garage with the account first and the
 * battle history (the same view as the statistics dialog) beside it. Playing never needs an account; registering gives the battles played in this browser a name and a
 * password, so they are not lost with the browser and can be played on from another one.
 */
export class ProfilePage {
	/** The player changed (signed in, signed out): their records must be loaded anew. */
	onChange: (() => void) | null = null
	/** The page was opened or closed: the garage under it rests while it is covered. */
	onShow: ((on: boolean) => void) | null = null
	private readonly stats = new StatsView($('profileStats'))
	/** «Вход» (Sign in): a guest registers or signs in here. */
	private readonly dialog = new Modal('account')
	/** The vehicle the page's history opens on. */
	private tankId = ''
	/** null: a guest; undefined: not known yet (the API has not answered). */
	private account: Account | null | undefined = undefined
	private tab: Tab = 'signIn'
	private busy = false

	constructor() {
		$('profileBack').onclick = () => this.close()
		// Before the modals' own Esc (capture): Esc that closes a modal over the page leaves the page open
		window.addEventListener(
			'keydown',
			(e) => {
				if (e.code === 'Escape' && this.isOpen && !Modal.anyOpen()) this.close()
			},
			true,
		)
		// The forms: a guest's in the dialog, a registered player's on the page
		for (const box of [$('signInBody'), $('accountBody')]) {
			box.addEventListener('submit', (e) => {
				e.preventDefault()
				void this.submit(e.target as HTMLFormElement)
			})
			// Enter in a field is the form's button («Войти», «Зарегистрироваться», «Сохранить»), whatever the browser
			// would make of it, and the garage under the dialog does not see it
			box.addEventListener('keydown', (e) => {
				if ((e.code !== 'Enter' && e.code !== 'NumpadEnter') || !(e.target instanceof HTMLInputElement)) return
				e.preventDefault()
				e.stopPropagation()
				const form = e.target.form
				if (form) void this.submit(form)
			})
			box.addEventListener('click', (e) => {
				const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')
				if (!el) return
				const act = el.dataset.act
				if (act === 'register' || act === 'signIn') {
					this.tab = act
					this.renderGuest()
					this.focusFirst()
				} else if (act === 'signOut') void this.signOut()
			})
		}
		void this.load()
	}

	/** The player's battle history (shared with the garage, refilled in place). */
	set records(records: Records) {
		this.stats.records = records
	}

	get isOpen() {
		return $('profile').classList.contains('on')
	}

	/**
	 * The account button: a registered player's page, on the history of `tankId` (or of the most played vehicle); for
	 * a guest, the dialog to register or sign in (a guest has no page: their history is in the statistics dialog).
	 */
	open(tankId: string) {
		this.tankId = tankId
		if (this.account) this.openPage()
		else {
			this.renderGuest()
			this.dialog.open()
			this.focusFirst()
		}
		// The name may have changed in another browser; a guest of a page started offline may have an account now
		void this.load(1)
	}

	private openPage() {
		if (!this.account) return
		this.renderAccount(this.account)
		this.stats.select(this.tankId)
		$('profile').classList.add('on')
		$('profile').scrollTop = 0
		this.onShow?.(true)
	}

	close() {
		if (!this.isOpen) return
		$('profile').classList.remove('on')
		this.onShow?.(false)
	}

	/** The battle history changed. */
	refresh() {
		if (this.isOpen) this.stats.render()
	}

	/** Ask the API who the player is (a few times at start: the page is busy building the world then). */
	private async load(tries = 3) {
		const account = await api.account()
		if (account === undefined) {
			if (tries > 1) setTimeout(() => void this.load(tries - 1), 3000)
			return
		}
		this.set(account)
	}

	private set(account: Account | null) {
		const changed = JSON.stringify(account) !== JSON.stringify(this.account)
		this.account = account
		$('accountName').textContent = account ? account.name : t('profile.account.signIn')
		$('accountBtn').classList.toggle('guest', !account)
		$('accountBtn').title = account ? t('profile.account.profile') : t('profile.account.signInTitle')
		if (!changed || this.busy) return
		// Signed out elsewhere (a new password): the page is a registered player's only
		if (!account) this.close()
		else if (this.isOpen) this.renderAccount(account)
	}

	private renderGuest() {
		$('signInBody').innerHTML = this.guestHtml()
	}

	private renderAccount(a: Account) {
		$('accountBody').innerHTML = `<h2>${t('profile.account.heading')}</h2>` + this.profileHtml(a)
	}

	private focusFirst() {
		$('signInBody').querySelector<HTMLInputElement>('input')?.focus()
	}

	private guestHtml(): string {
		const reg = this.tab === 'register'
		const tabs =
			`<div class="tabs">` +
			`<button type="button" data-act="signIn" class="${reg ? '' : 'on'}">${t('profile.account.signInTab')}</button>` +
			`<button type="button" data-act="register" class="${reg ? 'on' : ''}">${t('profile.account.registerTab')}</button></div>`
		const note = reg ? t('profile.account.registerNote') : t('profile.account.signInNote')
		return (
			tabs +
			`<p class="note">${note}</p>` +
			`<form data-form="${this.tab}" novalidate>` +
			field(t('profile.account.name'), 'name', 'text', reg ? 'new-username' : 'username', '', 20) +
			field(
				t('profile.account.password'),
				'password',
				'password',
				reg ? 'new-password' : 'current-password',
				'',
				72,
			) +
			(reg ? field(t('profile.account.emailOptional'), 'email', 'email', 'email', '', 254) : '') +
			(reg ? `<small class="hint">${t('profile.account.emailHint')}</small>` : '') +
			`<p class="error"></p>` +
			`<button class="btn" type="submit">${reg ? t('profile.account.register') : t('profile.account.signIn')}</button>` +
			`</form>`
		)
	}

	private profileHtml(a: Account): string {
		const since = new Date(a.registeredAt * 1000).toLocaleDateString(lang)
		return (
			`<div class="who"><b>${escape(a.name)}</b><span>${t('profile.account.since', { date: since })}</span></div>` +
			`<h3>${t('profile.account.settings')}</h3>` +
			`<form data-form="update" novalidate>` +
			field(t('profile.account.email'), 'email', 'email', 'email', a.email, 254) +
			field(t('profile.account.newPassword'), 'password', 'password', 'new-password', '', 72) +
			field(t('profile.account.currentPassword'), 'current', 'password', 'current-password', '', 72) +
			`<p class="error"></p>` +
			`<button class="btn" type="submit">${t('profile.account.save')}</button>` +
			`</form>` +
			`<h3>${t('profile.account.signOutHeading')}</h3>` +
			`<p class="note">${t('profile.account.signOutNote')}</p>` +
			`<div class="row"><button type="button" class="btn ghost" data-act="signOut">${t('profile.account.signOut')}</button></div>`
		)
	}

	/**
	 * What is wrong with the form before it is sent: [the field, the problem], or null. The API checks the same again;
	 * signing in checks only that something is typed (an old account may predate a rule).
	 */
	private problem(kind: string | undefined, value: (name: string) => string): [string, string] | null {
		const checks: [string, string | null][] =
			kind === 'register'
				? [
						['name', nameProblem(value('name'))],
						['password', passwordProblem(value('password'))],
						['email', emailProblem(value('email'))],
					]
				: kind === 'signIn'
					? [
							['name', value('name') ? null : 'no name'],
							['password', value('password') ? null : 'no password'],
						]
					: [
							['email', emailProblem(value('email'))],
							['password', value('password') ? passwordProblem(value('password')) : null],
							['current', value('current') ? null : 'no current'],
						]
		for (const [field, problem] of checks) if (problem) return [field, problem]
		return null
	}

	private async submit(form: HTMLFormElement) {
		if (this.busy) return
		const input = (name: string) => form.querySelector<HTMLInputElement>(`[name="${name}"]`)
		const value = (name: string) => {
			const v = input(name)?.value ?? ''
			return name === 'password' || name === 'current' ? v : v.trim()
		}
		const error = form.querySelector<HTMLElement>('.error')
		const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')
		const kind = form.dataset.form
		for (const el of form.querySelectorAll('input')) el.classList.remove('bad')
		const problem = this.problem(kind, value)
		if (problem) {
			if (error) error.textContent = say(problem[1])
			input(problem[0])?.classList.add('bad')
			input(problem[0])?.focus()
			return
		}
		this.busy = true
		if (button) button.disabled = true
		if (error) error.textContent = ''
		let answer: AccountAnswer
		if (kind === 'register') answer = await api.register(value('name'), value('password'), value('email'))
		else if (kind === 'signIn') answer = await api.signIn(value('name'), value('password'))
		else {
			const password = value('password')
			answer = await api.updateAccount(value('current'), {
				email: value('email'),
				...(password ? { password } : {}),
			})
		}
		this.busy = false
		if (button) button.disabled = false
		if ('error' in answer) {
			if (error) error.textContent = say(answer.error)
			const field = FIELD_OF[answer.error]
			if (field) input(field)?.classList.add('bad')
			return
		}
		this.set(answer.account)
		if (kind === 'signIn') this.onChange?.()
		if (kind === 'update') {
			this.renderAccount(answer.account)
			this.flash(t('profile.account.saved'))
			return
		}
		// In: the dialog gives way to the player's page
		this.dialog.close()
		this.openPage()
		this.flash(
			kind === 'register'
				? t('profile.account.registered')
				: t('profile.account.signedIn', { name: answer.account.name }),
		)
	}

	private async signOut() {
		if (this.busy) return
		this.busy = true
		await api.signOut()
		this.busy = false
		this.tab = 'signIn'
		this.set(null)
		this.close()
		this.onChange?.()
	}

	/** One line of good news at the top of the account panel. */
	private flash(text: string) {
		$('accountBody')
			.querySelector('h2')
			?.insertAdjacentHTML('afterend', `<p class="done">${escape(text)}</p>`)
	}
}

function field(label: string, name: string, type: string, auto: string, value: string, max: number): string {
	return (
		`<label class="field"><span>${label}</span>` +
		`<input name="${name}" type="${type}" autocomplete="${auto}" maxlength="${max}" value="${escape(value)}" ` +
		`spellcheck="false" autocapitalize="off"></label>`
	)
}
