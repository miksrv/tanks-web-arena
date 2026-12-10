import {
	GUN_SOUNDS,
	gunTake,
	hitKind,
	INCOMING_SOUND,
	RICOCHET_SOUND,
	TANKS,
	type GunDef,
	type GunSoundId,
	type HitKind,
	type SoundBank,
} from '@game/config'
import { gunShot, shotBuffer } from '../fx/shotSound'
import { playBuffer, type BoardUi } from './squeakBoard'

// The sound board's sections of what the guns do, as the game plays it: every gun's shot and the hit of its shells,
// the ricochets, the shells coming down. The recordings they were made from are deleted: only the copies play.

/** What the board plays through the game's own sound (`Audio`), at the board's distance. */
interface BoardGame {
	shellHit: (kind: HitKind, caliber: number) => void
}

/** A gun as a vehicle of the game carries it (the flags that set its hit). */
function gunOf(id: GunSoundId): GunDef | null {
	return Object.values(TANKS).find((d) => d.gun.sound === id)?.gun ?? null
}

export function buildShots(
	bank: SoundBank,
	{ heading, row, button }: Pick<BoardUi, 'heading' | 'row' | 'button'>,
	game: BoardGame,
) {
	heading(
		'Орудия: выстрел и попадание',
		'Каждое орудие игры, как в игре. «Выстрел»: его выстрел из рецепта (орудие без записи своего калибра звучит пересчитанной записью ближайшего). «Попадание»: разрыв его снаряда, где он упал или попал (не рикошет), на расстоянии, выбранном вверху: у САУ, РСЗО и «Штурмтигра» тяжёлый (Hard), у танков обычный (Soft), случайный из четырёх и пересчитанный под калибр. Удар по броне и по зданию звучит под ним отдельно (раздел ниже).',
	)
	for (const id of Object.keys(GUN_SOUNDS) as GunSoundId[]) {
		const sound = GUN_SOUNDS[id]
		const take = gunTake(sound, bank.guns)
		// A recording of another calibre: the gun has none of its own, its copy is that one scaled
		const other = take?.caliber && take.caliber !== sound.caliber ? take.caliber : null
		const from = other ? `, пересчитано из ${other} мм` : ''
		const gun = gunOf(id)
		const kind = gun ? hitKind(gun) : 'soft'
		const where = sound.file ? `${sound.refs}/${sound.file}${from}` : 'записи нет'
		const hit = `попадание ${kind === 'hard' ? 'Hard' : 'Soft'}`
		const buttons = row(`shot:${id}`, sound.label, `${id} · ${sound.caliber} мм · ${where} · ${hit}`)
		const copy = gunShot(id)
		if (copy) button('Выстрел', buttons, () => playBuffer((ctx) => shotBuffer(ctx, copy)))
		button('Попадание', buttons, () => game.shellHit(kind, sound.caliber))
	}
}

/** The board's section of ricochets: every measured one (`RICOCHET_SOUND.set`). */
export function buildRicochets(bank: SoundBank, { heading, row, button }: Pick<BoardUi, 'heading' | 'row' | 'button'>) {
	const set = bank[RICOCHET_SOUND.set]
	heading(
		'Рикошеты: звуки',
		'Каждый рикошет из рецепта: шум удара и тона, с которыми снаряд уходит. В игре выбирается случайный (не тот же дважды подряд), высота немного разная и ниже у крупного снаряда.',
	)
	for (const take of set.shots) {
		const tones = take.tones?.lines.length ?? 0
		const buttons = row(
			`ricochet:${take.file}`,
			take.file,
			`${set.refs}/${take.file} · ${take.length} с · тонов: ${tones}`,
		)
		button('Звук', buttons, () => playBuffer((ctx) => shotBuffer(ctx, take)))
	}
}

/**
 * The board's section of shells coming down: every measured whistle (`INCOMING_SOUND.set`), ending where the shell
 * lands.
 */
export function buildIncoming(bank: SoundBank, { heading, row, button }: Pick<BoardUi, 'heading' | 'row' | 'button'>) {
	const I = INCOMING_SOUND
	const set = bank[I.set]
	heading(
		'Подлёт снарядов: звуки',
		'Свист снаряда перед падением: только у САУ, РСЗО и «Штурмтигра». В игре слышен лишь вблизи места, где снаряд проходит ближе всего (обычно где он падает), и кончается в миг падения.',
	)
	for (const take of set.shots) {
		const who = I.shell.files.includes(take.file)
			? 'САУ'
			: I.rocket.files.includes(take.file)
				? 'РСЗО, «Штурмтигр»'
				: 'не используется'
		const buttons = row(`incoming:${take.file}`, take.file, `${who} · ${set.refs}/${take.file} · ${take.length} с`)
		button('Звук', buttons, () => playBuffer((ctx) => shotBuffer(ctx, take)))
	}
}
