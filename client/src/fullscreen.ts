import { t } from './i18n'
import { lockLandscape } from './orientation'

/** Safari before 16.4 (and iPadOS's older versions) has the Fullscreen API only with the `webkit` prefix. */
type FullscreenDoc = Document & {
	webkitFullscreenEnabled?: boolean
	webkitFullscreenElement?: Element | null
	webkitExitFullscreen?: () => void
}
type FullscreenEl = HTMLElement & { webkitRequestFullscreen?: () => void }

const doc = document as FullscreenDoc

/**
 * The browser lets the page fill the screen (not an iPhone, whose Safari allows only a video to), and it does not
 * already: the installed game on a phone or a tablet opens on the whole screen (`display` in the manifest).
 */
export function canFullscreen(): boolean {
	if (matchMedia('(display-mode: fullscreen)').matches) return false
	return !!(doc.fullscreenEnabled || doc.webkitFullscreenEnabled)
}

export function isFullscreen(): boolean {
	return !!(doc.fullscreenElement ?? doc.webkitFullscreenElement)
}

/** In or out of full screen (needs a user gesture; a refusal is not an error). */
export function toggleFullscreen() {
	if (isFullscreen()) {
		if (doc.exitFullscreen) doc.exitFullscreen().catch(() => undefined)
		else doc.webkitExitFullscreen?.()
		return
	}
	const el = document.documentElement as FullscreenEl
	// A phone is then held on its side (Android only; iOS has no full screen for a page)
	if (el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).then(lockLandscape, () => undefined)
	else el.webkitRequestFullscreen?.()
}

/**
 * A «Во весь экран» (Full screen) button: hidden where the browser cannot, toggles on a click, lit (`.on`) while the
 * page fills the screen.
 */
export function wireFullscreenButton(btn: HTMLElement) {
	if (!canFullscreen()) {
		btn.hidden = true
		return
	}
	btn.addEventListener('click', toggleFullscreen)
	const sync = () => {
		const on = isFullscreen()
		btn.classList.toggle('on', on)
		btn.title = on ? t('garage.fullscreen.exit') : t('garage.fullscreen.enter')
	}
	document.addEventListener('fullscreenchange', sync)
	document.addEventListener('webkitfullscreenchange', sync)
	sync()
}

/** The icon of that button: four corners. */
export const FULLSCREEN_ICON =
	'<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M1.5,6.5 V1.5 H6.5 M11.5,1.5 H16.5 V6.5 M16.5,11.5 V16.5 H11.5 M6.5,16.5 H1.5 V11.5" fill="none" stroke="currentColor" stroke-width="2" /></svg>'
