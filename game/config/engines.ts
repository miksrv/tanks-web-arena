/** An engine and its gearbox, as the drive (`game/tank/drive.ts`) and the exhaust smoke know them. */
export interface EngineSpec {
	/** 0…1: how black its smoke is under load (a petrol engine's is thin). */
	diesel: number
	/** Petrol-electric drive (Ferdinand): no gears to shift. */
	electric?: boolean
	/** Gears the revs climb through on the way to top speed. */
	gears: number
}

export const ENGINES = {
	/** GAZ-202 petrol six (T-60). */
	gaz: {
		diesel: 0.2,
		gears: 4,
	},
	/** Two GAZ sixes in line (T-70, SU-76M). */
	gazTwin: {
		diesel: 0.2,
		gears: 4,
	},
	/** ZiS-5 lorry six (BM-13). */
	zis: {
		diesel: 0.3,
		gears: 4,
	},
	/** V-2-34 diesel V12, 500 hp (T-34 and the guns on its chassis). */
	v2: {
		diesel: 0.85,
		gears: 4,
	},
	/** V-2K / V-2-IS, 600 hp, pulling 45 tonnes (KV, IS and their guns). */
	v2Heavy: {
		diesel: 0.95,
		gears: 5,
	},
	/** Maybach HL 62 / HL 66 petrol six (Pz. II, Luchs, Wespe). */
	maybachSix: {
		diesel: 0.12,
		gears: 5,
	},
	/** Praga EPA six (Marder III on the 38(t) chassis). */
	praga: {
		diesel: 0.2,
		gears: 5,
	},
	/** Opel lorry six on a half-track (Panzerwerfer 42). */
	opel: {
		diesel: 0.2,
		gears: 5,
	},
	/** White 160AX petrol six of the M3 half-track (T48). */
	white: {
		diesel: 0.22,
		gears: 4,
	},
	/** GM 6046: two two-stroke diesel sixes with blowers (M4A2 Sherman), a high even howl over a diesel rattle. */
	gm6046: {
		diesel: 0.6,
		gears: 5,
	},
	/** Maybach HL 120 petrol V12, 300 hp (Pz. III, Pz. IV and everything built on them). */
	hl120: {
		diesel: 0.14,
		gears: 6,
	},
	/** Maybach HL 210 / HL 230 petrol V12, 650–700 hp (Tiger, Panther, Sturmtiger): a smooth howl. */
	hl230: {
		diesel: 0.1,
		gears: 7,
	},
	/** Two HL 120 driving generators and electric motors (Ferdinand). */
	porsche: {
		diesel: 0.14,
		electric: true,
		gears: 1,
	},
} satisfies Record<string, EngineSpec>

export type EngineId = keyof typeof ENGINES
