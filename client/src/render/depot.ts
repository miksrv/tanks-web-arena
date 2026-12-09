import * as THREE from 'three'
import { MergedGeometryBuilder, placeEuler, placeY } from '@game/core/geometryBuilder'

/** The depot's colours: crate wood, shell crates, drums, sandbags. */
const LOOK = {
	wood: '#7a6040',
	crates: ['#616d42', '#55613b'],
	drum: '#56634c',
	rim: '#3a4238',
	bags: '#9a8a64',
}

/**
 * One field depot (inside `STATION.size`), baked into a single geometry with vertex colours that every station
 * shares: shell crates on a pallet, a wooden crate, fuel drums and a sandbag breastwork.
 */
export function depotGeometry(): THREE.BufferGeometry {
	const crate = new THREE.BoxGeometry(0.9, 0.8, 0.9)
	const shellCrate = new THREE.BoxGeometry(1.25, 0.3, 0.42)
	const pallet = new THREE.BoxGeometry(1.5, 0.12, 1.4)
	const drum = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 10)
	const rim = new THREE.TorusGeometry(0.31, 0.025, 4, 12).rotateX(Math.PI / 2)
	const bag = new THREE.CapsuleGeometry(0.16, 0.38, 2, 6).rotateZ(Math.PI / 2).scale(1, 0.7, 1)
	const c = {
		wood: new THREE.Color(LOOK.wood),
		crates: LOOK.crates.map((x) => new THREE.Color(x)),
		drum: new THREE.Color(LOOK.drum),
		rim: new THREE.Color(LOOK.rim),
		bags: new THREE.Color(LOOK.bags),
	}
	const b = new MergedGeometryBuilder()
	const add = (shape: THREE.BufferGeometry, color: THREE.Color, x: number, y: number, z: number, r = 0) =>
		b.add(shape, color, placeY(x, y, z, r))
	// Shell crates stacked on a pallet, three, two and one
	add(pallet, c.wood, -1.0, 0.06, -0.45)
	for (let row = 0; row < 3; row++)
		for (let i = 0; i < 3 - row; i++)
			add(shellCrate, c.crates[(row + i) % 2], -1.0, 0.27 + row * 0.3, -0.45 + (i - (2 - row) / 2) * 0.44)
	// A wooden crate and a loose shell crate leaning on it
	add(crate, c.wood, 0.3, 0.4, -0.9, 0.2)
	add(shellCrate, c.crates[1], 0.35, 0.15, -0.1, -0.5)
	// Fuel drums with their rims, one lying on its side
	for (const [x, z] of [
		[1.35, -0.85],
		[1.55, -0.2],
		[1.0, 0.25],
	]) {
		add(drum, c.drum, x, 0.45, z)
		add(rim, c.rim, x, 0.2, z)
		add(rim, c.rim, x, 0.7, z)
	}
	b.add(drum, c.drum, placeEuler(1.25, 0.3, 0.95, 0, 0.4, Math.PI / 2))
	// A low sandbag breastwork along the front, two rows offset
	for (let i = 0; i < 6; i++) add(bag, c.bags, -1.6 + i * 0.58, 0.11, 1.35, (i % 2) * 0.08 - 0.04)
	for (let i = 0; i < 5; i++) add(bag, c.bags, -1.3 + i * 0.58, 0.3, 1.35, (i % 2) * 0.06)
	for (const g of [crate, shellCrate, pallet, drum, rim, bag]) g.dispose()
	return b.build()
}
