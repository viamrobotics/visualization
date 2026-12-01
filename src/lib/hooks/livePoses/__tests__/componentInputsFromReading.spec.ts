import { robotApi } from '@viamrobotics/sdk'
import { describe, expect, it } from 'vitest'

import { frameSystemGoldenCases } from '../../../motion/__tests__/__fixtures__/frameSystemGolden'
import { buildFrameDescriptors } from '../../../motion/frameDescriptors'
import { frameSystemToPlanFrames } from '../../../motion/frameSystemToPlanFrames'
import { componentInputsFromReading } from '../componentInputsFromReading'

const descriptorsOf = (prefix: string) => {
	const scene = frameSystemGoldenCases.find((goldenCase) => goldenCase.name.startsWith(prefix))
	if (!scene) throw new Error(`no golden scene starting "${prefix}"`)
	return buildFrameDescriptors(
		frameSystemToPlanFrames(
			scene.parts.map((part) => robotApi.FrameSystemConfig.fromJson(part as never))
		)
	)
}

describe('componentInputsFromReading', () => {
	const xyGantry = descriptorsOf('an XY gantry')
	const ur5e = descriptorsOf('a UR5e riding a gantry')

	it('reads a gantry position as its axes, in order and in mm', () => {
		expect(componentInputsFromReading(xyGantry, 'xy', 'gantry', [120, 340])).toEqual([120, 340])
	})

	it('refuses a gantry position with more or fewer axes than its joints', () => {
		expect(componentInputsFromReading(xyGantry, 'xy', 'gantry', [120])).toBeUndefined()
		expect(componentInputsFromReading(xyGantry, 'xy', 'gantry', [120, 340, 5])).toBeUndefined()
	})

	it('refuses a gantry reading for a component whose joints rotate', () => {
		const positions = [0, 0, 0, 0, 0, 0]
		expect(componentInputsFromReading(ur5e, 'ur', 'gantry', positions)).toBeUndefined()
	})

	it('converts arm joint positions from degrees to radians', () => {
		const inputs = componentInputsFromReading(ur5e, 'ur', 'arm', [90, 0, 0, 0, 0, -180])
		expect(inputs).toEqual([Math.PI / 2, 0, 0, 0, 0, -Math.PI])
	})

	it('refuses arm joint positions with fewer values than joints', () => {
		expect(componentInputsFromReading(ur5e, 'ur', 'arm', [90, 0, 0])).toBeUndefined()
	})
})
