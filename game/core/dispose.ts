import * as THREE from 'three'

/**
 * Free the GPU buffers of every mesh under `root`: its geometry, its material (or each of them) and, for an
 * instanced one, its instance buffers. Textures stay: they may be shared, and are freed by whoever made them.
 */
export function disposeTree(root: THREE.Object3D) {
	root.traverse((o) => {
		const m = o as THREE.Mesh
		if (!m.isMesh) return
		m.geometry.dispose()
		for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose()
		if (m instanceof THREE.InstancedMesh) m.dispose()
	})
}
