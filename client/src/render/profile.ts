import type { WebGLRenderer } from 'three'

// Development only. Count UTF-8 payload bytes, excluding WebSocket framing.
export const profiling = import.meta.env.DEV && new URLSearchParams(location.search).has('profile')
export const traffic = profiling ? { encoder: new TextEncoder(), sent: 0, received: 0 } : null

/** One outstanding GPU timer at most. Poll in later frames, never wait for the driver. */
export class BattleProfile {
	private readonly gl: WebGL2RenderingContext
	private readonly timer: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null
	private pending: WebGLQuery | null = null
	private start = 0
	private renderStart = 0
	private frames: number[] = []
	private cpu = 0
	private render = 0
	private gpu = 0
	private samples = 0
	private elapsed = 0

	constructor(private readonly renderer: WebGLRenderer) {
		this.gl = renderer.getContext() as WebGL2RenderingContext
		this.timer = this.gl.getExtension('EXT_disjoint_timer_query_webgl2') as BattleProfile['timer']
	}
	begin() {
		this.start = performance.now()
	}
	draw() {
		this.renderStart = performance.now()
		const { gl, timer, pending } = this
		if (!timer || gl.isContextLost()) return false
		if (pending) {
			const available = gl.getQueryParameter(pending, gl.QUERY_RESULT_AVAILABLE) as boolean
			const invalid = gl.getParameter(timer.GPU_DISJOINT_EXT) as boolean
			if (!available && !invalid) return false
			if (!invalid) {
				this.gpu += gl.getQueryParameter(pending, gl.QUERY_RESULT) / 1e6
				this.samples++
			}
			gl.deleteQuery(pending)
			this.pending = null
		}
		if (this.frames.length % 6 !== 0 || gl.getQuery(timer.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) return false
		this.pending = gl.createQuery()
		if (!this.pending) return false
		gl.beginQuery(timer.TIME_ELAPSED_EXT, this.pending)
		return true
	}
	endDraw(timed: boolean) {
		if (timed && this.timer) this.gl.endQuery(this.timer.TIME_ELAPSED_EXT)
		this.render += performance.now() - this.renderStart
	}
	end(interval: number, particles: number, ping: number | null) {
		const now = performance.now()
		this.elapsed += interval
		this.frames.push(interval)
		this.cpu += now - this.start

		const seconds = this.elapsed / 1000
		if (seconds < 5) return
		const n = this.frames.length
		this.frames.sort((a, b) => a - b)
		const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory
		const round = (x: number) => Math.round(x * 100) / 100
		const { memory, render } = this.renderer.info
		// eslint-disable-next-line no-console -- opt-in development diagnostics
		console.table({
			frames: n,
			frameP95ms: round(this.frames[Math.ceil(n * 0.95) - 1]),
			worstMs: round(this.frames[n - 1]),
			over50ms: this.frames.filter((ms) => ms > 50).length,
			cpuFrameMs: round(this.cpu / n),
			cpuDrawMs: round(this.render / n),
			gpuDrawMs: this.samples ? round(this.gpu / this.samples) : null,
			gpuSamples: this.samples,
			calls: render.calls,
			triangles: render.triangles,
			particles,
			pixelRatio: this.renderer.getPixelRatio(),
			...memory,
			heapMiB: heap ? round(heap.usedJSHeapSize / 1048576) : null,
			pingMs: ping,
			rxKiBs: round((traffic?.received ?? 0) / 1024 / seconds),
			txKiBs: round((traffic?.sent ?? 0) / 1024 / seconds),
		})
		if (traffic) traffic.sent = traffic.received = 0
		this.frames.length = this.samples = this.cpu = this.gpu = this.render = 0
		this.elapsed = 0
	}
}
