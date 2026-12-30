// Run with node scripts/bot-check.mjs. Real weapons and sight checks on an unobstructed firing range.
import assert from 'node:assert/strict'
import { withGameCode } from './lib/gameCode.mjs'

await withGameCode(async (load) => {
	const { Tank } = await load('game/tank/tank')
	const { BotGunner } = await load('game/ai/gunner')
	const { TANKS } = await load('game/config/index')
	const { layGun, updateBloom } = await load('game/tank/gunnery')
	const { PointPlan } = await load('game/ai/modes/point')
	const { FrontPlan } = await load('game/ai/modes/frontline/plan')
	const tank = (id, team = 0) => new Tank(TANKS[id], team, id, false)
	const dt = 1 / 60
	for (const [id, counts] of [
		['m17', [10, 7, 5]],
		['wirbelwind', [7, 5, 3]],
	]) {
		for (const [index, range] of [70, 150, 260].entries()) {
			const me = tank(id)
			const target = tank(id === 'm17' ? 'wirbelwind' : 'm17', 1)
			target.pos.z = range
			const ai = new BotGunner(me, 1)
			const shots = []
			let blocked = false
			const w = {
				tanks: [me, target],
				terrain: { lineOfSight: () => true },
				buildings: { blocksLos: () => blocked },
				props: { blocksSegment: () => false },
			}
			const step = (frame) => {
				me.reload = Math.max(0, me.reload - dt)
				ai.tick(dt)
				ai.update(w, { fire: () => shots.push(frame) }, target, dt)
				layGun(me, dt)
				updateBloom(me, dt)
			}
			const size = counts[index]
			for (let i = 0; i < 240 && shots.length <= size; i++) step(i)
			assert.equal(shots.length, size + 1, id + ' ' + range + 'm ' + ai.why)
			for (let i = 1; i < size; i++)
				assert.ok(shots[i] - shots[i - 1] <= Math.ceil(60 / me.def.gun.magazine.rate) + 1)
			assert.ok((shots[size] - shots[size - 1]) * dt >= 0.44)
			blocked = true
			for (let i = 0; i < 45; i++) step(240 + i)
			assert.equal(shots.length, size + 1)
			assert.equal(ai.burst.active, false)
			blocked = false
			const friend = { team: 0, alive: true, pos: { x: 0, z: 20 }, nearSegment: () => true }
			w.tanks.push(friend)
			for (let i = 0; i < 60; i++) step(300 + i)
			assert.equal(shots.length, size + 1)
			assert.equal(ai.why, 'friend')
			console.log(id, range, 'm', size, 'rounds, gap', ((shots[size] - shots[size - 1]) * dt).toFixed(2))
		}
	}
	// A close but unsafe target must not keep the battery from covering the other flank.
	const { pickTarget } = await load('game/ai/targeting')
	const ground = tank('t34_76', 1)
	ground.pos.z = 90
	const spg = tank('wespe')
	const ally = tank('t34_76')
	const far = tank('t34_85', 1)
	far.pos.z = 340
	ally.pos.z = ground.pos.z
	ground.spottedBy[0] = far.spottedBy[0] = true
	const field = { tanks: [spg, ground, ally, far], zones: [] }
	assert.equal(pickTarget(field, spg, ground, 1), far)
	const artillery = new BotGunner(spg, 1)
	assert.equal(artillery.barrage(field, {}, ground.pos, dt), false)
	assert.equal(artillery.why, 'friend-near')
	const zone = (x, points) => ({ x, z: 0, radius: 30, owner: 0, capturing: 1, points, home: null })
	const members = [tank('t34_76'), tank('t34_85')].map((tank) => ({ tank }))
	const w = {
		tanks: members.map((m) => m.tank),
		zones: [zone(0, 20), zone(220, 80)],
		terrain: { axis: { px: 1, pz: 0 } },
	}
	const front = new FrontPlan(0, w, { mids: [1, 1, 1], base: 1, guard: 0 })
	front.update(w, members, 1, dt)
	assert.equal(new Set(w.tanks.map((t) => front.objectiveOf(w, t, 1).zone)).size, 2)
	// The attack goes in by groups: a lone tank waits at the rally point, two go together, one left alone turns back
	const plan = new PointPlan(0, { together: true, around: 0 })
	w.zones = [{ ...zone(400, 0), owner: 1 }]
	w.terrain = { ...w.terrain, forests: [], findSpot: (x, z) => ({ x, z }), passable: () => true, waterDepth: () => 0 }
	const [one, two] = w.tanks
	two.pos.x = -200
	plan.update(w, members, 1, dt)
	const rally = plan.rallyOf(one)
	assert.ok(rally)
	one.pos.x = rally.x
	one.pos.z = rally.z
	plan.update(w, members, 1, dt)
	assert.ok(plan.rallyOf(one))
	two.pos.x = rally.x
	two.pos.z = rally.z
	plan.update(w, members, 1, dt)
	assert.equal(plan.rallyOf(one), null)
	assert.equal(plan.rallyOf(two), null)
	two.alive = false
	plan.update(w, members, 1, dt)
	assert.ok(plan.rallyOf(one))
	// Still alone after the long wait, it goes by itself and is not called back
	plan.update(w, members, 1, 41)
	assert.equal(plan.rallyOf(one), null)
	plan.update(w, members, 1, dt)
	assert.equal(plan.rallyOf(one), null)
	two.alive = true
	two.pos.x = -200
	one.alive = false
	plan.update(w, members, 1, dt)
	one.alive = true
	plan.update(w, members, 1, dt)
	assert.ok(plan.rallyOf(one))
	// A player already in the circle is backed up at once
	const player = tank('t34_76')
	player.isPlayer = true
	player.pos.x = 400
	w.tanks.push(player)
	plan.update(w, members, 2, dt)
	assert.equal(plan.rallyOf(one), null)
	console.log('Objective checks passed')
})
