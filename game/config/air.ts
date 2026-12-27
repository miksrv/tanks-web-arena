import type { BattleMode } from './match'
import type { ShapeDef } from './types'

/**
 * Aircraft (`game/air/`): one per side may be in the air at a time, taken by someone of the side coming back into a
 * battle (never at its start, never in the garage). It flies by the point the pilot looks at (the mouse aim of
 * War Thunder's arcade), carries one bomb and its guns, and gets both back by flying low over its own base.
 */
export const AIR = {
	/** The modes with aircraft, and with an anti-aircraft vehicle in each side (`TankDef.aa`). */
	modes: ['standard', 'encounter', 'assault', 'frontline', 'breakthrough'] as readonly BattleMode[],
	/** m over the ground at its base where it comes into the battle, and its speed there (× cruise). */
	spawnHeight: 140,
	spawnSpeed: 0.9,
	/** m over the ground it may climb to at most: the nose is held down above it. */
	ceiling: 320,
	/** m over the ground: lower is the ground (a crash); over a wood or a building, `obstacle` m more. */
	floor: 1.5,
	obstacle: 11,
	/** m inside the map's edge from which it turns back toward the middle on its own. */
	edge: 70,
	/** Over its own base: within `rearmRadius` m of its middle and below `rearmHeight` m over the ground. */
	rearmRadius: 110,
	rearmHeight: 90,
	/** The throttle's change per second while W or S is held (0 … 1). */
	throttleRate: 0.7,
	/** rad/s per rad of the nose off the aimed direction: how eagerly the aircraft turns toward it. */
	steer: 2.2,
	/** σ of a gun's spread, rad. */
	gunSpread: 0.007,
	/** m from the nose the guns converge at: the gun cross is drawn there. */
	gunRange: 350,
	/** The point the bomb lands on (`bombFall`): s per step, s at most. */
	fallStep: 0.05,
	fallMax: 14,
	/** A shot-down aircraft: its nose drops at `fallPitch` rad/s and it rolls at `fallRoll` rad/s until it strikes. */
	fallPitch: 0.5,
	fallRoll: 1.8,
	/** Share of the bots coming back that take the free aircraft. */
	botChance: 0.4,
	/** m an anti-aircraft bot opens fire on an aircraft at, and its aim error at 100 m for the least skilled. */
	aaRange: 550,
	aaError: 9,
	/** A pilot bot: m it takes on the enemy aircraft at, its bomb run's height and the height it never dives under. */
	dogfight: 600,
	runHeight: 130,
	pullUp: 45,
	/** The camera behind the aircraft: m back and up, and how far up and down the pilot may look (rad). */
	camera: { pitch: 0.12, distance: 22, height: 7, lookUp: 1.25, lookDown: 1.35, aimRange: 900 },
}

/**
 * An aircraft's hit box and what the armour reads off it: the fuselage and wings as one flat box `span` wide and
 * `length` long, no turret, no running gear.
 */
export function planeShape(length: number, span: number): ShapeDef {
	return {
		hullL: length,
		hullW: span,
		hullH: 1.6,
		trackH: 0,
		turret: false,
		tW: 0.01,
		tL: 0.01,
		tH: 0.01,
		tZ: 0,
		gunLen: 0.6,
		gunR: 0.02,
		openTop: false,
		hullLook: { outline: [] },
		running: { kind: 'truck', wheels: 0, wheelR: 0.3, axles: [] },
	}
}
