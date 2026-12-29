// What the garage keeps in the browser of the vehicles' careers: the build of each vehicle, and the experience each
// had when the battle history was last read (so the vehicles opened stay open while the API is out of reach).

const BUILDS_KEY = 'tanks-web-arena.builds'
const XP_KEY = 'tanks-web-arena.vehicleXp'

function read(key: string): Record<string, unknown> {
	try {
		const raw: unknown = JSON.parse(localStorage.getItem(key) ?? '{}')
		return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
	} catch {
		return {}
	}
}

function write(key: string, value: unknown) {
	try {
		localStorage.setItem(key, JSON.stringify(value))
	} catch {
		/* storage blocked: it lasts for the session */
	}
}

/** Vehicle id → its build as stored (not checked: `cleanBuild` does that). */
export const loadBuilds = () => read(BUILDS_KEY)
export const saveBuilds = (builds: Record<string, unknown>) => write(BUILDS_KEY, builds)

/** Vehicle id → its experience when the history was last read. */
export function loadXp(): Record<string, number> {
	const out: Record<string, number> = {}
	for (const [id, v] of Object.entries(read(XP_KEY))) if (typeof v === 'number' && v > 0) out[id] = v
	return out
}
export const saveXp = (xp: Record<string, number>) => write(XP_KEY, xp)
