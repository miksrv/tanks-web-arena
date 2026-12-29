/**
 * The battle score («Очки», Score): one number for the Tab table, made of what a tanker did for the side. Points per
 * unit; the parts are counted in `game/match/score.ts`. «Помощь» (Support) is its share for helping others: a new
 * kind of help is a line here and a term in `supportOf`.
 */
export const SCORE = {
	damage: 1, // per hit point of damage dealt to the enemy
	spotDamage: 0.5, // per hit point allies dealt to an enemy this tank was spotting
	pen: 10, // per penetration
	kill: 100, // per enemy vehicle knocked out
	support: {
		killAssist: 50, // an enemy this tank damaged (in that enemy's current life) knocked out by someone else
		capture: 6, // per capture point earned in a circle (a lone full capture: 600, a vehicle knocked out and more)
		taken: 150, // to every vehicle of the side in the circle when it is taken
		defense: 4, // per capture point knocked off the enemy's capture
		/**
		 * The fight for a circle: an enemy hit while it stands in a circle that is fought over (not a fixed base, not a
		 * breakthrough's sector out of the fight). In a circle the shooter's side holds it is the circle's defence, in any
		 * other its attack.
		 */
		point: {
			damage: 0.5, // per hit point of damage dealt to it, over the damage's own points
			kill: 50, // for knocking it out there, over the kill's own
		},
		artyAssist: 0.5, // per hit point the side's artillery dealt to an enemy this tank called «Арта, сюда!» on
	},
}
