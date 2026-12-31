// Brings the parked aircraft back (docs/mechanics/aircraft.md, "Parked"): in every file of the game, the client, the
// ranked server, the scripts and the configs it
// - drops the lines between `// [no-air] begin` and `// [no-air] end` (what stands in for the aircraft meanwhile),
// - uncomments the lines marked `// [air] `,
// - in client/index.html and client/src/styles/ takes away the `/* [air] begin` … `[air] end */` and `<!-- [air] begin` … `[air] end -->`
//   lines round the aircraft's sight,
// then formats what it changed. Run once, then `npm run check`: the code beside the aircraft may have moved on since.
//
//   node scripts/aviation-on.mjs

import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
const DIRS = ['game', 'client', 'server', 'scripts']
const FILES = ['eslint.config.js']
const SKIP = new Set(['node_modules', 'dist', 'locales'])
const SELF = join(ROOT, 'scripts/aviation-on.mjs')

function walk(dir, out = []) {
	for (const name of readdirSync(dir)) {
		if (SKIP.has(name)) continue
		const p = join(dir, name)
		if (statSync(p).isDirectory()) walk(p, out)
		else if (/\.(ts|mjs|js|json|html|css)$/.test(name) && p !== SELF) out.push(p)
	}
	return out
}

const AIR = /^([ \t]*)\/\/ \[air\](?: (.*))?$/
const MARKUP = /^\s*(\/\* \[air\] begin|<!-- \[air\] begin|\[air\] end \*\/$|\[air\] end -->$)/

function restore(text) {
	const out = []
	let skip = false
	for (const line of text.split('\n')) {
		const t = line.trim()
		if (t === '// [no-air] begin') {
			skip = true
			continue
		}
		if (t === '// [no-air] end') {
			skip = false
			continue
		}
		if (skip || MARKUP.test(line)) continue
		const m = AIR.exec(line)
		out.push(m ? (m[2] === undefined ? '' : m[1] + m[2]) : line)
	}
	if (skip) throw new Error('a `// [no-air] begin` without its end')
	return out.join('\n')
}

const changed = []
for (const file of [...DIRS.flatMap((d) => walk(join(ROOT, d))), ...FILES.map((f) => join(ROOT, f))]) {
	const text = readFileSync(file, 'utf8')
	if (!text.includes('[air]') && !text.includes('[no-air]')) continue
	writeFileSync(file, restore(text))
	changed.push(relative(ROOT, file))
}
if (!changed.length) {
	console.log('Nothing parked: the aircraft are in already.')
	process.exit(0)
}
execFileSync('npx', ['prettier', '--write', ...changed], { cwd: ROOT, stdio: 'ignore' })
console.log(`The aircraft are back in ${changed.length} files:\n  ${changed.join('\n  ')}\nNow: npm run check`)
