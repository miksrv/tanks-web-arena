import type { ShotTake, SoundTake } from '@game/config/sounds/types'
import { takeSamples } from './recipeSound'
import { ShotMaker } from './shotMaker'

// The shot worker (`MakeQueue`): makes shots off the main thread, one at a time, those wanted first (a battle's guns)
// before the rest, and sends each back as it is done. The loops of the vehicles' movement are made here as well.

interface Job {
	id: number
	/** A shot, or a loop of a vehicle's movement. */
	take: ShotTake | SoundTake
	rate: number
	first: boolean
}

const jobs: Job[] = []
let busy = false

function shot(take: ShotTake, rate: number): Float32Array {
	const maker = new ShotMaker(take, rate)
	while (!maker.step());
	return maker.out
}

function work() {
	const job = jobs.shift()
	if (!job) {
		busy = false
		return
	}
	const out = 'head' in job.take ? shot(job.take, job.rate) : takeSamples(job.take, job.rate)
	postMessage({ id: job.id, out }, { transfer: [out.buffer] })
	// Back to the messages between two shots: one wanted first may have come meanwhile
	setTimeout(work, 0)
}

onmessage = (e: MessageEvent<Job>) => {
	if (e.data.first) jobs.unshift(e.data)
	else jobs.push(e.data)
	if (!busy) {
		busy = true
		setTimeout(work, 0)
	}
}
