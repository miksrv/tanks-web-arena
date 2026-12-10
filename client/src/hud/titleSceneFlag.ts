import * as THREE from 'three'
import { HANGAR, TITLE_SCENE, type Nation } from '@game/config'
import { clothGeometry, flagTexture, wavingClothMaterial } from '../render/flagCloth'

const F = TITLE_SCENE.flag

/**
 * A flag on a pole: the cloth waves in the wind (`time`, seconds, set every frame), its picture set by `setNation`.
 * The caller owns `group` and calls `dispose` with it.
 */
export function buildFlag(time: { value: number }) {
	const [cw, ch] = F.cloth
	// One picture per nation, made at once: switching the nation only swaps the map
	const maps = {
		ussr: flagTexture('ussr', HANGAR.looks.ussr.cloth, cw / ch),
		germany: flagTexture('germany', HANGAR.looks.germany.cloth, cw / ch),
	} satisfies Record<Nation, THREE.Texture>
	const cloth = wavingClothMaterial(maps.ussr, time)
	// The low sun stands behind the flag and shines through its cloth
	cloth.emissive.set('#ffffff')
	cloth.emissiveIntensity = F.shine
	cloth.emissiveMap = maps.ussr
	const pole = new THREE.Mesh(
		new THREE.CylinderGeometry(0.05, 0.07, F.pole, 6).translate(0, F.pole / 2, 0),
		new THREE.MeshStandardMaterial({ color: '#4a3a2a', roughness: 0.9 }),
	)
	const flag = new THREE.Mesh(clothGeometry(cw, ch), cloth)
	flag.position.set(0.06, F.pole - 0.15, 0)
	pole.castShadow = flag.castShadow = true
	const group = new THREE.Group()
	group.add(pole, flag)
	return {
		group,
		setNation(nation: Nation) {
			cloth.map = cloth.emissiveMap = maps[nation]
		},
		dispose() {
			for (const m of [pole, flag]) m.geometry.dispose()
			pole.material.dispose()
			cloth.dispose()
			for (const m of Object.values(maps)) m.dispose()
		},
	}
}
