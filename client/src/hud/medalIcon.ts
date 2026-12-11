/**
 * The medals' pictures (`client/src/assets/medals/<medal id>.webp`), cut by `scripts/medal-icons.mjs` from a
 * painted set (its sources are not kept): every medal a small ribbon bar over a disc, each with its own metal, emblem
 * and ribbon colours, none of them a real award's.
 */
const PICTURES = import.meta.glob<string>('../assets/medals/*.webp', { eager: true, query: '?url', import: 'default' })

/** The outline of a medal, for one whose picture is not painted yet: the bar, the ring and the disc. */
const BLANK =
	`<svg class="medalicon blank" viewBox="0 0 48 72" aria-hidden="true">` +
	`<rect x="5" y="2" width="38" height="14" rx="1.5"/><circle cx="24" cy="20.5" r="3"/>` +
	`<circle cx="24" cy="47" r="22"/></svg>`

/** A medal's picture. A medal not won yet is the same picture, greyed and dimmed by its rules (`.medalicon.none`). */
export function medalIcon(id: string): string {
	const picture = PICTURES[`../assets/medals/${id}.webp`]
	return picture ? `<img class="medalicon" src="${picture}" alt="" />` : BLANK
}
