import { usePersistedStates } from '#lib/hooks/usePersistedStates.svelte.js'

const OPEN_WIDGETS_STORAGE_KEY = 'test-widgets'
const WIDGET_RECTS_STORAGE_KEY = 'test-widget-rects'

export interface OpenResourceWidget {
	resourceName: string
	widgetId: string
}

export interface WidgetRect {
	x: number
	y: number
	width: number
	height: number
}

export const isWidgetOpen = (
	list: OpenResourceWidget[],
	resourceName: string,
	widgetId: string
): boolean => list.some((w) => w.resourceName === resourceName && w.widgetId === widgetId)

export const addWidget = (
	list: OpenResourceWidget[],
	resourceName: string,
	widgetId: string
): OpenResourceWidget[] =>
	isWidgetOpen(list, resourceName, widgetId) ? list : [...list, { resourceName, widgetId }]

export const removeWidget = (
	list: OpenResourceWidget[],
	resourceName: string,
	widgetId: string
): OpenResourceWidget[] =>
	list.filter((w) => !(w.resourceName === resourceName && w.widgetId === widgetId))

/** Moves an open entry to another widget id. A no-op when `fromId` is not open. */
export const renameWidget = (
	list: OpenResourceWidget[],
	resourceName: string,
	fromId: string,
	toId: string
): OpenResourceWidget[] =>
	isWidgetOpen(list, resourceName, fromId)
		? addWidget(removeWidget(list, resourceName, fromId), resourceName, toId)
		: list

export interface TestWidgetsStore {
	openFor(partID: string): OpenResourceWidget[]
	isOpen(partID: string, resourceName: string, widgetId: string): boolean
	setOpen(partID: string, resourceName: string, widgetId: string, on: boolean): void
	rectFor(partID: string, resourceName: string, widgetId: string): WidgetRect | undefined
	saveRect(partID: string, resourceName: string, widgetId: string, rect: WidgetRect): void
	/** Moves an open widget, and its saved geometry, from one widget id to another. */
	renameWidget(partID: string, resourceName: string, fromId: string, toId: string): void
}

/**
 * Self-contained state for the TestWidgets plugin: which registry widget panels
 * are open per part, and their persisted geometry. Call it while a component under
 * `<Visualizer>` initializes. Every caller in that visualizer shares one store, kept
 * under the visualizer's `storageKey`.
 */
export const useTestWidgets = (): TestWidgetsStore => {
	const persistedState = usePersistedStates()
	const open = persistedState<Record<string, OpenResourceWidget[]>>(OPEN_WIDGETS_STORAGE_KEY, {})
	const rects = persistedState<Record<string, WidgetRect>>(WIDGET_RECTS_STORAGE_KEY, {})

	return {
		openFor: (partID) => open.current[partID] ?? [],

		isOpen: (partID, resourceName, widgetId) =>
			isWidgetOpen(open.current[partID] ?? [], resourceName, widgetId),

		setOpen: (partID, resourceName, widgetId, on) => {
			const list = open.current[partID] ?? []
			const next = on
				? addWidget(list, resourceName, widgetId)
				: removeWidget(list, resourceName, widgetId)
			if (next.length === list.length) return

			open.current = { ...open.current, [partID]: next }
		},

		rectFor: (partID, resourceName, widgetId) =>
			rects.current[rectKey(partID, resourceName, widgetId)],

		saveRect: (partID, resourceName, widgetId, rect) => {
			rects.current = { ...rects.current, [rectKey(partID, resourceName, widgetId)]: rect }
		},

		renameWidget: (partID, resourceName, fromId, toId) => {
			const list = open.current[partID] ?? []
			const next = renameWidget(list, resourceName, fromId, toId)
			if (next === list) return

			open.current = { ...open.current, [partID]: next }

			const fromKey = rectKey(partID, resourceName, fromId)
			const { [fromKey]: rect, ...rest } = rects.current
			if (!rect) return

			rects.current = { [rectKey(partID, resourceName, toId)]: rect, ...rest }
		},
	}
}

const rectKey = (partID: string, resourceName: string, widgetId: string) =>
	`${partID} ${resourceName} ${widgetId}`
