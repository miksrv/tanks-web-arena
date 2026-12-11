import { BALKENKREUZ, HANGAR, type Nation } from '@game/config'

/** A five-pointed star of radius `r` about (`x`, `y`), as SVG points. */
function star(x: number, y: number, r: number): string {
	const points: string[] = []
	for (let i = 0; i < 10; i++) {
		const a = -Math.PI / 2 + (i * Math.PI) / 5
		const k = i % 2 ? r * 0.4 : r
		points.push(`${(x + Math.cos(a) * k).toFixed(2)},${(y + Math.sin(a) * k).toFixed(2)}`)
	}
	return points.join(' ')
}

/**
 * A nation's flag as a small picture (18 × 12), in the colours of the flag over the main screen (`HANGAR.looks`,
 * `client/src/render/flagCloth.ts`): the USSR's red cloth with a star in the top corner by the pole, Germany's grey
 * one with the Balkenkreuz in the middle. Too small for the hammer and sickle: the star stands for them.
 */
export function nationFlag(nation: Nation): string {
	const look = HANGAR.looks[nation]
	let sign: string
	if (nation === 'ussr') sign = `<polygon points="${star(4, 3.6, 2.4)}" fill="${look.emblem}"/>`
	else {
		const a = 12 * 0.36
		const layer = (t: number, colour: string) =>
			`<path d="M${9 - a} ${6 - t}h${2 * a}v${2 * t}h${-2 * a}zM${9 - t} ${6 - a}h${2 * t}v${2 * a}h${-2 * t}z" fill="${colour}"/>`
		sign =
			layer(a * BALKENKREUZ.edge, look.emblem) +
			(look.emblemRim ? layer(a * BALKENKREUZ.rim, look.emblemRim) : '') +
			layer(a * BALKENKREUZ.core, look.emblem)
	}
	return `<svg class="flag" viewBox="0 0 18 12" aria-hidden="true"><rect width="18" height="12" fill="${look.cloth}"/>${sign}</svg>`
}
