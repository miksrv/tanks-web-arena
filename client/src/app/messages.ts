import { HUD, MATCH, NAME_YOU } from '@game/config'
import { RAD_TO_DEG } from '@game/core/math'
import type { Terrain } from '@game/world/terrain'
import type { CaptureZone } from '@game/match/capture'
import type { Match, Outcome } from '@game/match/match'
import type { HitResult } from '@game/combat/armor'
import type { Tank } from '@game/tank/tank'
import { cap, clock, t } from '../i18n'
import {
	biomeName,
	hitPartName,
	hitZoneName,
	modeGoal,
	modeName,
	nationName,
	seasonName,
	tankName,
	vehicleName,
	weatherName,
} from '../i18n/names'
import { escape } from '../hud/dom'

/** Colours of the battle log (the table is `HUD.logColors`). */
export const COLOR = HUD.logColors

/** "башня", "нижний лист", "корпус (экран)" (turret, lower plate, hull (skirt)): where a hit landed, for the log and the battle report. */
export function hitPlace(hit: HitResult): string {
	if (hit.zone === 'screen') return t('battle.hit.screenPlace', { part: hitPartName(hit.part) })
	return hit.zone ? hitZoneName(hit.zone) : hitPartName(hit.part)
}
const r = Math.round

/** The player's own shell struck `hit`. */
export function playerHitText(hit: HitResult): { text: string; color: string } {
	const color = hit.penetrated ? COLOR.good : hit.ricochet ? COLOR.info : COLOR.warn
	if (hit.ricochet) return { text: t('battle.hit.ricochet'), color }
	// The barrel: nothing to go through (HE bursting there says its damage below)
	if (hit.part === 'gun' && hit.damage <= 0) return { text: t('battle.hit.barrel'), color }
	if (hit.penetrated) {
		const text = t('battle.hit.penetration', {
			damage: r(hit.damage),
			place: hitPlace(hit),
			armor: r(hit.effective),
		})
		return { text, color }
	}
	if (hit.damage > 0) return { text: t('battle.hit.he', { damage: r(hit.damage) }), color }
	return { text: t('battle.hit.noPen', { armor: r(hit.effective), angle: r(hit.angle * RAD_TO_DEG) }), color }
}

/** The player's tank was struck by `by`. */
export function hitTakenText(hit: HitResult, by: Tank): { text: string; color: string } {
	const color = hit.penetrated ? COLOR.bad : COLOR.info
	const place = hitPlace(hit)
	const vehicle = vehicleName(by.def)
	if (hit.ricochet) return { text: t('battle.hit.takenRicochet', { place }), color }
	if (hit.part === 'gun') return { text: t('battle.hit.takenBarrel', { vehicle }), color }
	if (hit.penetrated) return { text: t('battle.hit.takenPen', { place, damage: r(hit.damage), vehicle }), color }
	return { text: t('battle.hit.takenNoPen', { place, vehicle }), color }
}

/** "степь · лето · туман" (steppe · summer · fog): the map's country, season and weather for the battle intro. */
export function mapTitle(terrain: Terrain): string {
	return `${biomeName(terrain.archetype)} · ${seasonName(terrain.season)} · ${weatherName(terrain.weather)}`
}

/** The outcomes with a line of their own when nobody won (`battle.outcome.draw`); any other is "time is up". */
const DRAWN = ['destroyed', 'capture', 'reserves', 'points'] as const
const drawnBy = (o: Outcome) => DRAWN.find((d) => d === o) ?? 'time'

/** A circle changed hands (encounter, frontline, breakthrough): the line for the feed, as `team` sees it. */
export function takenText(z: CaptureZone, by: 0 | 1, team: 0 | 1): string {
	const ours = by === team
	if (z.point) return t(ours ? 'battle.taken.pointOurs' : 'battle.taken.pointTheirs', { point: z.label })
	if (z.home === team) return t(ours ? 'battle.taken.homeOurs' : 'battle.taken.homeTheirs')
	return t(ours ? 'battle.taken.enemyBaseOurs' : 'battle.taken.enemyBaseTheirs')
}

/**
 * A breakthrough's sector is taken and the clock has `seconds` more: the line every player is shown, as `team` sees it.
 */
export function sectorText(z: CaptureZone | undefined, attacker: 0 | 1, team: 0 | 1, seconds: number): string {
	const time = `+${clock(seconds)}`
	const won = team === attacker
	if (z?.label) return t(won ? 'battle.sector.taken' : 'battle.sector.lost', { sector: z.label, time })
	return t(won ? 'battle.sector.takenAny' : 'battle.sector.lostAny', { time })
}

/** The enemy has started on a circle: the warning for the log, as `team` sees it. */
export function threatText(z: CaptureZone, team: 0 | 1): string {
	if (z.point) return t('battle.threat.point', { point: z.label })
	if (z.home === 1 - team) return t('battle.threat.theirBase')
	return t(z.owner === -1 ? 'battle.threat.neutralBase' : 'battle.threat.ourBase')
}

/** A breakthrough: the sectors in the order they are fought over, and what else counts ('' in the other modes). */
function taskOf(m: Match, team: 0 | 1): string {
	const b = m.breakthrough
	if (!b) return ''
	// The zones lie in the order the sectors are fought over
	const order = m.capture.zones.map((z) => z.label)
	const note = t(team === b.attacker ? 'battle.brief.attackNote' : 'battle.brief.defenceNote')
	return `<small>${t('battle.brief.sectors', { order: order.join(' → '), note })}</small>`
}

/** A finished battle as one side sees it: won, lost or drawn, and why in one line. */
export function outcomeOf(
	winner: 0 | 1 | -1 | null,
	outcome: Outcome,
	team: 0 | 1,
): { result: 'win' | 'loss' | 'draw'; reason: string } {
	const draw = winner === -1 || winner === null
	const reason = draw
		? t(`battle.outcome.draw.${drawnBy(outcome)}`)
		: t(`battle.outcome.win.${outcome}`, { side: nationName(winner === 0 ? 'ussr' : 'germany') })
	return { result: draw ? 'draw' : winner === team ? 'win' : 'loss', reason }
}

/**
 * The screen over the field when the battle is over: the outcome in big letters and why in one line, while the camera
 * rises over the field. The numbers and the medals wait for the battle's summary; the line `.back` under it counts
 * down to it (`backText`), empty until the count starts.
 */
export function resultHtml(winner: 0 | 1 | -1 | null, outcome: Outcome, player: Tank): string {
	const { result, reason } = outcomeOf(winner, outcome, player.team)
	return (
		`<span class="outcome ${result}">${t(`battle.result.${result}`)}</span>` +
		`<small>${reason}</small><small class="keys next">${t('battle.result.next')}</small><small class="back"></small>`
	)
}

/** The count under the result: the battle's summary in `seconds`. */
export const backText = (seconds: number) => t('battle.result.back', { count: seconds })

/** What `team` is to do in this battle, in one line. */
function goalOf(m: Match, team: 0 | 1): string {
	const attacker = m.breakthrough ? m.breakthrough.attacker : 1 - m.defender
	return modeGoal(m.mode, team === attacker)
}

/**
 * The card in the middle before a battle, and for a moment on joining one under way: the mode, what the player's side
 * is to do, the map in small letters and `when` (the count, or the time left). A player who left everything random
 * learns here what fell out, without a word about the rules.
 */
function briefHtml(m: Match, terrain: Terrain, player: Tank, when: string, more = '', shown = FULL): string {
	return (
		`<div class="brief"><span class="kicker"${dim(shown[0])}>${mapTitle(terrain)}</span>` +
		`<span class="mode"${dim(shown[1])}>${cap(modeName(m.mode))}</span>` +
		`<div class="task"${dim(shown[2])}><span class="goal">${goalOf(m, player.team)}</span>` +
		`${taskOf(m, player.team)}${more}</div>${when}</div>`
	)
}

/** Every line of the card in full. */
const FULL: readonly number[] = [1, 1, 1]

/** How much of a line of the card shows (0…1), as a style; in steps, so the card is not rewritten every frame. */
const dim = (share: number) => (share >= 1 ? '' : ` style="opacity:${(Math.round(share * 20) / 20).toFixed(2)}"`)

/**
 * The battle the room before an online battle gathers for, inside its panel: the map, the mode, the side's task, and
 * the round's length and team size (`perSide`: vehicles on each side, bots in the seats nobody took).
 */
export function roomBriefHtml(m: Match, terrain: Terrain, player: Tank, perSide: number): string {
	return (
		`<span class="kicker">${mapTitle(terrain)}</span><span class="mode">${cap(modeName(m.mode))}</span>` +
		`<span class="goal">${goalOf(m, player.team)}</span>${taskOf(m, player.team)}` +
		`<span class="facts">${t('garage.room.facts', { clock: clock(m.roundLeft), side: perSide })}</span>`
	)
}

/**
 * The count before a battle. The card comes in over the camera's flight a line at a time (the map, the mode, the
 * side's task), and the count itself only for the last seconds (`HUD.messages.brief`).
 */
export function countdownHtml(m: Match, terrain: Terrain, player: Tank): string {
	const B = HUD.messages.brief
	const hint = player.def.gun.howitzer ? `<small class="keys">${t('battle.brief.artyHint')}</small>` : ''
	const into = MATCH.countdown - m.timer
	const shown = B.lines.map((at) => Math.min(1, Math.max(0, (into - at) / B.fade)))
	const count = `<span class="count"${dim(m.timer <= B.count ? 1 : 0)}>${Math.ceil(Math.min(m.timer, B.count))}</span>`
	return briefHtml(m, terrain, player, count, hint, shown)
}

/** Joining an online battle under way: the same card, with the time the battle has left. */
export function joinedHtml(m: Match, terrain: Terrain, player: Tank, roundLeft: number): string {
	const when = t('battle.brief.underway', { clock: clock(roundLeft) })
	return briefHtml(m, terrain, player, `<span class="when">${when}</span>`)
}

const leave = () => `<small class="keys">${t('battle.down.leave')}</small>`
const nextAlly = () => `<small class="keys">${t('battle.down.nextAlly')}</small>`
const knockedOut = () => `<span class="mode bad">${t('battle.down.knockedOut')}</span>`

/** The player's tank is knocked out: the camera stays on the wreck for `timer` more seconds. */
export function wreckHtml(timer: number): string {
	return (
		`<div class="brief">${knockedOut()}<small>${t('battle.down.watchIn')}</small>` +
		`<span class="count">${Math.ceil(timer)}</span>${leave()}</div>`
	)
}

/**
 * A mode with returns and no choice of the place: the player's tank is knocked out and will be back at the base in
 * `timer` seconds, or waits for it to be freed (`blocked`: an enemy is in the circle). `slim`: one line low on the
 * screen, the battle in view.
 */
// [no-air] begin
export function respawnHtml(timer: number, slim: boolean, blocked = false): string {
	// [no-air] end
	// [air] export function respawnHtml(timer: number, slim: boolean, blocked = false, air = ''): string {
	const wait = blocked && timer <= 0
	const held = `<small>${t('battle.down.baseHeld')}</small>`
	if (slim) {
		const back = wait ? held : `<small>${t('battle.down.returnIn', { seconds: Math.ceil(timer) })}</small>`
		// [no-air] begin
		return `${back}${nextAlly()}${leave()}`
		// [no-air] end
		// [air] return `${back}${air}${nextAlly()}${leave()}`
	}
	const back = wait
		? held
		: `<small>${t('battle.down.returnInBig')}</small><span class="count">${Math.ceil(timer)}</span>`
	// [no-air] begin
	return `<div class="brief">${knockedOut()}${back}${leave()}</div>`
	// [no-air] end
	// [air] return `<div class="brief">${knockedOut()}${back}${air}${leave()}</div>`
	// [air] }
	// [air]
	// [air] /**
	// [air]  * The choice of the side's aircraft while waiting to come back: what the player will come back in, and the key that
	// [air]  * changes it (or that the aircraft is up with someone else of the side).
	// [air]  */
	// [air] export function airHtml(want: boolean, free: boolean, plane: string, own: string): string {
	// [air] 	if (!free) return `<small>${t('battle.air.busy', { plane })}</small>`
	// [air] 	const line = want ? t('battle.air.backInPlane', { plane }) : t('battle.air.backInTank', { vehicle: own })
	// [air] 	const key = want ? t('battle.air.keyTank') : t('battle.air.keyPlane', { plane })
	// [air] 	return `<small>${line}</small><small class="keys">${key}</small>`
}

/** The slim lines low on the screen while the dead player watches a teammate: one thing per line. */
export const spectateHtml = () => `<small>${t('battle.down.watching')}</small>${nextAlly()}${leave()}`

/** The line in the feed for a vehicle knocked out (`by` who, if anyone). */
export function killHtml(dead: Tank, by: Tank | null): string {
	const killer = by
		? t('battle.kill.killer', { name: escape(tankName(by.name)), vehicle: vehicleName(by.def) })
		: t('battle.kill.someone')
	const vehicle = vehicleName(dead.def)
	const lost = dead.detonated ? t('battle.kill.rack', { vehicle }) : vehicle
	// The player is "you" in its own words, not a name put into the third person
	if (dead.name === NAME_YOU) return t('battle.kill.lineYouDied', { killer, vehicle: lost })
	if (by?.name === NAME_YOU)
		return t('battle.kill.lineYouKilled', {
			yours: vehicleName(by.def),
			victim: escape(tankName(dead.name)),
			vehicle: lost,
		})
	return t('battle.kill.line', { killer, victim: escape(tankName(dead.name)), vehicle: lost })
}
