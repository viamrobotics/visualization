import type { ResourceName } from '@viamrobotics/sdk'

import {
	formatResourceAPI,
	ResourceTriplets,
	type ResourceWidgetDefinition,
	showResourceWidget,
	supportsDoCommand,
} from '@viamrobotics/test-widgets'
import { commonWidgets, widgetsForResource } from '@viamrobotics/test-widgets/widgets'

/** One widget a resource offers: a toggle in the Widgets list and a widget in the Test tab. */
export interface ResourceWidgetEntry {
	/** The widget's catalog key, in camelCase. Safe to persist. */
	id: string
	label: string
	definition: ResourceWidgetDefinition
}

/**
 * Widget id for a resource's generic DoCommand control. Offered for every
 * DoCommand-capable resource we surface (see {@link collectResourceWidgets}).
 */
export const DO_COMMAND_WIDGET_ID = 'doCommand'

/**
 * The registry (`showResourceWidget`) hides the built-in motion service to match the
 * Viam app's control page, which omits it so users aren't confused by a control for a
 * service they never added to their config. In these tools the motion service is a
 * first-class control, so we surface its DoCommand despite that filter.
 */
const isMotionService = (resource: ResourceName): boolean =>
	formatResourceAPI(resource) === ResourceTriplets.Motion

/** A catalog key names a method or control in camelCase. Its label is the same name in PascalCase. */
const formatKeyLabel = (key: string): string => key.charAt(0).toUpperCase() + key.slice(1)

/**
 * The widgets a resource offers:
 *
 *  - The resource's own catalog widgets, in the catalog's declared order.
 *  - Every DoCommand-capable resource we surface also gets the generic DoCommand control,
 *    appended last. For generic components/services (which have no catalog entry) this is
 *    the only widget, matching the Viam app control page. It stays hidden for resources the
 *    registry hides (data manager, sensors service, shell, internal) and for ML Model.
 *  - Anything unwidgetable returns `[]` and is hidden from the list.
 */
export const collectResourceWidgets = (resource: ResourceName): ResourceWidgetEntry[] => {
	const own = widgetsForResource(resource)?.widgets ?? {}
	const widgets: ResourceWidgetEntry[] = Object.entries(own).map(([id, definition]) => ({
		id,
		label: formatKeyLabel(id),
		definition,
	}))

	if (supportsDoCommand(resource) && (showResourceWidget(resource) || isMotionService(resource))) {
		widgets.push({
			id: DO_COMMAND_WIDGET_ID,
			label: formatKeyLabel(DO_COMMAND_WIDGET_ID),
			// The catalog types DoCommand's bindable `input` prop, which this plugin leaves unbound.
			definition: commonWidgets.widgets.doCommand as ResourceWidgetDefinition,
		})
	}

	return widgets
}
