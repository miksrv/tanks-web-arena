/**
 * The battle score («Очки», Score): one number for the Tab table, made of what a tanker did for the side. Points per
 * unit; the parts are counted in `game/match/score.ts`. «Помощь» (Support) is its share for helping others: a new
 * kind of help is a line here and a term in `supportOf`.
 */
export const SCORE = {
	damage: 1, // per hit point of damage dealt to the enemy
	spotDamage: 0.4, // per hit point allies dealt to an enemy this tank was spotting
	pen: 10, // per penetration
	kill: 100, // per enemy vehicle knocked out
	support: {
		killAssist: 30, // an enemy this tank damaged (in that enemy's current life) knocked out by someone else
		/**
		 * Per capture point a circle gains while the vehicle stands in it, to each vehicle there in full (a circle taken
		 * from nothing: 400, alone or together), and to every vehicle of the side in the circle when it is taken. A whole
		 * capture is 600: a little under a medium tank knocked out.
		 */
		capture: 4,
		taken: 200,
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
	/**
	 * What a finished battle adds to the score it is recorded with (`scoreBonus`), as shares of it, added up: for
	 * a victory, and for a battle with another person in it (online, someone else seated at its end). The Tab table
	 * shows the score without them. A battle left under way has neither, and loses a share instead (`left`).
	 */
	bonus: { win: 0.2, company: 0.2, left: -0.2 },
}
