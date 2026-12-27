import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { resolve } from 'node:path'

const vite = await createServer({
	configFile: false,
	// A cache of its own: the dev server's (`node_modules/.vite`) would be emptied under it
	cacheDir: 'node_modules/.vite-checks',
	optimizeDeps: { noDiscovery: true },
	server: { middlewareMode: true, hmr: false, watch: null },
	resolve: { alias: { '@game': resolve('game') } },
})
try {
	const load = (path) => vite.ssrLoadModule('/' + path + '.ts')
	const { Battle } = await load('server/src/battle')
	const b = new Battle('t34_76', { mode: 'standard', season: 'spring', weather: 'clear' })
	b.room = null
	b.match.phase = 'battle'
	const events = []
	const { OnlineSession } = await load('client/src/net/session')
	const { Match } = await load('game/match/match')
	const { zonesFor } = await load('game/match/capture')
	const { Tank } = await load('game/tank/tank')
	const { Shells } = await load('game/combat/shells')
	const link = { ping: null, send: () => undefined }
	const backs = []

	const i = b.join(
		't34_76',
		(m) => {
			if (m.ev) events.push(...m.ev)
			const msg = JSON.parse(JSON.stringify(m))
			if (msg.t === 'welcome') link.welcome = msg
			else link.onMessage(msg)
		},
		null,
		true,
	)
	assert.equal(i, 0)
	const tank = b.tanks[i]
	const session = new OnlineSession(link, b.terrain)
	const match = new Match()
	match.enter(b.terrain)
	match.start(b.terrain, zonesFor(b.terrain, b.map.mode))
	const world = { ...b.world, tanks: session.tanks, zones: match.capture.zones, stations: match.stations }
	const deps = {
		match,
		world,
		shells: new Shells(),
		seatChanged: () => undefined,
		signal: () => undefined,
		swap: (old) => old.dispose(),
		back: (vehicle) => backs.push(vehicle),
	}
	// A browser and server normally have separate destruction hooks. Do not echo client effects to the server.
	const render = () => {
		const hook = Tank.onDestroyed
		Tank.onDestroyed = null
		try {
			session.update(1 / 30, b.time, deps)
		} finally {
			Tank.onDestroyed = hook
		}
	}
	let frames = 0
	const step = () => {
		b.step(1 / 30)
		if (++frames % 5 === 0) render()
	}

	for (const team of [0, 1]) {
		const side = b.tanks.filter((t) => t.team === team)
		assert.equal(side.length, 7)
		// [no-air] begin
		// The aircraft are parked: no bot is given an anti-aircraft vehicle
		assert.equal(side.filter((t) => t.def.aa).length, 0)
		// [no-air] end
		// [air] assert.equal(side.filter((t) => t.def.aa).length, 1)
	}
	assert.equal(session.tanks.length, 14)
	const target = b.tanks.findIndex((t) => t.team !== tank.team)
	const enemy = b.tanks[target]
	enemy.spottedBy[tank.team] = true
	b.receive(i, { t: 'signal', sig: 'attack', tank: target, x: enemy.pos.x, z: enemy.pos.z })
	step()
	assert(events.some((e) => e.e === 'signal' && e.kind === 'focus' && e.by === i && e.on === target))
	render()
	tank.shield = 0
	tank.damage(tank.hp, null)
	step()
	b.match.reserves.setWait(tank, 0)
	step()
	render()
	assert.equal(backs.length, 1)
	assert.equal(session.player, backs[0])
	assert(session.player.alive)
	assert(session.player.pos.distanceTo(tank.pos) < 2)
	// Replace a waiting bot and ensure the old object is no longer retained by a wave.
	const bots = b.tanks.filter((t) => t !== tank && t.team === tank.team)
	for (const bot of bots) {
		bot.shield = 0
		bot.damage(bot.hp, null)
	}
	step()
	const old = b.tanks.slice()
	const j = b.join('t34_76', () => undefined, null)
	assert.equal(typeof j, 'number')
	assert.equal(b.match.reserves.waves.wait(old[j]), null)
	step()
	render()
	assert.equal(world.tanks[j], session.tanks[j])
	assert.equal(session.tanks[j].def.id, 't34_76')
	assert(session.tanks[j].alive)
	b.leave(j)
	b.release()
	console.log('7v7 roster, signals, batched respawn and seat replacement passed')

	// A magazine gun fires at its own rate whatever the ping (`rtt`, ms; each message up to `jitter` ms later still)
	const { TANKS } = await load('game/config/index')
	const real = performance.now
	let clock = 1000
	performance.now = () => clock
	try {
		for (const [id, rtt, jitter] of [
			['m17', 0, 0],
			['m17', 80, 15],
			['m17', 150, 30],
			['wirbelwind', 80, 15],
			['wirbelwind', 150, 30],
		]) {
			const battle = new Battle(id, { mode: 'standard', season: 'spring', weather: 'clear' })
			battle.room = null
			battle.match.phase = 'battle'
			const up = []
			const down = []
			const post = (line, msg) => {
				// In order, as a socket delivers them
				const at = Math.max(line.at(-1)?.at ?? 0, clock + rtt / 2 + Math.random() * jitter)
				line.push({ at, msg: JSON.parse(JSON.stringify(msg)) })
			}
			const arrived = (line) => line.splice(0, line.filter((m) => m.at <= clock).length).map((m) => m.msg)
			const wire = { ping: rtt, send: (m) => post(up, m) }
			const seat = battle.join(id, (m) => (m.t === 'welcome' ? (wire.welcome = m) : post(down, m)), null, true)
			battle.bots = []
			const gunner = battle.tanks[seat]
			const shots = []
			const pull = gunner.fire.bind(gunner)
			gunner.fire = () => {
				const shot = pull()
				if (shot) shots.push(clock)
				return shot
			}
			const mine = new OnlineSession(wire, battle.terrain)
			const field = new Match()
			field.enter(battle.terrain)
			field.start(battle.terrain, zonesFor(battle.terrain, battle.map.mode))
			field.phase = 'battle'
			const seen = { ...battle.world, tanks: mine.tanks, zones: field.capture.zones, stations: field.stations }
			const to = { ...deps, match: field, world: seen, shells: new Shells() }
			const start = clock + 1500
			let tick = clock
			while (clock < start + 3000) {
				clock += 1000 / 60
				for (; tick <= clock; tick += 1000 / 30) {
					for (const m of arrived(up)) battle.receive(seat, m)
					battle.step(1 / 30)
				}
				for (const m of arrived(down)) wire.onMessage(m)
				if (clock >= start && mine.player.reload <= 0) mine.fire(to.shells)
				mine.update(1 / 60, battle.time, to)
			}
			const { rate } = TANKS[id].gun.magazine
			const fired = ((shots.length - 1) * 1000) / (shots.at(-1) - shots[0])
			console.log(id, 'ping', rtt, 'ms:', fired.toFixed(1), 'of', rate, 'rounds a second')
			assert.ok(fired > rate * 0.92 && fired < rate * 1.05)
			battle.release()
		}
	} finally {
		performance.now = real
	}
} finally {
	await vite.close()
}
