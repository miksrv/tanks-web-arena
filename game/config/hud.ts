/** HUD timings, sizes and colours, one group per `client/src/hud` module. */
export const HUD = {
	/**
	 * The battle screen's typeface (bundled: `@fontsource-variable/roboto`) for what is drawn on a canvas, after the
	 * size: semi-condensed is the 87.5% width of `--hud-stretch` in index.html.
	 */
	font: "'Roboto Variable', Roboto, Arial, sans-serif",
	fontStyle: 'bold semi-condensed',
	/** From the garage into a battle through black (`fade.ts`); the garage's music is gone by the black. */
	transition: {
		out: 0.6, // s into black
		in: 0.8, // s out of it
	},
	/** Centre messages and the sixth-sense lamp (`hud.ts`). */
	messages: {
		sixthSenseTime: 4, // s the lamp stays lit
		centerBigTime: 3.5, // s a centre message stays big before it shrinks to its slim line
		joinedTime: 6, // s the card of an online battle stays on joining it under way
		/** The card of the count comes in a line at a time over the camera's flight: the map, the mode, the task. */
		brief: {
			lines: [0.6, 2.2, 3.8] as const, // s into the count each line starts to show
			fade: 0.9, // s a line takes to come in
			count: 3, // the count itself is shown from this many seconds down
		},
	},
	/** The clock, the two bars and the capture circles at the top (`topBar.ts`). */
	top: {
		lowShare: 0.2, // of a frontline's starting reserves: the bar blinks from here down
	},
	/** Kill feed, damage log, hit-direction arrows and damage popups. */
	notifications: {
		feedLife: 8, // s a kill-feed line stays
		feedMax: 6, // lines
		logLife: 2.6, // s a damage-log line stays
		logMax: 4, // lines
		arrowLife: 2, // s a hit-direction arrow stays
		arrowFade: 0.8, // s of that spent fading out
		popupLife: 1.6, // s a damage popup stays
		popupRise: 2.5, // m/s
	},
	/** The points coming in, told in the battle's log (`client/src/hud/scoreFeed.ts`). */
	scoreFeed: {
		tick: 5, // s the points that trickle in (a capture, spotting damage) are gathered into one line; no part is told more often
		event: 0.4, // s for those of a single event (a hit in a circle: its damage and the kill come together)
		color: '#d8c27a', // the khaki accent
	},
	ribbons: {
		pulse: 0.6, // s a ribbon stays highlighted after it counts up
		life: 7, // s a ribbon stays on screen after its last event
		fade: 0.5, // s of that spent fading out (matches the CSS transition)
	},
	reticle: {
		minPx: 14, // px, the smallest reticle (it is as wide as the converged dispersion, which is tiny without zoom)
		maxShare: 0.7, // of the window height, the widest dispersion circle
		linePx: 2, // px, the reticle's line: the reload ring runs along its middle
		artyRingPx: 48, // px, the reload ring in the artillery view
		readyFlash: 0.45, // s of the green "loaded" flash
		traceTime: { direct: 4, howitzer: 15, mortar: 9 }, // s of flight the dispersion circle is traced over
	},
	/** The marks in the gun sight (`client/src/hud/sightMarks.ts`), in units of 1/500 of the field's radius. */
	sightMarks: {
		maxRange: 2000, // m: the end of the range scale
		rangeRate: 9, // 1/s: how fast the scale runs after the range to the aim point
		ladderX: -215, // the Soviet scale stands left of the aim point…
		ladderStep: 36, // …this much of it to 100 m
		dialR: 400, // radius of the German range ring
		dialStep: 15, // degrees of it to 100 m
	},
	minimap: {
		size: 220, // minimap size, px of its drawing units (and of the screen in the corner)
		res: 2, // canvas pixels per unit: the map stays sharp on a dense screen and in the room's panel
		rim: 40, // m of the mountain foot the map shows around the battlefield (as far as a tank can climb)
		redrawInterval: 1 / 20, // s: nothing on the map moves faster than that
		pingLife: 3, // s
		/** Tanks, base circles and captures by side: the USSR red, Germany blue; a circle nobody holds is grey. */
		colors: { team: ['#ff4136', '#2f8ef5'], neutral: '#454b4d', wreck: '#444', fallenBridge: '#1a1c1e' },
		fallenBridge: 3.5, // drawing units: half the cross over a bridge brought down
		fordLighter: 0.12, // a ford on the minimap: its shallow water's colour this much lighter
		pointR: 7.5, // drawing units: a capture circle's disc (a little larger than the circle on the ground)
		saturation: 1.35, // × the ground's colours on the map, as in the battle's picture
	},
	radial: {
		outer: 172, // px: the ring's outer radius (an icon and two lines of a label fit in a sector)
		inner: 62, // px: its inner radius (the hub with the picked command's name fits inside)
		gap: 4, // px between the sectors and around the hub
		deadZone: 22, // px: closer to the centre nothing is picked (release = cancel)
	},
	/** Names and health bars over the tanks. */
	labels: {
		aboveTurret: 1.2, // m above the turret roof
		/** By side, as everywhere in the battle: the USSR red, Germany blue. */
		colors: { name: ['#ff7a6e', '#8cc4ff'], bar: ['#ff4136', '#2f8ef5'] },
	},
	scoreboard: {
		refresh: 0.25, // s
	},
	/** The ping in an online battle (top left): above `fair` ms it is drawn in amber, above `poor` in red. */
	ping: { fair: 100, poor: 180 },
	status: {
		/**
		 * The player's vehicle panel: 'schema' = a top-down diagram of the vehicle that shows the damage beside the
		 * health bar; 'bar' = no diagram.
		 */
		style: 'schema' as 'schema' | 'bar',
		hitArc: 1.5, // s the diagram shows the side a hit came from
		hitMarkLife: 12, // s a struck part of the diagram stays lit, fading out
		hitFlash: 0.35, // s
	},
	garage: {
		statMax: { hp: 1400, speed: 16, pen: 200, dmg: 2100, armor: 200, sight: 20 }, // bar scale maxima of the selected vehicle's numbers
		minGap: 420, // px beside the garage's left column the vehicle needs; in a narrower window it stands behind it
		noteHold: 5, // s: why the ranked server turned the player down stays on its button, then its state again
		resizeDelay: 0.15, // s: the vehicle portraits are redrawn once the window has stopped changing size
	},
	/** Battle log colours. */
	logColors: {
		good: '#8fd36b',
		bad: '#ff5a5a',
		warn: '#ff9f6b',
		info: '#9ad1ff',
		damage: '#ffd166',
		fire: '#ff7a1a',
	},
}
