import { installed } from './pwa/install'

/**
 * A phone held upright: the `#rotate` screen covers the page (its `@media` rule in client/src/styles/touch.css says the same;
 * keep the two alike). Tablets play either way; a phone only on its side.
 */
const PHONE_UPRIGHT = '(hover: none) and (pointer: coarse) and (orientation: portrait) and (max-width: 600px)'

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
	wireSafeSides()
}

/**
 * The page's margins from the screen's edges (`--safe-l`, `--safe-r` on the root, used by the HUD and the garage).
 * An iPhone on its side reports the notch's inset on both sides, though only one has it: the other side's is set to
 * none, by which way the phone is turned, so the panels and buttons there go out to the edge. Elsewhere the browser's
 * own insets stand.
 */
function wireSafeSides() {
	const probe = document.createElement('div')
	probe.style.cssText =
		'position:fixed;visibility:hidden;pointer-events:none;' +
		'padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px)'
	document.body.append(probe)
	const root = document.documentElement.style
	const apply = () => {
		root.removeProperty('--safe-l')
		root.removeProperty('--safe-r')
		const css = getComputedStyle(probe)
		const l = parseFloat(css.paddingLeft)
		const r = parseFloat(css.paddingRight)
		if (!ios() || !l || l !== r) return
		const w = window as Window & { orientation?: number }
		const angle = screen.orientation?.angle ?? w.orientation ?? 0
		// 90: turned anticlockwise, its top (the notch) on the left; 270 (-90 in the old API): on the right
		if (angle === 90) root.setProperty('--safe-r', '0px')
		else if (angle === 270 || angle === -90) root.setProperty('--safe-l', '0px')
	}
	apply()
	window.addEventListener('resize', apply)
	screen.orientation?.addEventListener('change', apply)
	// An older iPhone has no `screen.orientation`, and turned from one side to the other its size does not change
	window.addEventListener('orientationchange', apply)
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
