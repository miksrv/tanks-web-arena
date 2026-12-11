// What the simulation names by id, in the player's language: vehicles, sides, classes, modes, the map, shells,
// medals, team signals, the server's refusals and the names it gives (`game.json`). `game/` and the ranked server
// never carry text: a new id there is a key here.

import type { SignalLabel, SignalNote, Sent } from '@game/ai/comms'
import type {
	AmmoId,
	Archetype,
	BattleMode,
	Nation,
	RankId,
	Role,
	SeasonId,
	TankDef,
	Weather,
	WeatherChoice,
} from '@game/config'
import type { Part, Zone } from '@game/combat/armor'
import type { CaptureZone } from '@game/match/capture'
import {
	CAREER_MEDAL_IDS,
	MEDAL_IDS,
	type CareerMedal,
	type CareerMedalId,
	type Medal,
	type MedalId,
} from '@game/match/medals'
import type { RefusalCode } from '@game/protocol'
import { num, t } from '.'

// i18next checks literal keys; these are built from ids, each a key of its table in `game.json`
type Lookup = (key: string, opts?: Record<string, unknown>) => string
const tr = t as unknown as Lookup

export const vehicleName = (def: TankDef) => tr(`game.vehicles.${def.id}`)
export const nationName = (n: Nation) => t(`game.nations.${n}`)
export const rankName = (r: RankId) => t(`game.ranks.${r}`)
export const roleName = (r: Role) => t(`game.roles.${r}`)
export const roleNote = (r: Role) => t(`game.roleNotes.${r}`)
/** The mode's name, in small letters (`cap` for a title). */
export const modeName = (m: BattleMode) => t(`game.modes.${m}`)
export const modeNote = (m: BattleMode) => t(`game.modeNotes.${m}`)
export const seasonName = (s: SeasonId) => t(`game.seasons.${s}`)
export const biomeName = (a: Archetype) => t(`game.biomes.${a}`)
export const weatherName = (w: Weather) => t(`game.weather.${w}`)
export const weatherChoiceName = (w: WeatherChoice) => t(`game.weatherChoices.${w}.name`)
export const weatherChoiceNote = (w: WeatherChoice) => t(`game.weatherChoices.${w}.note`)
export const ammoName = (a: AmmoId) => t(`game.ammo.${a}`)
export const hitPartName = (p: Part) => t(`game.hitParts.${p}`)
export const hitZoneName = (z: NonNullable<Zone>) => t(`game.hitZones.${z}`)
export const armorZoneName = (z: NonNullable<Zone>) => t(`game.armorZones.${z}`)

/** What a side is to do in a mode: a mode where attack and defence differ has a line for each. */
export function modeGoal(m: BattleMode, attacking: boolean): string {
	if (m === 'assault' || m === 'breakthrough') return t(`game.modeGoals.${m}.${attacking ? 'attack' : 'defence'}`)
	return t(`game.modeGoals.${m}`)
}

/** A medal's name by its id; anything else (a record kept before the ids) as it was kept. */
export const medalName = (id: string) =>
	MEDAL_IDS.includes(id as MedalId) || CAREER_MEDAL_IDS.includes(id as CareerMedalId)
		? tr(`game.medals.${id}.name`)
		: id

/** What a medal of this battle was for. */
export function medalWhy(m: Medal): string {
	if (m.count === null) return tr(`game.medals.${m.id}.${m.id === 'invader' ? 'whyBase' : 'why'}`)
	return tr(`game.medals.${m.id}.why`, { count: m.count })
}

/** What a medal of a career was for: the total it was given at. */
export const careerMedalWhy = (m: CareerMedal) => tr(`game.medals.${m.id}.why`, { n: num(m.count) })

/**
 * A tank's name as the player reads it: a person's or a bot's own, or what the game calls one without a name (the
 * player offline, an online guest by number, a bot with no call sign left: `NAME_YOU`, `guestName`, `NAME_BOT`).
 */
export function tankName(name: string): string {
	if (!name.startsWith('#')) return name
	if (name === '#you') return t('game.names.you')
	if (name === '#bot') return t('game.names.bot')
	return t('game.names.guest', { n: name.slice(1) })
}

export const signalLabel = (l: SignalLabel) => t(`game.signals.labels.${l}`)
export const signalNote = (n: Exclude<SignalNote, ''>) => t(`game.signals.notes.${n}`)

/** A circle as a signal names it for `team`: a point by its letter, a base as ours or the enemy's. */
function zoneSay(z: CaptureZone, team: 0 | 1): string {
	if (z.point) return t('game.signals.say.capturePoint', { point: z.label })
	const enemy = z.home === 1 - team || z.owner === 1 - team
	return t(enemy ? 'game.signals.say.captureEnemyBase' : 'game.signals.say.captureBase')
}

/** A signal's line in the feed, without the sender's name. */
export function signalText(s: Pick<Sent, 'say' | 'on' | 'zone' | 'by'>): string {
	const vehicle = s.on ? vehicleName(s.on.def) : ''
	switch (s.say) {
		case 'capture':
			return s.zone ? zoneSay(s.zone, s.by.team) : t('game.signals.say.move')
		case 'holdPoint':
			return t('game.signals.say.holdPoint', { point: s.zone?.label ?? '' })
		default:
			return tr(`game.signals.say.${s.say}`, { vehicle })
	}
}

export const refusalText = (code: RefusalCode) => t(`game.refused.${code}`)
