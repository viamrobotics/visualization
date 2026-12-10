import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { Struct } from '@viamrobotics/sdk'
import { flushSync } from 'svelte'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Frame } from '#lib/frame.js'

import { appClientFake } from './__fixtures__/appClientFake.svelte'
import SaveFailureHost from './__fixtures__/SaveFailureHost.svelte'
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

describe('saving a part config that cannot be written', () => {
	beforeEach(() => {
		appClientFake.reset()
	})

	it('shows the user why the save failed', async () => {
		render(SaveFailureHost, { notifier: 'toast' })

		await userEvent.click(screen.getByRole('button', { name: 'Save' }))

		expect(await screen.findByText(/Couldn't save the config/)).toBeInTheDocument()
		expect(screen.getByText(/The machine config has not loaded yet\./)).toBeInTheDocument()
		expect(screen.getByTestId('saved')).toHaveTextContent('false')
	})

	it('resolves false and throws nothing when no notifier is provided', async () => {
		render(SaveFailureHost, { notifier: 'none' })

		await userEvent.click(screen.getByRole('button', { name: 'Save' }))

		expect(await screen.findByText('false')).toBeVisible()
	})
})

describe('canSetAnyProperty', () => {
	it('is true for a part saved through the app client', () => {
		const { partConfig } = renderSavingHost()

		expect(partConfig.canSetAnyProperty).toBe(true)
	})

	it('is false with neither an app client nor a host config', () => {
		appClientFake.hasClient = false

		const { partConfig } = renderSavingHost()

		expect(partConfig.canSetAnyProperty).toBe(false)
	})
})

describe('saving a standalone part config', () => {
	it('sends a frame-only edit as property changes, not the whole config', async () => {
		appClientFake.setConfigProperty.mockResolvedValue([
			{ path: 'components.arm.frame.translation.x', success: true, error: '' },
		])
		const { partConfig } = renderSavingHost()
		moveArm(partConfig, 5)

		const saved = await partConfig.save()

		expect(saved).toBe(true)
		expect(appClientFake.setConfigProperty).toHaveBeenCalledWith('part-id', [
			{ path: 'components.arm.frame.translation.x', value: 5 },
		])
		expect(appClientFake.updateRobotPart).not.toHaveBeenCalled()
	})

	it('adopts the refetched server config once every change lands', async () => {
		appClientFake.setConfigProperty.mockResolvedValue([
			{ path: 'components.arm.frame.translation.x', success: true, error: '' },
		])
		appClientFake.configAfterWrite = serverConfigWith(frameAt(5))
		const { partConfig } = renderSavingHost()
		moveArm(partConfig, 5)

		await partConfig.save()
		flushSync()

		expect(partConfig.isDirty).toBe(false)
		expect(partConfig.current.components[0]?.frame?.translation.x).toBe(5)
	})

	it('sends a component create and a module add as one property request', async () => {
		appClientFake.setConfigProperty.mockResolvedValue([])
		const { partConfig } = renderSavingHost()
		partConfig.createComponent(
			{ name: 'cam', api: 'rdk:component:camera', model: 'viam:cam:fake' },
			{ type: 'registry', name: 'cam-module', module_id: 'viam:cam', version: '1.0.0' }
		)
		flushSync()

		const saved = await partConfig.save()

		expect(saved).toBe(true)
		expect(appClientFake.setConfigProperty).toHaveBeenCalledTimes(1)
		const paths = appClientFake.setConfigProperty.mock.calls[0]?.[1].map(({ path }) => path)
		expect(paths).toContain('components.cam')
		expect(paths).toContain('modules.cam-module')
		expect(appClientFake.updateRobotPart).not.toHaveBeenCalled()
	})

	it('deletes a component through updateRobotPart before sending the other frame move', async () => {
		appClientFake.serverConfig = Struct.fromJson({
			components: [
				{ name: 'arm', api: 'rdk:component:arm', model: 'fake', frame: frameAt(1) },
				{ name: 'cam', api: 'rdk:component:camera', model: 'fake', frame: frameAt(2) },
			],
		} as never)
		appClientFake.setConfigProperty.mockResolvedValue([])
		const { partConfig } = renderSavingHost()
		partConfig.deleteComponent('cam')
		moveArm(partConfig, 5)

		const saved = await partConfig.save()

		expect(saved).toBe(true)
		expect(appClientFake.updateRobotPart).toHaveBeenCalledTimes(1)
		const sent = appClientFake.updateRobotPart.mock.calls[0]?.[2].toJson() as {
			components: { name: string }[]
			fragment_mods?: unknown
		}
		expect(sent.components.map(({ name }) => name)).toEqual(['arm'])
		expect(sent.fragment_mods).toBeUndefined()
		expect(appClientFake.setConfigProperty).toHaveBeenCalledTimes(1)
		expect(
			appClientFake.setConfigProperty.mock.calls[0]?.[1].every(({ path }) =>
				path.startsWith('components.arm.frame.')
			)
		).toBe(true)
		expect(appClientFake.updateRobotPart.mock.invocationCallOrder[0]).toBeLessThan(
			appClientFake.setConfigProperty.mock.invocationCallOrder[0] ?? 0
		)
	})

	it('sends an attributes patch as a leaf path, not the whole config', async () => {
		appClientFake.setConfigProperty.mockResolvedValue([])
		const { partConfig } = renderSavingHost()
		partConfig.updateComponent('arm', { attributes: { speed: 3 } })
		flushSync()

		const saved = await partConfig.save()

		expect(saved).toBe(true)
		expect(appClientFake.setConfigProperty).toHaveBeenCalledWith('part-id', [
			{ path: 'components.arm.attributes.speed', value: 3 },
		])
		expect(appClientFake.updateRobotPart).not.toHaveBeenCalled()
	})

	it('saves a component recreated with another api through updateRobotPart before the frame move', async () => {
		appClientFake.serverConfig = Struct.fromJson({
			components: [
				{ name: 'arm', api: 'rdk:component:arm', model: 'fake', frame: frameAt(1) },
				{ name: 'cam', api: 'rdk:component:camera', model: 'fake' },
			],
		} as never)
		appClientFake.setConfigProperty.mockResolvedValue([])
		const { partConfig } = renderSavingHost()
		partConfig.deleteComponent('cam')
		partConfig.createComponents([{ name: 'cam', api: 'rdk:component:sensor', model: 'fake' }])
		moveArm(partConfig, 5)

		const saved = await partConfig.save()

		expect(saved).toBe(true)
		const sent = appClientFake.updateRobotPart.mock.calls[0]?.[2].toJson() as unknown as {
			components: { name: string; api: string; frame?: Frame }[]
		}
		expect(sent.components.find(({ name }) => name === 'cam')?.api).toBe('rdk:component:sensor')
		expect(sent.components.find(({ name }) => name === 'arm')?.frame).toEqual(frameAt(1))
		expect(appClientFake.setConfigProperty.mock.calls[0]?.[1]).toEqual([
			{ path: 'components.arm.frame.translation.x', value: 5 },
		])
	})

	it('removes a part frame through updateRobotPart, never as a null property', async () => {
		const { partConfig } = renderSavingHost()
		partConfig.deleteFrame('arm')
		flushSync()

		const saved = await partConfig.save()

		expect(saved).toBe(true)
		const sent = appClientFake.updateRobotPart.mock.calls[0]?.[2].toJson() as {
			components: Record<string, unknown>[]
		}
		expect(sent.components[0]).not.toHaveProperty('frame')
		expect(appClientFake.setConfigProperty).not.toHaveBeenCalled()
	})

	it('diffs against the copy the edits were made on when the server copy moves mid-edit', async () => {
		appClientFake.setConfigProperty.mockResolvedValue([
			{ path: 'components.arm.frame.translation.x', success: true, error: '' },
		])
		const { partConfig } = renderSavingHost()
		moveArm(partConfig, 5)
		appClientFake.serverConfig = serverConfigWith(frameAt(1, 7))
		flushSync()

		await partConfig.save()

		expect(
			appClientFake.setConfigProperty.mock.calls[0]?.[1],
			'a y change here means the save reverted the y another client wrote mid-edit'
		).toEqual([{ path: 'components.arm.frame.translation.x', value: 5 }])
	})
})

describe('a standalone save whose reload fails', () => {
	beforeEach(() => {
		appClientFake.setConfigProperty.mockResolvedValue([
			{ path: 'components.arm.frame.translation.x', success: true, error: '' },
		])
		appClientFake.refetchError = new Error('network down')
	})

	it('resolves false and keeps the edits staged instead of reverting to the stale copy', async () => {
		const { partConfig, onerror } = renderSavingHost()
		moveArm(partConfig, 5)

		const saved = await partConfig.save()
		flushSync()

		expect(saved).toBe(false)
		expect(partConfig.isDirty).toBe(true)
		expect(partConfig.current.components[0]?.frame?.translation.x).toBe(5)
		expect(onerror).toHaveBeenCalledWith(
			"Couldn't save the config: The changes were sent, but the config could not be reloaded: network down"
		)
	})
})

describe('a delete-only standalone save whose reload fails', () => {
	it('does not resend the deletion on retry and keeps the component gone', async () => {
		appClientFake.serverConfig = Struct.fromJson({
			components: [
				{ name: 'arm', api: 'rdk:component:arm', model: 'fake', frame: frameAt(1) },
				{ name: 'cam', api: 'rdk:component:camera', model: 'fake', frame: frameAt(2) },
			],
		} as never)
		appClientFake.refetchError = new Error('network down')
		const { partConfig } = renderSavingHost()
		partConfig.deleteComponent('cam')
		flushSync()

		const first = await partConfig.save()
		appClientFake.refetchError = undefined
		const second = await partConfig.save()
		flushSync()

		expect(first).toBe(false)
		expect(second).toBe(true)
		expect(appClientFake.updateRobotPart).toHaveBeenCalledTimes(1)
		expect(partConfig.current.components.map(({ name }) => name)).toEqual(['arm'])
	})
})
