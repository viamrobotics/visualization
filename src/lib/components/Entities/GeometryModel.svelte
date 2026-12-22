<!--
@component

Renders an entity's `Model`
-->
<script lang="ts">
	import type { Entity } from 'koota'

	import { T, useThrelte } from '@threlte/core/webgpu'
	import { Group } from 'three'

	import { traits, useTrait } from '#lib/ecs/index.js'
	import { useSettings } from '#lib/hooks/useSettings.svelte.js'
	import { Pose } from '#lib/math/index.js'

	import { cloneWithOwnMaterials } from './cloneWithOwnMaterials'
	import { useEntityEvents } from './hooks/useEntityEvents.svelte'
	import { setModelGhostAppearance } from './setModelGhostAppearance'
	import { setModelOpacity } from './setModelOpacity'
	import { setModelWireframe } from './setModelWireframe'

	interface Props {
		entity: Entity
	}

	const { entity }: Props = $props()

	const settings = useSettings()

	const { invalidate } = useThrelte()

	const source = useTrait(() => entity, traits.Model)
	const worldMatrix = useTrait(() => entity, traits.WorldMatrix)
	const center = useTrait(() => entity, traits.Center)
	const modelCenter = useTrait(() => entity, traits.ModelCenter)
	const invisible = useTrait(() => entity, traits.InheritedInvisible)
	/**
	 * The override alone, not `useOpacity`. This entity is a collider frame that
	 * a CAD model stands in for, so its `Opacity` describes the collider and
	 * applying it here would fade the model the collider's translucency exists to
	 * reveal. A user's edit is about whatever they can see, so that one lands.
	 */
	const override = useTrait(() => entity, traits.OpacityOverride)
	const ghostModelKey = useTrait(() => entity, traits.GhostModelKey)
	const ghostColor = useTrait(() => entity, traits.Color)
	// A ghost's `Opacity` is its translucency as a ghost, not a collider's, so it does apply.
	const ghostOpacity = useTrait(() => entity, traits.Opacity)

	const isGhost = $derived(ghostModelKey.current !== undefined)
	const opacity = $derived(isGhost ? (ghostOpacity.current ?? 1) : (override.current ?? 1))

	const model = $derived(source.current ? cloneWithOwnMaterials(source.current) : undefined)
	// A model built against its collider's offset, from a module with no visual geometry, sits at `Center`.
	const placement = $derived(modelCenter.current ?? center.current)

	const group = new Group()
	group.matrixAutoUpdate = false

	$effect(() => {
		if (!worldMatrix.current) return
		group.matrix.copy(worldMatrix.current)
		group.updateMatrixWorld()
		invalidate()
	})

	const tempPose = new Pose()

	$effect(() => {
		if (!model) return

		if (placement) {
			tempPose.copy(placement).toObject3D(model)
		} else {
			model.position.set(0, 0, 0)
			model.quaternion.identity()
		}
		invalidate()
	})

	$effect(() => {
		if (!model) return
		setModelWireframe(model, settings.current.renderMode === 'wireframe')
		invalidate()
	})

	$effect(() => {
		if (!model) return
		setModelOpacity(model, opacity)
		invalidate()
	})

	$effect(() => {
		if (!model || !isGhost || !ghostColor.current) return
		setModelGhostAppearance(model, ghostColor.current)
		invalidate()
	})

	const events = useEntityEvents(() => entity)
</script>

{#if model}
	<T
		is={group}
		visible={invisible.current !== true}
	>
		<T
			is={model}
			name={entity}
			{...events}
		/>
	</T>
{/if}
