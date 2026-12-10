// Checks the translations (`client/src/i18n/locales/<lang>/*.json`), as part of `npm run check`:
// - every language has the same files and the same keys (plural forms as each language needs them: Intl.PluralRules);
// - every key is used: its full name is in the client's code or markup, or the code builds it from a parent
//   (`game.vehicles.${id}`); a key nothing asks for is left over and must go;
// - every key the markup (`data-i18n…`) or the code (`t('…')`) asks for by its whole name is there;
// - every vehicle has its name in every language, and only the vehicles there are;
// - no text for the player is left in the code: a string literal with Cyrillic in it (comments do not count) outside
//   the files allowed below.
// Prints what is wrong and exits with 1, or prints nothing.

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const LOCALES = join(ROOT, 'client/src/i18n/locales')
const SOURCE = 'ru'

/** Cyrillic in a string literal is allowed here, and why. */
const RUSSIAN_ALLOWED = {
	'game/config/match.ts': 'the Soviet bots are called by their own names in every language',
	'client/src/dev/': 'developer pages, not the game',
	'scripts/': 'tools',
}

const problems = []
const fail = (msg) => problems.push(msg)

function walk(dir, ext, out = []) {
	for (const name of readdirSync(dir)) {
		const p = join(dir, name)
		if (statSync(p).isDirectory()) walk(p, ext, out)
		else if (ext.some((e) => name.endsWith(e))) out.push(p)
	}
	return out
}

// ---------------------------------------------------------------- the keys of each language

const PLURAL = /_(zero|one|two|few|many|other)$/

function flatten(obj, prefix, out) {
	for (const [k, v] of Object.entries(obj)) {
		const key = prefix ? `${prefix}.${k}` : k
		if (v && typeof v === 'object') flatten(v, key, out)
		else if (typeof v !== 'string' || v.trim() === '') fail(`${key}: not a text`)
		else out.push(key)
	}
	return out
}

const langs = readdirSync(LOCALES).filter((d) => statSync(join(LOCALES, d)).isDirectory())
const keysOf = {}
for (const lang of langs) {
	const keys = []
	for (const file of readdirSync(join(LOCALES, lang)).filter((f) => f.endsWith('.json'))) {
		const area = file.replace(/\.json$/, '')
		let data
		try {
			data = JSON.parse(readFileSync(join(LOCALES, lang, file), 'utf8'))
		} catch (err) {
			fail(`${lang}/${file}: ${err.message}`)
			continue
		}
		flatten(data, area, keys)
	}
	keysOf[lang] = keys
}

/** Base key → the plural forms it has ('' for a plain key). */
function forms(keys) {
	const out = new Map()
	for (const k of keys) {
		const m = k.match(PLURAL)
		const base = m ? k.slice(0, -m[0].length) : k
		if (!out.has(base)) out.set(base, new Set())
		out.get(base).add(m ? m[1] : '')
	}
	return out
}

const base = forms(keysOf[SOURCE] ?? [])
for (const lang of langs) {
	const own = forms(keysOf[lang])
	const needed = new Intl.PluralRules(lang).resolvedOptions().pluralCategories
	for (const [key, f] of own) {
		if (!base.has(key)) fail(`${lang}: ${key} is not in ${SOURCE}`)
		const plural = [...f].some((x) => x !== '')
		if (!plural) continue
		for (const cat of needed) if (!f.has(cat)) fail(`${lang}: ${key}_${cat} is missing`)
	}
	for (const [key, f] of base) {
		if (!own.has(key)) fail(`${lang}: ${key} is missing`)
		else if ([...f].some((x) => x !== '') !== [...own.get(key)].some((x) => x !== ''))
			fail(`${lang}: ${key} is plural in one language and not in the other`)
	}
}

// ---------------------------------------------------------------- every key used

const clientFiles = [...walk(join(ROOT, 'client/src'), ['.ts']), join(ROOT, 'client/index.html')].filter(
	(f) => !f.includes('/i18n/locales/'),
)
const code = clientFiles.map((f) => readFileSync(f, 'utf8')).join('\n')

function used(key) {
	if (code.includes(`'${key}'`) || code.includes(`"${key}"`) || code.includes(`\`${key}\``)) return true
	// Built from a parent: `game.vehicles.${id}`, or a key with options in a template
	if (code.includes(`${key}\``)) return true
	const parts = key.split('.')
	for (let i = parts.length - 1; i > 0; i--) {
		const parent = parts.slice(0, i).join('.')
		if (code.includes(`${parent}.\${`)) return true
	}
	return false
}

for (const key of base.keys()) if (!used(key)) fail(`${key}: nothing uses it (remove it from every language)`)

// ---------------------------------------------------------------- every key asked for is there

// The markup's `data-i18n`, `data-i18n-title` and `data-i18n-aria-label`, and `t('…')` with a whole key in the code: a
// key missing in the source language would show the player the key itself
const asked = new Set()
// Comments do not ask (`// … t('garage.toBattle')`, ` * data-i18n="key"`)
const live = code
	.split('\n')
	.filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
	.join('\n')
for (const m of live.matchAll(/data-i18n(?:-title|-aria-label)?="([^"]+)"/g)) asked.add(m[1])
for (const m of live.matchAll(/\bt\(\s*'([a-zA-Z][\w.]*\.[\w.]+)'/g)) asked.add(m[1])
for (const key of asked)
	if (!base.has(key)) fail(`${key}: asked for, but not in ${SOURCE} (the player would see the key)`)

// ---------------------------------------------------------------- vehicles

const vehicleIds = walk(join(ROOT, 'game/config/vehicles'), ['.ts'])
	.map((f) => readFileSync(f, 'utf8').match(/^\tid: '([^']+)'/m)?.[1])
	.filter(Boolean)
for (const lang of langs) {
	const named = new Set(
		keysOf[lang].filter((k) => k.startsWith('game.vehicles.')).map((k) => k.slice('game.vehicles.'.length)),
	)
	for (const id of vehicleIds)
		if (!named.has(id)) fail(`${lang}: no name for the vehicle ${id} (game.vehicles.${id})`)
	for (const id of named) if (!vehicleIds.includes(id)) fail(`${lang}: game.vehicles.${id}: there is no such vehicle`)
}

// ---------------------------------------------------------------- no text in the code

const CYRILLIC_LITERAL = /(['"`])(?:(?!\1)[^\\]|\\.)*[А-Яа-яЁё](?:(?!\1)[^\\]|\\.)*\1/
const codeFiles = ['client/src', 'game', 'server/src'].flatMap((d) => walk(join(ROOT, d), ['.ts']))
for (const file of codeFiles) {
	const rel = relative(ROOT, file)
	if (Object.keys(RUSSIAN_ALLOWED).some((p) => rel.startsWith(p))) continue
	let inBlock = false
	readFileSync(file, 'utf8')
		.split('\n')
		.forEach((line, i) => {
			let s = line.trim()
			if (inBlock) {
				if (!s.includes('*/')) return
				s = s.slice(s.indexOf('*/') + 2)
				inBlock = false
			}
			if (s.startsWith('/*') && !s.includes('*/')) {
				inBlock = true
				return
			}
			if (s.startsWith('//') || s.startsWith('*')) return
			s = s.replace(/\/\*.*?\*\//g, '').replace(/\s\/\/.*$/, '')
			if (CYRILLIC_LITERAL.test(s)) fail(`${rel}:${i + 1}: text for the player in the code: ${s.slice(0, 80)}`)
		})
}

if (problems.length) {
	console.error(`Translations: ${problems.length} problem(s)\n${problems.map((p) => `  ${p}`).join('\n')}`)
	process.exit(1)
}
