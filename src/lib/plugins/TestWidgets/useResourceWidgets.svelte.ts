import type { ResourceName } from '@viamrobotics/sdk'
import type { ResourceWidgetDefinition } from '@viamrobotics/test-widgets'

import { usePartID } from '#lib/hooks/usePartID.svelte.js'
import { useResourceByName } from '#lib/hooks/useResourceByName.svelte.js'

import { collectResourceWidgets } from './collectResourceWidgets'
import { findLegacyWidgetKey } from './findLegacyWidgetKey'
import { useTestWidgets } from './useTestWidgets.svelte'

export interface ResolvedResourceWidget {
	key: string
	resource: ResourceName
	widgetId: string
	label: string
	definition: ResourceWidgetDefinition
}

const widgetKey = (resourceName: string, widgetId: string) => `${resourceName}__${widgetId}`

/**
 * Resolves the plugin's open-widget list for the current part into renderable
 * registry components. Entries whose resource is momentarily absent (reconnect) or
 * whose widget id no longer exists are skipped from rendering but kept in the store,
 * so panels reappear when the resource returns.
 *
 * Ids saved against test-widgets 0.20.0 are rewritten to their 1.0 keys the first time
 * their resource is present, since the conversion needs the resource's API.
 *
 * Must be called inside `<SceneProviders>`, where `provideResourceByName` runs.
 */
export const useResourceWidgets = () => {
	const store = useTestWidgets()
	const partID = usePartID()
	const resourceByName = useResourceByName()

	const current = $derived.by(() => {
		const open = store.openFor(partID.current)
		const resolved: ResolvedResourceWidget[] = []

		for (const entry of open) {
			const resource = resourceByName.current[entry.resourceName]
			if (!resource) continue

			const widget = collectResourceWidgets(resource).find((option) => option.id === entry.widgetId)
			if (!widget) continue

			resolved.push({
				key: widgetKey(entry.resourceName, entry.widgetId),
				resource,
				widgetId: entry.widgetId,
				label: widget.label,
				definition: widget.definition,
			})
		}

		return resolved
	})

	$effect(() => {
		const id = partID.current

		for (const entry of store.openFor(id)) {
			const resource = resourceByName.current[entry.resourceName]
			if (!resource) continue

			const widgets = collectResourceWidgets(resource)
			if (widgets.some((option) => option.id === entry.widgetId)) continue

			const key = findLegacyWidgetKey(resource, entry.widgetId)
			if (key === undefined || widgets.every((option) => option.id !== key)) continue

			store.renameWidget(id, entry.resourceName, entry.widgetId, key)
		}
	})

	return {
		get current() {
			return current
		},
	}
}
