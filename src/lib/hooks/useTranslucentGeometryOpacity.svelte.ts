import { setOrAddTrait, traits, useQuery } from '#lib/ecs/index.js'

import { useSettings } from './useSettings.svelte'

/**
 * Keeps every `TranslucentGeometry` entity's `Opacity` at the geometry opacity setting
 * times its scale, for entities spawned before and after a change to the setting.
 */
export const useTranslucentGeometryOpacity = () => {
	const settings = useSettings()
	const entities = useQuery(traits.TranslucentGeometry)

	$effect(() => {
		const geometryOpacity = settings.current.geometryOpacity

		for (const entity of entities.current) {
			const scale = entity.get(traits.TranslucentGeometry)?.scale ?? 1
			const opacity = geometryOpacity * scale

			if (entity.get(traits.Opacity) !== opacity) {
				setOrAddTrait(entity, traits.Opacity, opacity)
			}
		}
	})
}
