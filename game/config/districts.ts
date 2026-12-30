/**
 * The districts a map may have besides its town, factory and villages (`world/terrain/districts.ts`). An airfield or a
 * railway station stands in the centre in place of the town; a quarry and a fortified position stand off in the
 * country. None of them is the quarter of `QUARTER`, and none grows with a point's circle: they are the same in every mode.
 */
export const DISTRICTS = {
	/** Odds in the centre, where the map allows it (an airfield: no river and no railway; a station: a railway through the centre). */
	centre: { airfield: 0.3, station: 0.55 },
	/** The same round the one point of an assault or an encounter: the quarter is the usual thing there. */
	atPoint: { airfield: 0.15, station: 0.25 },
	/** Odds of each off in the country. */
	country: { quarry: 0.4, fort: 0.4 },
	airfield: {
		runway: 340, // m long
		half: 15, // m, half its width
		aside: 60, // m from the district's middle to the runway's middle line
		blend: 45, // m past its edge the ground comes back to the relief
		roadClear: 25, // no road nearer the runway's edge; one that would cross goes round its end
		baseClear: 120, // m from a base to the runway, at least
		edge: 25, // m short of the mountains' foot, at least
		turn: 0.5, // rad: how far off the line across the map it may lie
		hangars: [-66, -33, 33, 66] as const, // m along the runway: where a hangar may stand
		hangar: { w: 24, d: 20, h: 7.5 },
		huts: [-62, -34, 34, 62] as const, // the barracks behind them
		houses: [-48, -16, 16, 48] as const, // and the staff's houses behind those
		tower: [
			[15, 19],
			[-15, 19],
			[36, 19],
			[-36, 19],
			[14, -8],
			[-14, -8],
		] as const, // m along and toward the runway: the control tower takes the first with room
		pale: 0.45, // how far the runway's packed earth is from a road's paint toward sand
		wrecks: [2, 3] as const, // burnt-out aircraft on the apron
		fuel: 3, // drums of the fuel store
	},
	station: {
		reach: 25, // m: the centre is no farther from the line
		half: 66, // m each way along the line: the sidings
		track: 5.2, // m between two lines
		lines: [1, 2] as const, // sidings beside the main line
		wagons: [2, 4] as const, // single wagons standing on them
		house: { w: 24, d: 9.5 }, // the station building
		sheds: [1, 2] as const, // goods sheds beyond the sidings
		huts: 3, // small plank huts about it, at most
		street: 30, // m from the line to the street behind the station
	},
	quarry: {
		r: 64, // m: its ground
		floor: 0.4, // of `r`: the level floor
		rim: 0.72, // of `r`: where its sides come up to the level ground round it
		depth: 4.5, // m, a dry one
		flooded: 0.4, // of them stand in water, where the ground is low enough for it (as a lake's is)
		bank: 4.3, // m over the water: the ground round a flooded one
		water: 0.8, // m of water over a flooded one's floor: a vehicle wades it
	},
	paint: { aircraft: '#5a6048', burnt: '#2d2b28', windsock: '#c8643a' },
	fort: {
		r: 58, // m: its ground
		routeClear: 12, // m from a road or a lane to a pillbox, as for the map's other bunkers
		pillboxes: 3,
		arc: 34, // m between two pillboxes across its front
		belt: [20, 25] as const, // m before the pillboxes: the two rows of obstacles
		trench: 14, // m, one length of the parapet between the pillboxes
		dugouts: 2,
	},
}
