// The browser of the scripts that draw pictures or play battles. `playwright-core` is not a dependency of the game:
// `npm i --no-save playwright-core`. It starts the installed Google Chrome, or the binary in `CHROME_PATH`.

import { chromium } from 'playwright-core'

/** Drawing on the processor: the same picture on every machine. */
const SOFTWARE = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
/** Drawing on the real GPU: as the game looks to a player. */
const GPU = ['--ignore-gpu-blocklist', '--enable-gpu']

export function openBrowser({ gpu = false } = {}) {
	const executablePath = process.env.CHROME_PATH
	return chromium.launch({
		executablePath,
		channel: executablePath ? undefined : 'chrome',
		args: gpu ? GPU : SOFTWARE,
	})
}
