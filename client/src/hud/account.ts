import { lang, t } from '../i18n'
import { api, type Account, type AccountAnswer } from '../net/api'
import { $, escape } from './dom'
import { Modal } from './modal'

/** An account's limits: the same as the API's (`api/app/Config/Game.php`), which checks them again. */
const NAME = { min: 3, max: 20, chars: /^[A-Za-z\p{Script=Cyrillic}0-9_-]+$/u }
const PASSWORD = { min: 6, max: 72 }
const EMAIL = { max: 254, shape: /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/ }

/** What the player is told for each of the API's refusals, and for what the form finds itself. */
const REFUSAL: Record<string, () => string> = {
	'no name': () => t('profile.refusal.noName'),
	'short name': () => t('profile.refusal.shortName', { min: NAME.min }),
	'long name': () => t('profile.refusal.longName', { max: NAME.max }),
	'bad name': () => t('profile.refusal.badName'),
	'reserved name': () => t('profile.refusal.reservedName'),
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
	'too soon': () => t('profile.refusal.tooSoon'),
	banned: () => t('profile.refusal.banned'),
	registered: () => t('profile.refusal.registered'),
	guest: () => t('profile.refusal.guest'),
	'': () => t('profile.refusal.noAnswer'),
}

/** The field an API's refusal is about. */
const FIELD_OF: Record<string, string> = {
	'bad name': 'name',
	'reserved name': 'name',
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

type Tab = 'register' | 'signIn'

const date = (unix: number) => new Date(unix * 1000).toLocaleDateString(lang)

/**
 * The player's account: who they are, and the forms. A guest registers or signs in, in the dialog of the account
 * button («Войти», Sign in); a registered player changes their name in the game, email and password, or signs out,
 * beside their own page (`/player/<name>`). Playing never needs an account; registering gives the battles played
 * in this browser a name and a password, so they are not lost with the browser and can be played on from another one.
 *
 * A registered player has two names: the one they sign in with, which is also their page's address (`/player/<name>`)
 * and never changes, and the name in the game, which others see and which may be changed once in a while.
 */
export class AccountPanel {
	/** The player changed (signed in, signed out): their records must be loaded anew. */
	onChange: (() => void) | null = null
	/** Who the player is now (an account, or null for a guest), whenever it changes. */
	onAccount: ((account: Account | null) => void) | null = null
	/** A guest has just signed in or registered: their own page opens. */
	onSignedIn: (() => void) | null = null
	/** «Вход» (Sign in): a guest registers or signs in here. */
	private readonly dialog = new Modal('account')
	/** null: a guest; undefined: not known yet (the API has not answered). */
	private known: Account | null | undefined = undefined
	private tab: Tab = 'signIn'
	private busy = false

	constructor() {
		// The forms: a guest's in the dialog, a registered player's beside their own page
		for (const box of [$('signInBody'), $('settingsBody')]) {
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

	/** The registered player's account; null for a guest or while unknown. */
	get account(): Account | null {
		return this.known ?? null
	}

	get registered(): boolean {
		return !!this.known
	}

	/** The account button of a guest: the dialog to register or sign in. */
	openDialog() {
		this.renderGuest()
		this.dialog.open()
		this.focusFirst()
	}

	/** A registered player's settings, beside their own page. */
	renderSettings() {
		if (this.known) $('settingsBody').innerHTML = this.settingsHtml(this.known)
	}

	/** A page that shows the account opens: who the player is is asked again (the name may have changed elsewhere). */
	refresh() {
		void this.load(1)
	}

	/** Ask the API who the player is (a few times at start: the page is busy building the world then). */
	/** Raised when who the player is changes here: an answer asked for before it is dropped. */
	private asked = 0

	private async load(tries = 3) {
		const asked = this.asked
		const account = await api.account()
		if (asked !== this.asked) return // signed in or out meanwhile: the answer is of who the player was
		if (account === undefined) {
			if (tries > 1) setTimeout(() => void this.load(tries - 1), 3000)
			return
		}
		this.set(account)
	}

	private set(account: Account | null) {
		const changed = JSON.stringify(account) !== JSON.stringify(this.known)
		this.known = account
		$('accountName').textContent = account ? account.displayName : t('profile.account.signIn')
		$('accountBtn').classList.toggle('guest', !account)
		$('accountBtn').title = account ? t('profile.account.profile') : t('profile.account.signInTitle')
		if (!changed || this.busy) return
		this.onAccount?.(account)
	}

	private renderGuest() {
		$('signInBody').innerHTML = this.guestHtml()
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
			(reg ? `<small class="hint">${t('profile.account.nameHint')}</small>` : '') +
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

	/** A registered player's settings: the name in the game, the email and password (one form), signing out. */
	private settingsHtml(a: Account): string {
		const locked = a.renameAt > Date.now() / 1000
		const renameNote = locked
			? t('profile.account.renameAt', { date: date(a.renameAt) })
			: t('profile.account.renameNote', { days: RENAME_DAYS })
		return (
			`<section class="gpanel"><h2>${t('profile.account.settings')}</h2>` +
			`<form data-form="update" novalidate>` +
			field(t('profile.account.displayName'), 'displayName', 'text', 'nickname', a.displayName, 20, locked) +
			`<small class="hint">${renameNote}</small>` +
			`<small class="hint">${t('profile.account.login', { name: escape(a.name) })}</small>` +
			field(t('profile.account.email'), 'email', 'email', 'email', a.email, 254) +
			field(t('profile.account.newPassword'), 'password', 'password', 'new-password', '', 72) +
			field(t('profile.account.currentPassword'), 'current', 'password', 'current-password', '', 72) +
			`<small class="hint">${t('profile.account.currentHint')}</small>` +
			`<p class="error"></p>` +
			`<button class="btn" type="submit">${t('profile.account.save')}</button>` +
			`</form></section>` +
			`<section class="gpanel"><h2>${t('profile.account.signOutHeading')}</h2>` +
			`<p class="note">${t('profile.account.signOutNote')}</p>` +
			`<div class="row"><button type="button" class="btn ghost" data-act="signOut">${t('profile.account.signOut')}</button></div>` +
			`</section>`
		)
	}

	/** What the settings form changes: only what differs from the account (the password needed for email or password). */
	private changes(value: (name: string) => string) {
		const a = this.known
		const name = value('displayName')
		const renamed = !!a && a.renameAt <= Date.now() / 1000 && name !== a.displayName
		const email = value('email')
		const password = value('password')
		const secret = !!a && (email !== a.email || password !== '')
		return {
			renamed,
			secret,
			body: {
				...(renamed ? { displayName: name } : {}),
				...(secret ? { current: value('current') } : {}),
				...(a && email !== a.email ? { email } : {}),
				...(password ? { password } : {}),
			},
		}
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
					: this.updateChecks(value)
		for (const [field, problem] of checks) if (problem) return [field, problem]
		return null
	}

	private updateChecks(value: (name: string) => string): [string, string | null][] {
		const { renamed, secret } = this.changes(value)
		return [
			['displayName', renamed ? nameProblem(value('displayName')) : null],
			['email', emailProblem(value('email'))],
			['password', value('password') ? passwordProblem(value('password')) : null],
			['current', !secret || value('current') ? null : 'no current'],
		]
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
		const answer = await send(kind, value, this.changes(value).body)
		this.busy = false
		this.asked++
		if (button) button.disabled = false
		if ('error' in answer) {
			if (error) error.textContent = say(answer.error)
			const field = kind === 'update' && answer.error.includes('name') ? 'displayName' : FIELD_OF[answer.error]
			if (field) input(field)?.classList.add('bad')
			if (answer.error === 'too soon') void this.load(1)
			return
		}
		this.set(answer.account)
		if (kind === 'signIn') this.onChange?.()
		if (kind === 'update') {
			this.renderSettings()
			this.flash(t('profile.account.saved'))
			return
		}
		// In: the dialog gives way to the player's statistics
		this.dialog.close()
		this.onSignedIn?.()
	}

	private async signOut() {
		if (this.busy) return
		this.busy = true
		await api.signOut()
		this.busy = false
		this.asked++
		this.tab = 'signIn'
		this.set(null)
		this.onChange?.()
	}

	/** One line of good news under the settings' heading. */
	private flash(text: string) {
		$('settingsBody')
			.querySelector('section > h2')
			?.insertAdjacentHTML('afterend', `<p class="done">${escape(text)}</p>`)
	}
}

/** Send the form `kind` with its values (`update`: the account's changes). */
function send(kind: string | undefined, value: (name: string) => string, update: object): Promise<AccountAnswer> {
	if (kind === 'register') return api.register(value('name'), value('password'), value('email'))
	if (kind === 'signIn') return api.signIn(value('name'), value('password'))
	return api.updateAccount(update)
}

/** How often the name in the game may be changed, days (the API's `Config\Game::$displayNameEvery`, which checks it). */
const RENAME_DAYS = 30

/** A labelled input; `locked`: shown, not to be changed now. */
function field(label: string, name: string, type: string, auto: string, value: string, max: number, locked = false) {
	return (
		`<label class="field"><span>${label}</span>` +
		`<input name="${name}" type="${type}" autocomplete="${auto}" maxlength="${max}" value="${escape(value)}" ` +
		`spellcheck="false" autocapitalize="off"${locked ? ' disabled' : ''}></label>`
	)
}
