import type { ShotTake } from '@game/config/sounds/types'
import { ShotMaker } from './shotMaker'

// The shot worker (`MakeQueue`): makes shots off the main thread, one at a time, those wanted first (a battle's guns)
// before the rest, and sends each back as it is done.

interface Job {
	id: number
	take: ShotTake
	rate: number
	first: boolean
}

const jobs: Job[] = []
let busy = false

function work() {
	const job = jobs.shift()
	if (!job) {
		busy = false
		return
	}
	const maker = new ShotMaker(job.take, job.rate)
	while (!maker.step());
	const out = maker.out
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
