/**
 * The vehicles' portraits (`client/src/assets/vehicles/<vehicle id>.webp`), drawn ahead by
 * `scripts/vehicle-portraits.mjs`: the garage's row and a battle's summary show pictures, not models.
 */
const PORTRAITS = import.meta.glob<string>('../assets/vehicles/*.webp', {
	eager: true,
	query: '?url',
	import: 'default',
})

/** The address of a vehicle's portrait; none for a vehicle without a picture yet. */
export const portraitOf = (id: string): string | undefined => PORTRAITS[`../assets/vehicles/${id}.webp`]
