import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { ARCHETYPES, BATTLE_MODES, GRASS, GROUND_SHADE, SEASONS, WEATHER, type StructureState } from '@game/config'
import { disposeTree } from '@game/core/dispose'
import { buildMap, randomSeed, type BattleMap } from '@game/world/map'
import type { MapSpec, Terrain } from '@game/world/terrain'
import { exposeOnWindow } from '../app/testHooks'
import { Environment } from '../render/environment'
import { Fieldworks } from '../render/fieldworks'
import { Foliage } from '../render/foliage'
import { bakeGroundShade, shadeGroundMaterial, shadeUniforms } from '../render/groundShade'
import { createRenderer } from '../render/renderer'

// The map board (`/map.html` on the dev server): a generated map to fly round, without a battle. Everything it shows
// is in its address, so a map can be opened again or sent: `?seed=N&mode=assault&map=steppe&season=summer
// &weather=clear&place=village&view=place|top|start&state=4|3|2|1` (`state`: every building brought down to it). What is left out is rolled from the seed.

const PLACES = {
	ruins: 'город',
	village: 'деревня',
	factory: 'завод',
	airfield: 'аэродром',
	station: 'станция',
	quarry: 'карьер',
	fort: 'укрепрайон',
	none: 'нет',
} as const
type Place = keyof typeof PLACES
/** The places off in the country: a map may have one besides whatever stands in its centre. */
const COUNTRY: readonly string[] = ['quarry', 'fort']
const MODES: Record<string, string> = {
	skirmish: 'Схватка',
	standard: 'Рубеж',
	encounter: 'Встречный бой',
	assault: 'Штурм',
	frontline: 'Линия фронта',
	breakthrough: 'Прорыв',
}
/** The states of a building (`DESTRUCTION`): 4 whole … 1 destroyed. */
const STATES: Record<string, string> = { 3: 'повреждены', 2: 'разбиты', 1: 'разрушены' }
/** Seeds tried for a map with the asked place in its middle. */
const PLACE_TRIES = 60

type View = 'place' | 'top' | 'start'

const params = new URLSearchParams(location.search)
const panel = document.getElementById('panel') as HTMLFormElement
const renderer = createRenderer(Math.min(window.devicePixelRatio, 2))
const camera = new THREE.PerspectiveCamera(50, 1, 1, 5000)
const env = new Environment()
const shade = shadeUniforms()
const foliage = [new Foliage(GRASS.layers.grass, 7, false, shade), new Foliage(GRASS.layers.fern, 11, false, shade)]
const world = new THREE.Group()
env.scene.add(world, ...foliage.map((f) => f.mesh))
const controls = new OrbitControls(camera, renderer.domElement)
controls.maxPolarAngle = Math.PI / 2 - 0.02
controls.minDistance = 8
controls.maxDistance = 1600
controls.screenSpacePanning = false

let map: BattleMap | null = null
let works: Fieldworks | null = null

/** A parameter's value, if it is one of `known`. */
const one = (name: string, known: readonly string[]) => {
	const v = params.get(name)
	return v !== null && known.includes(v) ? v : undefined
}

const placeOf = (t: Terrain) => (t.settlements.find((s) => s.kind === 'town')?.variant ?? 'none') as Place
/** The map has the asked place: in its centre, or (a quarry, a fortified position) off in the country. */
const has = (t: Terrain, place: string) =>
	COUNTRY.includes(place) ? t.settlements.some((s) => s.variant === place) : placeOf(t) === place
/** The place of the address (not «нет», no place at all: that one is found by trying seeds). */
const askedPlace = () => one('place', Object.keys(PLACES))

function spec(): MapSpec {
	return {
		mode: one('mode', BATTLE_MODES),
		archetype: one('map', Object.keys(ARCHETYPES)),
		season: one('season', SEASONS),
		weather: one('weather', Object.keys(WEATHER)) ?? 'clear',
		place: askedPlace() === 'none' ? undefined : askedPlace(),
	} as MapSpec
}

/** The seed of the address, else a random one whose map has the asked place in its middle. */
function pickSeed(): number {
	const asked = params.get('seed')
	if (asked && Number.isFinite(Number(asked))) return Number(asked)
	const place = askedPlace()
	let seed = randomSeed()
	for (let k = 0; place && k < PLACE_TRIES; k++) {
		if (has(buildMap(seed, spec(), false).terrain, place)) break
		seed = randomSeed()
	}
	return seed
}

function load() {
	const seed = pickSeed()
	params.set('seed', String(seed))
	history.replaceState(null, '', `?${params}`)
	if (map) {
		map.props.dispose()
		map.buildings.dispose()
		works?.dispose()
		shade.uShadeMap.value?.dispose()
		for (const root of [map.terrain.mesh, map.terrain.water]) disposeTree(root)
	}
	map = buildMap(seed, spec())
	const { terrain, props, buildings } = map
	const state = Number(one('state', Object.keys(STATES)) ?? 4) as StructureState
	for (const s of buildings.structures) buildings.setState(s, state, true)
	works = new Fieldworks(map)
	env.applyMap(terrain.season, terrain.weather)
	shade.uShadeMap.value = bakeGroundShade(map)
	shade.uHue.value = GROUND_SHADE.hue[terrain.season] ?? 0
	terrain.mesh.traverse((o) => {
		if (o instanceof THREE.Mesh) shadeGroundMaterial(o.material as THREE.Material, shade)
	})
	for (const f of foliage) f.setMap(terrain)
	world.clear()
	world.add(terrain.mesh, terrain.water, buildings.group, works.group)
	if (props.group) world.add(props.group)
	draw()
	look((one('view', ['place', 'top', 'start']) as View | undefined) ?? 'place')
}

/** Put the camera over the place in the middle, the whole map, or behind the start of the side that drives in. */
function look(view: View) {
	if (!map) return
	const t = map.terrain
	const asked = askedPlace()
	const at = t.settlements.find((s) => s.variant === asked) ??
		t.settlements.find((s) => s.kind === 'town') ??
		t.neutrals.at(0) ?? { x: 0, z: 0 }
	const from = t.bases[t.mode === 'assault' ? 1 - t.defender : 0]
	const l = Math.hypot(from.x - at.x, from.z - at.z) || 1
	const ux = (from.x - at.x) / l
	const uz = (from.z - at.z) / l
	if (view === 'start') {
		camera.position.set(from.x + ux * 14, t.height(from.x, from.z) + 7, from.z + uz * 14)
		controls.target.set(from.x - ux * 30, t.height(from.x, from.z) + 3, from.z - uz * 30)
	} else {
		const h = view === 'top' ? 1150 : 230
		const c = view === 'top' ? { x: 0, z: 0 } : at
		const y = t.height(c.x, c.z)
		camera.position.set(
			c.x + ux * h * (view === 'top' ? 0.01 : 0.6),
			y + h,
			c.z + uz * h * (view === 'top' ? 0.01 : 0.6),
		)
		controls.target.set(c.x, y, c.z)
	}
	controls.update()
}

/** The panel: every parameter as a list, the seed, a new map, the views. */
function draw() {
	if (!map) return
	const t = map.terrain
	panel.replaceChildren()
	const add = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', to: HTMLElement = panel) => {
		const e = document.createElement(tag)
		e.textContent = text
		to.append(e)
		return e
	}
	/** Another parameter or a new map: the seed goes, unless it is the one asked for. */
	const go = (name?: string, value?: string) => {
		if (name && value) params.set(name, value)
		else if (name) params.delete(name)
		if (name !== 'seed' && name !== 'state') params.delete('seed')
		load()
	}
	const list = (label: string, name: string, items: Record<string, string>, any = 'любой') => {
		const s = add('select', '', add('label', label))
		for (const [value, text] of [['', any], ...Object.entries(items)]) {
			const o = add('option', text, s)
			o.value = value
			o.selected = (params.get(name) ?? '') === value
		}
		s.onchange = () => go(name, s.value)
	}
	const same = (keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, k]))
	list('Режим', 'mode', MODES)
	list('Место', 'place', PLACES)
	list('Местность', 'map', same(Object.keys(ARCHETYPES)), 'любая')
	list('Сезон', 'season', same(SEASONS))
	list('Погода', 'weather', same(Object.keys(WEATHER)), 'ясно')
	list('Постройки', 'state', STATES, 'целы')
	const seed = add('input', '', add('label', 'Номер'))
	seed.value = params.get('seed') ?? ''
	seed.onchange = () => go('seed', seed.value)
	const next = add('button', 'Новая карта (N)')
	next.id = 'next'
	next.onclick = () => go()
	const views = add('div')
	views.className = 'views'
	const view = (text: string, v: View) => {
		add('button', text, views).onclick = () => {
			params.set('view', v)
			history.replaceState(null, '', `?${params}`)
			look(v)
		}
	}
	view('Место', 'place')
	view('Вся карта', 'top')
	view('Со старта', 'start')
	const built = map.buildings.structures.length
	const others = COUNTRY.filter((c) => has(t, c)).map((c) => PLACES[c as Place])
	const country = others.length ? `, в стороне: ${others.join(', ')}` : ''
	const rail = `${t.railway ? ', железная дорога' : ''}${t.hasRiver ? ', река' : ''}`
	add(
		'small',
		`${MODES[t.mode]}, ${t.archetype}, ${t.season}. В центре: ${PLACES[placeOf(t)]}${country}${rail}. Построек: ${built}`,
	)
	add(
		'small',
		'Полёт: WASD или стрелки, E и Q выше и ниже, Shift быстрее. Мышь: левая кнопка поворачивает, правая сдвигает, колесо приближает',
	)
	for (const b of panel.querySelectorAll('button')) b.type = 'button'
}

function resize() {
	renderer.setSize(window.innerWidth, window.innerHeight, false)
	camera.aspect = window.innerWidth / window.innerHeight
	camera.updateProjectionMatrix()
}
window.addEventListener('resize', resize)
panel.addEventListener('submit', (e) => e.preventDefault())
window.addEventListener('keydown', (e) => {
	if (e.code !== 'KeyN' || e.target instanceof HTMLInputElement) return
	params.delete('seed')
	load()
})

/** Keys held now, for the flight (`fly`). */
const held = new Set<string>()
window.addEventListener('keydown', (e) => {
	if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey) return
	// A list keeps the focus after a choice: the keys fly, they do not pick another item
	if (e.target instanceof HTMLSelectElement) e.target.blur()
	if (e.code.startsWith('Arrow')) e.preventDefault()
	held.add(e.code)
})
window.addEventListener('keyup', (e) => held.delete(e.code))
window.addEventListener('blur', () => held.clear())

const ahead = new THREE.Vector3()
const step = new THREE.Vector3()

/** Flight over the map: WASD or the arrows along the ground, E and Q up and down, Shift faster; the higher, the faster. */
function fly(dt: number) {
	const on = (...codes: string[]) => (codes.some((c) => held.has(c)) ? 1 : 0)
	const f = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown')
	const side = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft')
	const up = on('KeyE') - on('KeyQ')
	if (!map || (!f && !side && !up)) return
	const { x, y, z } = camera.position
	const v = Math.min(400, 25 + (y - map.terrain.height(x, z)) * 0.8) * (on('ShiftLeft', 'ShiftRight') ? 3 : 1) * dt
	camera.getWorldDirection(ahead).setY(0)
	// Straight down: up the screen
	if (ahead.lengthSq() < 1e-4) ahead.set(0, 1, 0).applyQuaternion(camera.quaternion).setY(0)
	ahead.normalize()
	step.set(ahead.x * f - ahead.z * side, up, ahead.z * f + ahead.x * side).multiplyScalar(v)
	camera.position.add(step)
	controls.target.add(step)
}

let last = performance.now()
function frame(now: number) {
	const dt = Math.min(0.1, (now - last) / 1000)
	last = now
	fly(dt)
	controls.update()
	if (map) {
		// Never under the ground
		const floor = map.terrain.height(camera.position.x, camera.position.z) + 1.5
		if (Math.abs(camera.position.x) < 450 && Math.abs(camera.position.z) < 450 && camera.position.y < floor)
			camera.position.y = floor
	}
	const high = camera.position.distanceTo(controls.target) > 150
	env.update(dt, high, controls.target)
	if (high && env.scene.fog instanceof THREE.Fog) [env.scene.fog.near, env.scene.fog.far] = [3000, 6000]
	for (const f of foliage) f.update(now / 1000, camera, 1)
	renderer.render(env.scene, camera)
	requestAnimationFrame(frame)
}

resize()
load()
exposeOnWindow('__map', () => map)
requestAnimationFrame(frame)
