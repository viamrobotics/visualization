import { Struct } from '@viamrobotics/sdk'
import { flushSync } from 'svelte'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { appClientFake } from './__fixtures__/appClientFake.svelte'
import { frameAt, moveArm, renderSavingHost, serverConfigWith } from './__fixtures__/savingHost'

vi.mock('#lib/hooks/usePartConfig.svelte.js', (importOriginal) => importOriginal())
vi.mock('#lib/hooks/useFragmentInfo.svelte.js', (importOriginal) => importOriginal())

vi.mock('@viamrobotics/svelte-sdk', async () => {
	const { svelteSdkFake } = await import('./__fixtures__/appClientFake.svelte')
	return svelteSdkFake
})

beforeEach(() => {
	appClientFake.reset(serverConfigWith(frameAt(1)))
})

describe('a standalone save where some changes fail', () => {
	beforeEach(() => {
		appClientFake.setConfigProperty.mockResolvedValueOnce([
			{ path: 'components.arm.frame.translation.x', success: true, error: '' },
			{ path: 'components.arm.frame.translation.y', success: false, error: 'not allowed' },
		])
		appClientFake.configAfterWrite = serverConfigWith(frameAt(5))
	})

	it('resolves false, keeps the edits staged, and names each failed path', async () => {
		const { partConfig, onerror } = renderSavingHost()
		moveArm(partConfig, 5, 6)

		const saved = await partConfig.save()

		expect(saved).toBe(false)
		expect(partConfig.isDirty).toBe(true)
		expect(onerror).toHaveBeenCalledWith(
			"Couldn't save the config: components.arm.frame.translation.y: not allowed"
		)
	})

	it('resends only the failed path after the server added fields to a component it created', async () => {
		appClientFake.setConfigProperty.mockReset()
		appClientFake.setConfigProperty.mockResolvedValueOnce([
			{ path: 'components.cam', success: true, error: '' },
			{ path: 'components.arm.frame.translation.x', success: false, error: 'not allowed' },
		])
		appClientFake.configAfterWrite = Struct.fromJson({
			components: [
				{ name: 'arm', api: 'rdk:component:arm', model: 'fake', attributes: {}, frame: frameAt(1) },
				{ name: 'cam', api: 'rdk:component:camera', model: 'fake', depends_on: [] },
			],
		} as never)
		const { partConfig } = renderSavingHost()
		partConfig.createComponents([{ name: 'cam', api: 'rdk:component:camera', model: 'fake' }])
		moveArm(partConfig, 5)
		await partConfig.save()
		flushSync()
		appClientFake.setConfigProperty.mockResolvedValueOnce([
			{ path: 'components.arm.frame.translation.x', success: true, error: '' },
		])

		await partConfig.save()

		expect(appClientFake.updateRobotPart).not.toHaveBeenCalled()
		expect(appClientFake.setConfigProperty.mock.calls[1]?.[1]).toEqual([
			{ path: 'components.arm.frame.translation.x', value: 5 },
		])
	})

	it('resends only the failed path on retry', async () => {
		const { partConfig } = renderSavingHost()
		moveArm(partConfig, 5, 6)
		await partConfig.save()
		flushSync()
		appClientFake.setConfigProperty.mockResolvedValueOnce([
			{ path: 'components.arm.frame.translation.y', success: true, error: '' },
		])

		await partConfig.save()

		expect(appClientFake.setConfigProperty.mock.calls[1]?.[1]).toEqual([
			{ path: 'components.arm.frame.translation.y', value: 6 },
		])
	})
})
