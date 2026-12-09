import { HUD } from '@game/config'
import { $ } from './dom'

const T = HUD.transition

/** The screen into black and back out of it: what changes behind the black (a battle made and put on) is not seen. */
export class ScreenFade {
	private readonly el = $('fade')
	/** From the start of `out` until `in` is under way. */
	busy = false

	/** Into black; resolves once the screen is black. Clicks are held off from now on. */
	out(): Promise<void> {
		this.busy = true
		this.el.classList.add('shut')
		this.el.style.transition = `opacity ${T.out}s ease-in`
		this.el.style.opacity = '1'
		return new Promise((r) => setTimeout(r, T.out * 1000))
	}

	/** Out of black, two frames on: the new scene's first frame (and the stalls of its first upload) drawn behind it. */
	in() {
		requestAnimationFrame(() =>
			requestAnimationFrame(() => {
				this.busy = false
				this.el.classList.remove('shut')
				this.el.style.transition = `opacity ${T.in}s ease-out`
				this.el.style.opacity = '0'
			}),
		)
	}
}
