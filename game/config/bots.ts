export const BOTS = {
	skillMin: 0.2,
	skillMax: 0.85,
	/**
	 * Bots with no person on their side, facing a side that has people, are this much more skilled for each person
	 * there, no more than `rivalEdgeMax` (and never over `skillTop`): a person outplays a bot, and the side without
	 * one makes up for it.
	 */
	rivalEdge: 0.1,
	rivalEdgeMax: 0.3,
	/**
	 * A hard battle, rolled for each battle (`chance`): the bots of the side facing the person who set the battle up
	 * are `skill` more skilled on top of the edge above, and their vehicles are `levels` (from, to) above that
	 * person's vehicle. Otherwise they are levelled around it like the person's own side (`TUNING.botSpread`).
	 */
	hard: { chance: 0.5, skill: 0.15, levels: [1, 3] as const },
	skillTop: 0.95,
	aimErrorMax: 1.6, // m at skill 0 (×(1 − skill))
	/** Reticle bloom a bot fires at: aimBloomMax − aimBloomSkill × skill (skill 0.2 → 0.65, 0.85 → 0.33). */
	aimBloomMax: 0.75,
	aimBloomSkill: 0.5,
	reactionMin: 0.4, // s before a bot fires once the reticle has settled
	reactionMax: 1.8,
	/** s before a bot reacts to a broken track / an engine fire with its consumable, × (1.3 − skill). */
	repairDelay: [1.5, 4] as const,
	extinguishDelay: [1, 3] as const,
	medkitDelay: [3, 8] as const,
	engageRange: 330,
	/** A tank destroyer is the sniper: it takes targets from farther, lays finer and waits for a closer circle. */
	td: { reach: 1.3, aimError: 0.5, settle: 0.7 },
	retreatHp: 0.28,
	/** A target with no more health than our shot's damage × margin is worth ×score of its distance: finish it. */
	oneShotMargin: 0.9,
	oneShotScore: 0.7,
	/**
	 * A bot's temperament, rolled once for the battle beside its skill: `cautious` and `aggressive` are the shares of
	 * each (the rest are steady). It is one number, the bot's boldness (−1 cautious, 0 steady, +1 aggressive), and it
	 * shifts what the bot already does, each by its share below × the boldness.
	 */
	temper: {
		cautious: 0.25,
		aggressive: 0.3,
		hurt: 0.35, // the health at which it falls back or goes for a repair: lower for a bold one
		range: 0.15, // its preferred fighting distance: shorter for a bold one
		patience: 0.4, // how long a strike tank holds a quiet centre before pushing on: shorter for a bold one
		lead: 0.4, // how far a medium runs ahead of its group: farther for a bold one
	},
}

/** Bot behaviour tunables, one group per module of `game/ai`. Units: metres, seconds, radians. */
export const BOT_AI = {
	/** Obstacle avoidance, traffic and unsticking. */
	avoidance: {
		stuckTime: 2.5, // s of no progress before backing out
		edgeBand: 20, // m along the edge of the map the bots take for a wall
		// The steepest climb (rise per metre, ≈ 18°) a bot starts up off its lanes: beyond it a hull crawls at a fifth
		// of its speed long before the slope becomes a wall (`DRIVE.maxSlope`), which is as good as being stuck
		climb: 0.33,
		climbLane: 7, // m from a bot lane within which only the physics' own limit holds: the lanes are laid to be driven
		climbLook: 3, // hull lengths ahead the ground is checked for such a climb
		// Woods on the way (`roundWoods`): a leg passing the centre closer than `woodsCut` × the wood's radius goes round it
		woodsCut: 0.85,
		woodsClear: 14, // m outside the wood's edge: where the way round it runs
		woodsRoad: 9, // m: a leg this close to a road or a lane inside the wood follows that through it
		fallenBridge: 10, // m past a fallen bridge's deck ends: a route with a waypoint there is planned anew by another crossing
		lakeReach: 1.35, // × a lake's radius: how far its water can reach (its shore is noisy); a leg cutting that goes round
		// A wood is no place to stand, and a hull in one is past steering round its trees: within `woodsIn` × a wood's
		// radius of its middle (off the roads and lanes through it) no spot is picked, and a hull heavy enough to fell
		// trees there stops steering round them and rams its way out
		woodsIn: 0.92,
		lakeProbe: 0.3, // m of water in a lake that the steering takes for a wall (deeper than a ford is shallow)
		// Milling about: a bot that has wanted to drive for `millTime` s and is still within `millDistance` m of where
		// it was (swerving to and fro at a house, a rock or a wreck that lies across its way) is stuck too
		millTime: 8,
		millDistance: 6,
		reverseTime: 3, // s of backing out (or pivoting) after getting stuck
		stuckEventsToReroute: 3, // times stuck in a row before the route is redirected
		stuckClearDistance: 15, // m away from where it last got stuck that wipe the count of times stuck
		tankCone: 0.9, // rad: half-angle of the cone ahead in which another tank counts as being in the way
		yieldMax: 3, // s: longest a bot gives way to the same traffic before it drives around it instead
		yieldCooldown: 2.5, // s before it gives way again
		sideHold: 1.5, // s a chosen side for swerving around a building or a rock is kept (no left–right dithering)
	},
	/** The bot's core: targets, waypoints, reacting to hits, resupply. */
	core: {
		retarget: 1.2, // s between target re-evaluations
		retargetAfterHit: 1.5, // s
		waypointRadius: 10, // m
		evadeTime: 2.2, // s
		hitShift: 28, // m aside a holding bot moves its spot after a hit from an enemy it cannot see
		holdBlindShift: 6, // s the target may stay hidden from a holding bot's gun before it shifts toward it
		resupplyDone: 0.9, // share of the load (and of its hit points) at which a bot at a station goes back to the fight
		resupplySpot: 8, // m around a supply station: well inside the radius where shells are loaded
		repairBelow: 0.35, // share of its hit points below which a bot goes to a station to be repaired
		repairGiveUp: 10, // s a bot stocked up at a station waits under fire for a repair that cannot start, then fights on
		repairRetry: 40, // s after giving a repair up before the bot goes to a station for one again
		/**
		 * A top-up: with no enemy in sight and no errand, a bot short of shells or hit points (below `topUpBelow`) drives
		 * to a working station of its side within `topUpReach`, stands there up to `topUpStay` s (until full) and goes
		 * back to its plan; an enemy seen on the way or there ends it. Not again for `topUpRetry` s.
		 */
		topUpBelow: 0.85,
		topUpReach: 150, // m
		topUpStay: 20, // s
		topUpRetry: 60, // s
		stationAmmo: 0.4, // share of the load a bot keeps: below it, no shells on an enemy supply station
		stationSplash: 4, // m: the splash a gun without its own (`splash`) is reckoned with near a teammate…
		stationClear: 4, // …and m more: no shells on a target (a tank, a station) with a teammate that close to it
		stationRecheck: 0.75, // s between a bot's looks for an enemy station to shell (the line-of-sight checks are dear)
		/**
		 * Breaking contact (falling back hurt, off to a station): with its target within `backOutRange` the bot backs
		 * away for the first `backOut` s, front to the enemy, and only then turns round. Scouts just run.
		 */
		backOut: 4,
		backOutRange: 220,
	},
	/** Team tactics: defence, captures, the late game. */
	team: {
		updateInterval: 0.4, // s
		leadFresh: 45, // s: a last sighting older than this is no lead any more, the hunt sweeps the map instead
		/**
		 * «Рубеж» (Line): bots sent back to drive the enemy out of our base (it closes the base to our returns), at least
		 * this many, and more until they outweigh the enemies in it (ratings summed). The modes with a plan (`modes/`) defend their circles by it.
		 */
		defenders: 2,
		/** Share of idle bots that go and take a base instead of looking for the enemy, by battle mode. */
		captureChance: { skirmish: 0, standard: 0, encounter: 1, assault: 1, frontline: 1, breakthrough: 1 },
		captureChanceLate: { skirmish: 0, standard: 0, encounter: 1, assault: 1, frontline: 1, breakthrough: 1 },
		/** The enemy is "thinned out" (scouts raid, everyone closes in) at this share of its starting strength or less. */
		fewEnemies: 0.6,
		lateTime: 120, // s into the battle after which everyone closes in anyway, so the round does not drag on
		/**
		 * A strike group's front is where its leading tanks are: one more than this far (m) behind the furthest of
		 * them (just back from its base, gone astray) is not waited for and does not pull the group's centre back.
		 */
		straggler: 170,
		/** Fire is concentrated: a target is this share nearer for each teammate already on it (two at most count). */
		focusFire: 0.1,
	},
	/**
	 * A frontline: the team deals its bots out over the five points by one of several tactics, picked at random for
	 * the battle (`game/ai/modes/frontline/tactics.ts`), and deals them again as points change hands.
	 */
	front: {
		assignInterval: 1.5, // s between two deals
		threatRange: 90, // m from a point: a seen enemy this close is after it
		maxDefenders: 4, // bots sent to one threatened point at most (one more than the enemies there weigh, in our tanks)
		minAttack: 2, // bots that keep going for the points not ours, however hard the ones we hold are pressed
		baseAfter: 2, // middle points to hold before anyone goes for the enemy base
		keepJob: 0.3, // × the travel time to a threatened point for a bot whose point it already is
		scoutFar: 1.4, // × the distance for a scout choosing a point: the middle one and the bases count as farther
		scoutSafe: 130, // m: a seen enemy this close to a point (or one in it) keeps the scout off it
		scoutAhead: 60, // m past the point (toward the enemy) a scout kept off it watches from…
		scoutFlank: 140, // …and this far off to the side of it
		leaveFight: 1.6, // × contactRange: a fight with a target farther than this is left for the point
		homeWeight: 3, // weight of our own base once the enemy holds it: getting it back comes first
		finalPush: 75, // s before the end everyone closes in
		contactRange: 110, // m: an enemy this close on the way to a point is fought first; farther ones are shot from short halts
		coverBack: 170, // m short of its point (toward our base) a tank destroyer takes its firing spot
		guardRing: 80, // m around a held circle its guards take their spots (an encounter, an assault's defence)
		// A tank destroyer leaves its firing spot for the circle only when told (a rush of the whole side, the final
		// push) or when the circle is left to it: s there with nobody in reach, with no tank of ours alive to take it…
		coverIdle: 12,
		coverIdleBacked: 45, // …and with such tanks alive, and then only into a circle nobody of the enemy is seen near
		relocateCooldown: 12, // s between two moves of a tank destroyer flushed out of its firing spot
		/**
		 * The way to a circle to take, by the side's tactic (`modes/point.ts`): a bot told to come round a flank drives
		 * to a spot `flankWide` m off the circle's side (`flankBack` m short of it) and turns in from there. Only from
		 * farther than `flankFrom` m: nearer, the straight way is the only one.
		 */
		flankWide: 190,
		flankBack: 30,
		flankFrom: 260,
		forwardRing: 150, // m around a held circle its guards stand with the tactic that meets the enemy ahead of it
		/**
		 * A side that goes in by groups (a tactic with `together`, `modes/pushes.ts`): its tanks gather at a rally point
		 * out of the fight and drive in from there as one, without a halt on the way.
		 */
		gather: {
			range: 230, // m from the circle to the rally point
			flankTurn: 1.1, // rad round the circle from the straight way to the rally point of a group that comes round a flank
			spread: 50, // m around the rally point within which a tank has arrived
			shelter: 35, // m around it a tank looks for a spot out of the circle's sight
			share: 0.6, // of the side's tanks (artillery not counted) at the rally point: the group goes…
			least: 2, // …and never fewer than this many
			maxWait: 20, // s after the first one came the group goes with those that are there…
			loneWait: 40, // …and a tank still alone goes by itself
			noReturn: 60, // m from the circle's edge: nearer, a tank left alone drives on into it, farther it turns back
			ahead: 15, // m nearer the circle than its group's mean: the tank slows down…
			pace: 0.5, // …to this share of the throttle
			straggler: 80, // m behind the leader: a tank so far back is not waited for
		},
		chargeFire: 120, // m: on the way in a tank fires on the move, unaimed, at an enemy this close, and never stops for a shot
		shiftSpot: [6, 11], // s between two changes of the spot in a circle being taken, for a tank under fire there
	},
	/** The gunfight: firing positions and cover. */
	fight: {
		idealRange: { light: 150, medium: 170, td: 270, heavy: 120, spg: 120 }, // m, preferred engagement distance by class
		closeIn: 0.7, // late in the battle the preferred range shrinks to this share
		tooClose: 50, // m inside the preferred range: all but heavies back off to open it
		firePosInterval: 9, // s between re-picks of a firing position…
		firePosBlind: 2.5, // …sooner when the target stays hidden from it this long, s
		flankAfter: 3, // s of holding fire on a hopeless plate before the firing spot moves round to a flank
		flankTurn: 0.7, // rad round the target the flanking spot moves, away from its front
		/**
		 * A medium whose target is busy with a teammate works round to its side the same way, one `flankTurn` at each
		 * new firing spot, unless the enemy has anyone seen within `packClear` m of that spot.
		 */
		packClear: 120,
		duckMinReload: 3, // s: guns that reload faster keep shooting from the spot instead of ducking into cover
		reverseSpeed: 1.5, // m/s, rough, to time the way back out of cover
		faceArc: 0.45, // rad: a turreted tank standing still turns its hull (front armour) to within this of the threat
	},
	/** Scoring of spots to stand on. */
	/** A capturer's or a defender's spot inside a circle (`spotInZone`): on a point's natural ground, behind cover. */
	zoneSpot: {
		tries: 16, // candidate spots (each a line-of-sight probe)
		reach: 0.8, // × the circle's radius: how far from its centre
		maxSlope: 0.3,
		coverReach: 14, // m toward the enemy base the probe for cover runs
		coverHeight: 1.3, // m above the ground: about the middle of a hull
		coverBonus: 10, // score for a spot behind cover
		crowdPenalty: 20, // score lost by a spot closer than `positions.crowdDist` to a friend's
		jitter: 3, // random score, so equal spots are picked at random
	},
	positions: {
		slopeWeight: 120, // how much a spot on a slope is worth losing per unit of gradient (m of the score)
		heightWeight: 2.5, // vantage scoring: metres of score per metre of height gained over the start point
		/** Tank destroyers snipe: height counts this many times more for them (a long view, a hull-down aimed shot). */
		tdHeight: 2.2,
		losBonus: 60, // m of the score for a view of the watched point
		bushBonus: 25, // m of the score for a bush to hide in
		crowdDist: 12, // m: closer than this to a friend's spot is taken
		maxCandidates: 32, // each costs a line-of-sight probe
		eye: 2.4, // m above the ground for vantage line-of-sight probes
	},
	/** Gunnery. */
	gunner: {
		// Ground bursts by AA crews: metres, seconds of fire and seconds to correct the aim.
		aaBurst: { close: 100, far: 220, long: 0.85, medium: 0.6, short: 0.4, pause: 0.45, interruption: 0.32 },
		aimErrorReroll: 1.5, // s
		hiddenScore: 2.2, // × a target's score (lower is better) with no line of fire to it
		/** With no target the turret sweeps: rad to each side of the hull's heading, s per full sweep, m to the aim point. */
		scan: { arc: 0.85, period: 7, reach: 150 },
		watchLost: 7, // s the gun stays on the spot where its target went out of sight before it sweeps again
		minReaction: 0.3, // s after a target appears
		artyMinRange: 60, // m
		artyMaxReach: 0.95, // × HOWITZER.maxRange: the farthest a bot's artillery fires (and picks targets)
		artyMaxMovingSpeed: 2.5, // m/s: faster targets are not worth a slow shell
		mortarMinRange: 0.6, // × the blast radius: closer than this a rocket mortar holds its fire
		hopelessPenChance: 0.12, // a skilled gunner holds fire on a plate it goes through less often than this…
		hopelessWait: 10, // …for at most this many s (while the driver looks for a better angle), then fires anyway
		sightInterval: 0.12, // s between line-of-fire probes to the target
		freeSwap: 0.4, // s: a shell swap that adds at most this to the reload is made at once, a dearer one waits
		/** rad: a long arc magnifies elevation errors, so a howitzer waits until the barrel is right on. */
		artyPitchTolerance: 0.006,
		scoutFinishHp: 0.25, // scouts give their position away for a target this weak: it may die
		sideOn: 0.75, // |cos| of our bearing off the target's heading below which its side (and running gear) faces us
		/**
		 * The reticle never closes on the move: a bot with a shot lined up stops to let it settle, fires and drives on.
		 * The halt lasts at most `haltTime` s to brake plus `haltAim` × the gun's aim time (with the crew), and the
		 * next one may begin `haltGap` s after it ends.
		 */
		haltTime: 1,
		haltAim: 1.5,
		haltGap: 4,
		haltSpeed: 1, // m/s: slower than this the bot is standing anyway
		/**
		 * A scout's harassing fire: at a target this close (m) it shoots on the move as fast as the gun loads, with the
		 * reticle this wide open, whatever the plate (its rack is deep); farther off it waits for a track to show.
		 */
		snapRange: 250,
		snapBloom: 16, // = DRIVE.maxBloom: it does not wait for the reticle at all
		snapLaying: 3, // × the usual tolerance of the turret's and the gun's laying before such a shot
		/**
		 * A scout's choice of where to put a shell (`weakSpots`): the running gear while the track is whole, otherwise
		 * the plate it goes through best (the turret ring and the engine count a little extra). A spot worth less than
		 * `worthMin` is no shot at all (unless the target is nearly done).
		 */
		weak: {
			every: 0.4, // s between two looks for the spot
			retrack: 1, // s left of a broken track at which the scout lays on the running gear again
			ringBonus: 0.25, // × more for a plate low on a turret whose ring is still whole
			engineBonus: 0.15,
			worthMin: 0.25,
		},
	},
	roles: {
		common: {
			seekIdle: 10, // s at the end of the route with nobody in reach before going to look for the enemy
			/** Late in the battle (enemy thinned out, or two minutes gone) the idle waits shrink to this share. */
			lateIdle: 0.35,
		},
		/** Strike group tanks: mediums and heavies. */
		strike: {
			contactRange: 180, // m: contact closer than this while moving up turns into a fight
			regroupMinProgress: 80, // m: nobody waits for the group while still leaving the base
			regroupHysteresis: 12, // m: resume once this far back inside the allowed lead (no stop-go at the limit)
			regroupMax: 25, // s waiting for the group before going on anyway
			regroupCooldown: 15, // s
			centreIdle: 12, // s a strike group holds the centre with nobody in reach before pushing on along its lane
		},
		medium: {
			leadMax: 45, // m a medium may run ahead of the rest of its strike group before it stops to wait
		},
		heavy: {
			supportGap: 20, // m behind the mediums the heavies keep while moving up…
			engagedLead: 10, // …in a fight they may come up level (+ this), m
			leadMax: 45, // m, with no mediums left in the group: as far ahead of the rest as a medium may go
		},
		light: {
			danger: 110, // m: an enemy this close is reason enough to move off
			raidArrived: 30, // m from the artillery's last sighting: the raid is there
			contactRange: 230, // m: a scout only fights (when it fights at all) closer than this
			slipCooldown: 5, // s between two slips away from danger (a shot always moves it at once)
			pause: [2, 5] as const, // s a scout stops at a lookout before driving on
			raidReplan: 10, // s between re-plans of a raid route (the enemy artillery may have moved)
			flank: 150, // m off the straight line a raid swings round a flank
			sneakChance: 0.7, // share of battles a scout starts by going round the edge of the map into the enemy rear
			edgeMargin: 55, // m from the foot of the mountains its way round runs
			raidRest: 30, // s after a raid found no artillery before it looks for it again
			prowl: [70, 230] as const, // m from the enemy base toward the middle: where it lurks in their rear
			pointCheck: 3, // s between its looks for a point nobody guards (a frontline)
			crowdScore: 0.6, // × more of its distance per other seen enemy within `passBy.crowd` of a target: it picks lone ones
			/** Driving past a lone target, firing on the move all the way and never stopping. */
			passBy: {
				start: 170, // m: a lone target this close is worth driving past
				crowd: 100, // m: another seen enemy within this of the target or of the scout, and the target is not lone
				hp: 0.5, // the scout's own health share below which it does not start…
				leaveHp: 0.35, // …and below which it turns away
				side: 40, // m off the target's side the way past runs…
				beyond: 90, // …and on this far past it
				cooldown: 15, // s before it drives past a target again
			},
		},
		td: {
			/** Contact closer than this (m) while moving up turns into a fight; from an ambush spot it shoots from there. */
			contactRange: 230,
			relocateCooldown: 12, // s between two moves after being flushed out of a hiding spot
			followCheck: 6, // s between checks on its group
			followBehind: 80, // m behind the group it sits
			followSlack: 50, // m the group may get away before it follows
		},
		spg: {
			danger: 90, // m: an enemy this close sends the artillery back toward the base
			tiltRelocate: 3, // s the gun may be stuck at its elevation stop before moving to level ground
			hitMove: 50, // m aside it moves after a hit, its firing spot found out…
			hitCooldown: 15, // …at most once in this many s
			// Every mode where the enemy has a base: blind shots into it while the tanks go to their positions, until
			// the first enemy is spotted
			openingShots: [2, 3] as const,
			openingTime: 60, // s into the battle after which the barrage is given up
			openingScatter: 8, // m off its mark a blind shot is aimed (the mark is not seen)
			openingStationClear: 18, // m a blind shot's mark keeps from an enemy supply station (its splash and dispersion)
			// Now and then, with nothing to shoot at, it shells a bridge to bring it down: once every `bridgeEvery`
			// s on the average, `bridgeShots` shells at a standing bridge in reach with no friend on it
			bridgeEvery: 150,
			bridgeShots: [3, 5] as const,
			bridgeClear: 30, // m from the bridge's deck (anywhere along it) a friend must be for it to fire, at every shot
		},
	},
}
