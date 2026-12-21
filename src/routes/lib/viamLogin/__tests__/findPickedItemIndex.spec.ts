import { appApi } from '@viamrobotics/sdk'
import { describe, expect, it } from 'vitest'

import type { MachineRow } from '../machineRows'

import { findPickedItemIndex } from '../findPickedItemIndex'
import { toMachineListItems } from '../machineListItems'

const row = (machineName: string, partNames: string[]): MachineRow => ({
	machine: new appApi.MachineSummary({
		machineId: machineName,
		machineName,
		partSummaries: partNames.map(
			(name, index) =>
				new appApi.PartSummary({
					partId: `${machineName}-${name}`,
					partName: name,
					isMainPart: index === 0,
				})
		),
	}),
	locationName: 'Lab',
	isOnline: false,
})

const items = toMachineListItems([row('rover', ['main']), row('arm', ['main', 'camera'])])

describe('findPickedItemIndex', () => {
	it('finds a single-part machine line', () => {
		expect(findPickedItemIndex(items, 'rover-main')).toBe(0)
	})

	it('finds a part line under a multi-part heading', () => {
		expect(findPickedItemIndex(items, 'arm-camera')).toBe(3)
	})

	it('returns -1 when nothing is picked', () => {
		expect(findPickedItemIndex(items, undefined)).toBe(-1)
	})

	it('returns -1 when the picked part is not listed', () => {
		expect(findPickedItemIndex(items, 'gone-main')).toBe(-1)
	})
})
