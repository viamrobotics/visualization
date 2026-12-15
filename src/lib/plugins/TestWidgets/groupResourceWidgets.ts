import type { ResourceWidgetEntry } from './collectResourceWidgets'

/** Catalog key of the Stop widget, which every resource that moves has. */
export const STOP_WIDGET_ID = 'stop'

export interface ResourceWidgetGroups {
	/** The resource's Stop widget, kept apart so it can stay in reach while another widget moves it. */
	stop: ResourceWidgetEntry | undefined
	/** Bespoke controls, such as jog and quick move. */
	controls: ResourceWidgetEntry[]
	/** One-method widgets, Stop excluded. */
	apis: ResourceWidgetEntry[]
}

/** Splits a resource's widgets into its Stop widget, its controls, and its one-method widgets. */
export const groupResourceWidgets = (widgets: ResourceWidgetEntry[]): ResourceWidgetGroups => {
	const groups: ResourceWidgetGroups = { stop: undefined, controls: [], apis: [] }

	for (const widget of widgets) {
		if (widget.id === STOP_WIDGET_ID) {
			groups.stop = widget
		} else if (widget.definition.kind === 'control') {
			groups.controls.push(widget)
		} else {
			groups.apis.push(widget)
		}
	}

	return groups
}
