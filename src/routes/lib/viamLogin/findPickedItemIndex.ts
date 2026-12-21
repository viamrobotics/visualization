import type { MachineListItem } from './machineListItems'

/** The index of the list line that picks `partId`, or -1 when no line does. */
export function findPickedItemIndex(items: MachineListItem[], partId: string | undefined): number {
	if (partId === undefined) return -1
	return items.findIndex((item) => item.kind !== 'machine-heading' && item.part.partId === partId)
}
