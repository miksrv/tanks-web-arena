import { BOTS } from '../config'
import type { Tank } from '../tank/tank'
import type { BotBrain } from './bot'

/**
 * A person outplays a bot, so the bots of a side with nobody on it, facing a side with a person, are a little more
 * skilled, the more so the more people it faces (`BOTS.rivalEdge` each); with people on both sides, or on neither, no
 * bot is. In a hard battle (`BOTS.hard`, `Match.hard`) such a side is more skilled still. Called whenever a seat
 * changes hands.
 */
export function rivalEdge(bots: BotBrain[], tanks: Tank[], hard = false) {
	const people = [0, 1].map((team) => tanks.filter((t) => t.isPlayer && t.team === team).length)
	for (const b of bots) {
		const faced = people[b.tank.team] ? 0 : people[1 - b.tank.team]
		const edge = Math.min(BOTS.rivalEdgeMax, BOTS.rivalEdge * faced) + (hard && faced ? BOTS.hard.skill : 0)
		b.skill = b.gunner.skill = b.kits.skill = Math.min(BOTS.skillTop, b.ownSkill + edge)
	}
}
