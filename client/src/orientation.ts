import { installed } from './pwa/install'

/**
 * A phone held upright: the `#rotate` screen covers the page (its `@media` rule in client/index.html says the same;
 * keep the two alike). Tablets play either way; a phone only on its side.
 */
export const PHONE_UPRIGHT = '(hover: none) and (pointer: coarse) and (orientation: portrait) and (max-width: 600px)'

/** iOS (an iPad says it is a Mac, but has touch): its browsers install a page only through Share. */
function ios(): boolean {
	return (
		/iPhone|iPad|iPod/.test(navigator.userAgent) ||
		(navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
	)
}

/** A phone, not a tablet: a finger for a pointer and a screen no wider than 600 CSS pixels on its shorter side. */
function phone(): boolean {
	return matchMedia('(hover: none) and (pointer: coarse)').matches && Math.min(screen.width, screen.height) <= 600
}

/**
 * The «Поверните телефон» (Turn your phone) screen: how to install the game for this browser (none once installed),
 * and `onUpright` each time the phone is turned upright (the battle pauses, as it does in another app).
 */
export function wireRotateScreen(onUpright: () => void) {
	const root = document.getElementById('rotate')
	if (!root) return
	root.dataset.platform = ios() ? 'ios' : 'other'
	const install = document.getElementById('rotateInstall')
	if (install) install.hidden = installed()
	matchMedia(PHONE_UPRIGHT).addEventListener('change', (e) => {
		if (e.matches) onUpright()
	})
}

/**
 * Holds the screen on its side where the browser can: Chrome on Android, while the page fills the screen (the
 * installed game is held so by the manifest). iOS cannot; elsewhere the refusal is not an error.
 */
export function lockLandscape() {
	if (!phone()) return
	const o = screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> }
	o?.lock?.('landscape').catch(() => undefined)
}
