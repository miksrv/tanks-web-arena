// The ranked server builds a map without its geometry (`buildMap`, `visual` false), the browser with it: both must come
// out the same, or players meet walls they cannot see. Part of `npm test`.
import assert from 'node:assert/strict'
import { withGameCode } from './lib/gameCode.mjs'

const MAPS = 36
/** Circles in the middle of the map a mode is fought for: missing, the battle has only bases nobody can take. */
const POINTS = { encounter: 1, assault: 1, frontline: 3, breakthrough: 3 }
const MODES = ['frontline', 'breakthrough', 'standard', 'encounter', 'assault', 'skirmish']

await withGameCode(async (load) => {
	const { buildMap } = await load('game/world/map')
	/** What a battle knows of a map: every number of its colliders, structures and props. */
	const facts = ({ terrain, buildings, props }) => {
		const heights = []
		for (let x = -400; x <= 400; x += 100) for (let z = -400; z <= 400; z += 100) heights.push(terrain.height(x, z))
		const own = (list) => list.map((o) => Object.entries(o).filter(([, v]) => typeof v !== 'object'))
		return {
			heights,
			walls: buildings.list.map((b) => own([b, ...Object.values(b).filter((v) => v?.constructor === Object)])),
			boxes: buildings.list.map((b) => own([b.box])),
			structures: own(buildings.structures),
			trees: own(props.trees),
			bushes: own(props.bushes),
			rocks: own(props.rocks),
			hay: own(props.hay),
			fences: own(props.fences),
		}
	}
	let trains = 0
	for (let i = 0; i < MAPS; i++) {
		const seed = 1000 + i * 7919
		const mode = MODES[i % MODES.length]
		const [seen, served] = [true, false].map((visual) => {
			const map = buildMap(seed, { mode }, visual)
			const f = facts(map)
			if (visual && map.terrain.railway) trains++
			assert.equal(map.terrain.neutrals.length, POINTS[mode] ?? 0, `seed ${seed}, ${mode}: points on the map`)
			map.props.dispose()
			map.buildings.dispose()
			return f
		})
		for (const [part, value] of Object.entries(seen))
			assert.ok(JSON.stringify(value) === JSON.stringify(served[part]), `seed ${seed}, ${mode}: ${part} differ`)
	}
	assert.ok(trains > 3, 'too few maps with a railway to tell')
	console.log(`${MAPS} maps (${trains} with a railway) are the same with and without their geometry`)
})
