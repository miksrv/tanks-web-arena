import * as THREE from 'three'
import { bombFall } from '@game/air/arms'
import { heightOver } from '@game/air/flight'
import { AIR } from '@game/config'
import type { CameraRig } from '../camera'
import type { Tank, WorldRefs } from '@game/tank/tank'
import { $, ndcToScreen, setClass, setHtml, setStyle, show } from './dom'
import { t } from '../i18n'

const tmp = new THREE.Vector3()
const fall = new THREE.Vector3()

/** km/h in m/s. */
const KMH = 3.6

/**
 * The sight of an aircraft (War Thunder's way): the circle at the screen centre is where the pilot steers; the cross
 * is where the nose (and the wing guns) point now, at the guns' range; the bomb's circle is where a bomb dropped now
 * would come down. Steering the course so the bomb's circle sits on the target is the bomb run. Under the centre: the
 * height over the ground, the speed, the bomb and the rearming.
 */
export class PlaneSight {
	update(player: Tank, rig: CameraRig, w: WorldRefs, aiming: boolean) {
		const on = aiming && !!player.def.air && player.alive
		show($('planeSight'), on)
		if (!on) return
		// The nose: along the heading and the climb, at the guns' range
		const cp = Math.cos(player.pitch)
		tmp.set(Math.sin(player.yaw) * cp, Math.sin(player.pitch), Math.cos(player.yaw) * cp)
		tmp.multiplyScalar(AIR.gunRange).add(player.pos)
		place($('planeNose'), tmp, rig.camera)
		// The bomb: aboard, and where it would land (none: it would not reach the ground in time)
		const at = player.bombs > 0 ? bombFall(player, w.terrain, fall) : null
		const bomb = $('planeBomb')
		if (at) place(bomb, at, rig.camera)
		else show(bomb, false)
		const height = Math.round(heightOver(player, w.terrain))
		const speed = Math.round(player.speed * KMH)
		const parts = [t('hud.air.height', { n: height }), t('hud.air.speed', { n: speed })]
		parts.push(
			player.rearming > 0
				? t('hud.air.rearming')
				: player.bombs > 0
					? t('hud.air.bombReady')
					: t('hud.air.noBomb'),
		)
		setHtml($('planeInfo'), parts.join(' · '))
		setClass($('planeInfo'), player.bombs > 0 ? '' : 'warn')
	}
}

/** An element centred on a point of the world (hidden behind the camera). */
function place(el: HTMLElement, p: THREE.Vector3, camera: THREE.Camera) {
	const c = tmp.copy(p).project(camera)
	if (c.z > 1) {
		show(el, false)
		return
	}
	const s = ndcToScreen(THREE.MathUtils.clamp(c.x, -0.98, 0.98), THREE.MathUtils.clamp(c.y, -0.98, 0.98))
	show(el, true)
	setStyle(el, 'transform', `translate(${Math.round(s.x)}px, ${Math.round(s.y)}px) translate(-50%, -50%)`)
}
