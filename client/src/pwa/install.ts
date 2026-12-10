// The game as an installed app (PWA): its service worker (`sw.ts`) and the garage's «Установить» (Install) button.
// The manifest is client/public/manifest.webmanifest.

/** Chrome's and Edge's offer to install the site (not in the DOM library: not a standard yet). */
interface InstallPrompt extends Event {
	prompt(): Promise<void>
	readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/** The game runs as an installed app: its own window or the whole screen, no browser bars. */
export function installed(): boolean {
	const nav = navigator as Navigator & { standalone?: boolean } // iOS Safari's own flag
	return matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || nav.standalone === true
}

/** Registers the service worker: only in the production build (the dev server's files change on every save). */
export function registerServiceWorker() {
	if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
	navigator.serviceWorker.register('/sw.js').catch((err: unknown) => console.warn('Service worker:', err))
}

/**
 * The «Установить» (Install) buttons (the garage's, the one on the «Поверните телефон» (Turn your phone) screen): shown only while the browser offers to install the game (Chrome, Edge, Android;
 * Safari has no such offer, its own «На экран Домой» (Add to Home Screen) does it), hidden once it is installed.
 */
export function wireInstallButton(...btns: HTMLElement[]) {
	const show = (on: boolean) => btns.forEach((b) => (b.hidden = !on))
	show(false)
	let offer: InstallPrompt | undefined
	window.addEventListener('beforeinstallprompt', (e) => {
		e.preventDefault() // no mini-infobar of the browser's own: the button is the offer
		offer = e as InstallPrompt
		show(!installed())
	})
	window.addEventListener('appinstalled', () => {
		offer = undefined
		show(false)
	})
	const click = () => {
		if (!offer) return
		const shown = offer
		// An offer is shown only once; the browser makes a new one later if this one is declined
		offer = undefined
		show(false)
		void shown.prompt()
	}
	for (const b of btns) b.addEventListener('click', click)
}
