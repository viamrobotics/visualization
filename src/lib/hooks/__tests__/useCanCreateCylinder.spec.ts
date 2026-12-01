import { createRobotQuery } from '@viamrobotics/svelte-sdk'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@viamrobotics/svelte-sdk', () => ({
	useRobotClient: vi.fn(() => ({ current: undefined, partID: 'part-1' })),
	createRobotQuery: vi.fn(),
}))

vi.mock('#lib/hooks/usePartID.svelte.js', () => ({
	usePartID: vi.fn(() => ({ current: 'part-1' })),
}))

const { useCanCreateCylinder } = await vi.importActual<
	typeof import('#lib/hooks/useCanCreateCylinder.svelte.js')
>('#lib/hooks/useCanCreateCylinder.svelte.js')

const answer = (data: { apiVersion: string } | undefined) => {
	vi.mocked(createRobotQuery).mockReturnValue({ data } as ReturnType<typeof createRobotQuery>)
}

describe('useCanCreateCylinder', () => {
	beforeEach(() => {
		vi.mocked(createRobotQuery).mockReset()
	})

	it('allows a cylinder once the server reports the api release that carries one', () => {
		answer({ apiVersion: 'v0.1.609' })

		expect(useCanCreateCylinder().current).toBe(true)
	})

	it('refuses one on a server built against an earlier api', () => {
		answer({ apiVersion: 'v0.1.606' })

		expect(useCanCreateCylinder().current).toBe(false)
	})

	it('refuses one until GetVersion answers', () => {
		answer(undefined)

		expect(useCanCreateCylinder().current).toBe(false)
	})

	it('asks for the version once and never polls it', () => {
		answer(undefined)

		useCanCreateCylinder()

		expect(createRobotQuery).toHaveBeenCalledWith(
			expect.anything(),
			'getVersion',
			expect.objectContaining({ refetchInterval: false })
		)
	})
})
