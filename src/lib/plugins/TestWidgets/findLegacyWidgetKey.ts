import type { ResourceName } from '@viamrobotics/sdk'

import { formatResourceAPI } from '@viamrobotics/test-widgets'
import { widgetKeyFromLegacyId } from '@viamrobotics/test-widgets/widgets'

/**
 * Converts a widget id this plugin saved against test-widgets 0.20.0 (kebab-case, such as
 * `set-rpm` or `do-command`) to its 1.0 catalog key. Returns `undefined` for an id with no
 * successor, such as the composite card 1.0 removed.
 *
 * `widgetKeyFromLegacyId` is deprecated upstream. Delete this file, and its caller in
 * `useResourceWidgets`, when test-widgets removes it.
 */
export const findLegacyWidgetKey = (resource: ResourceName, widgetId: string): string | undefined =>
	widgetKeyFromLegacyId(formatResourceAPI(resource), widgetId)
