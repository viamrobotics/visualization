<!--
@component

Poses one live-machine frame and mirrors the pose into its `LiveMatrix`. Joint readings pose it
when every component on its path has one that fits its kinematics, and a frame with no joint on its
path is posed from the config alone. Only a frame neither explains polls `getPose`.

Renders nothing. Reports its pose state to `providePoses`, which owns the poll-wide staleness and
refetch.
-->
<script
	lang="ts"
	module
>
	import { Pose } from '#lib/math/index.js'

	const tempPose = new Pose()
</script>

<script lang="ts">
	import type { commonApi } from '@viamrobotics/sdk'
	import type { Entity } from 'koota'

	import { createRobotQuery } from '@viamrobotics/svelte-sdk'

	import { traits, useParentName, useTrait } from '#lib/ecs/index.js'
	import { useEventBus } from '#lib/hooks/useEventBus.js'
	import { useFramePosing } from '#lib/hooks/useFramePosing.js'

	interface Props {
		entity: Entity
	}

	let { entity }: Props = $props()

	const posing = useFramePosing('<FramePose>')
	const bus = useEventBus()
	const name = useTrait(() => entity, traits.Name)
	const parentName = useParentName(() => entity)

	// `''` once the entity is gone: a destroyed entity has no `Name`, and rdk rejects a nameless pose request.
	const queryName = $derived(posing.resolveQueryName(name.current) ?? '')
	// Parent too: measured from a parent arm's tip, children would mount at the wrong end of the arm.
	const queryParent = $derived(posing.resolveQueryName(parentName.current) ?? 'world')
	const framePosing = $derived(posing.resolvePosing(queryName, queryParent))

	/** The explained path, when every component moving it has readable inputs. */
	const computed = $derived(
		framePosing.kind === 'explained' &&
			[...framePosing.components].every((component) => posing.isReadable(component))
			? framePosing
			: undefined
	)

	const query = createRobotQuery(
		posing.robotClient,
		'getPose',
		() => [queryName, queryParent, []] as [string, string, commonApi.Transform[]],
		() => ({
			...posing.queryOptions,
			enabled: posing.queryOptions.enabled && queryName !== '' && computed === undefined,
		})
	)

	const readings = $derived(
		computed
			? [...computed.components].flatMap((component) => {
					const reading = posing.findReading(component)
					return reading ? [reading] : []
				})
			: []
	)

	const liveMatrix = $derived.by(() => {
		if (computed) return posing.computeMatrix(computed)
		const pose = query.data?.pose
		return pose ? tempPose.copy(pose).toMatrix4() : undefined
	})

	const error = $derived(
		computed ? (readings.find((reading) => reading.error)?.error ?? null) : query.error
	)
	const isFetching = $derived(
		computed ? readings.some((reading) => reading.isFetching) : query.isFetching
	)

	$effect(() => {
		posing.report(entity, {
			name: name.current,
			computedComponents: computed?.components,
			pollUpdatedAt: computed ? undefined : query.dataUpdatedAt,
			refetch: () => query.refetch(),
		})
	})

	$effect(() => () => posing.forget(entity))

	// Errors are always reported per frame: they mark the frame's row in the world tree.
	$effect(() => {
		if (error) {
			bus.publish('diagnostic', {
				message: `Error fetching pose for ${name.current}: ${error.message}`,
				level: 'error',
				target: { resource: name.current, folder: 'frames' },
				source: posing.diagnosticSource,
			})
		} else if (isFetching && !posing.isLiveRate) {
			bus.publish('diagnostic', {
				message: `Fetching pose for ${name.current}...`,
				level: 'info',
				target: { resource: name.current, folder: 'frames' },
				source: posing.diagnosticSource,
			})
		}
	})

	// Writing `LiveMatrix` signals `entity.changed`, which drives the deferred world-matrix walk.
	$effect(() => {
		const matrix = liveMatrix
		if (!matrix || !entity.isAlive()) return

		const live = entity.get(traits.LiveMatrix)
		if (live) {
			// Every computed frame re-derives on any component's reading. Only a moved frame is written.
			if (live.equals(matrix)) return
			live.copy(matrix)
			entity.changed(traits.LiveMatrix)
		} else {
			entity.add(traits.LiveMatrix(matrix.clone()))
		}
	})
</script>
