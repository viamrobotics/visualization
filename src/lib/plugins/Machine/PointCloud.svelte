<script lang="ts">
	import type { Entity } from 'koota'

	import { CameraClient } from '@viamrobotics/sdk'
	import { createResourceClient, createResourceQuery } from '@viamrobotics/svelte-sdk'
	import { MathUtils } from 'three'

	import { createBufferGeometry, updateBufferGeometry } from '#lib/attribute.js'
	import { ColorFormat } from '#lib/buf/draw/v1/metadata_pb.js'
	import { RefetchRates } from '#lib/components/overlay/refetchRates.js'
	import { hierarchy, setOrAddTrait, traits, useWorld } from '#lib/ecs/index.js'
	import { useEventBus } from '#lib/hooks/useEventBus.js'
	import { usePointClouds } from '#lib/hooks/usePointclouds.svelte.js'
	import { RefreshRates, useSettings } from '#lib/hooks/useSettings.svelte.js'
	import { parsePcdInWorker } from '#lib/loaders/pcd/index.js'
	import { attachPointsBvh } from '#lib/three/pointsBvh.js'

	interface Props {
		partID: string
		name: string
	}

	let { partID, name }: Props = $props()

	const world = useWorld()
	const bus = useEventBus()
	const settings = useSettings()
	const { refetchers } = usePointClouds()
	const { refreshRates, disabledCameras } = $derived(settings.current)

	const client = createResourceClient(
		CameraClient,
		() => partID,
		() => name
	)

	const properties = createResourceQuery(client, 'getProperties', {
		staleTime: Infinity,
		refetchOnMount: false,
		refetchInterval: false,
	})

	const interval = $derived(refreshRates[RefreshRates.pointclouds])

	const isEnabled = $derived(
		!properties.isPending &&
			interval !== RefetchRates.OFF &&
			disabledCameras[name] !== true
	)

	const query = createResourceQuery(client, 'getPointCloud', () => ({
		enabled: isEnabled,
		// The chosen refresh rate should be the only thing that fetches.
		refetchOnWindowFocus: false,
		refetchInterval: interval === RefetchRates.MANUAL ? (false as const) : interval,
	}))

	/**
	A camera that cannot serve pointclouds is disabled once, and a user can
	still turn it back on by hand.
	*/
	$effect(() => {
		if (properties.data?.supportsPcd === false && disabledCameras[name] === undefined) {
			disabledCameras[name] = true
		}
	})

	$effect(() => {
		const registration = `${partID}:${name}`
		refetchers.set(registration, () => query.refetch())
		return () => refetchers.delete(registration)
	})

	const logTarget = $derived({ resource: name, folder: 'pointclouds' })
	const source = MathUtils.generateUUID()

	/**
	A disabled camera has stopped reporting, so it withdraws what it already
	logged rather than leaving its last failure on its tree rows. So does one whose
	machine changed, even when the next machine has a camera of the same name.
	*/
	$effect(() => {
		if (!isEnabled) return

		void partID
		void name
		return () => bus.publish('diagnostic-cleared', { source })
	})

	$effect(() => {
		// A disabled query keeps its last error, which would log again on the way out.
		if (!isEnabled) return

		if (query.isFetching) {
			bus.publish('diagnostic', {
				message: `Fetching pointcloud for ${name}...`,
				level: 'info',
				target: logTarget,
				source,
			})
		} else if (query.error) {
			bus.publish('diagnostic', {
				message: `Error fetching pointcloud from ${name}: ${query.error.message}`,
				level: 'error',
				target: logTarget,
				source,
			})
		}
	})

	let entity: Entity | undefined

	const destroyEntity = () => {
		if (entity && world.has(entity)) {
			entity.destroy()
		}
		entity = undefined
	}

	$effect(() => {
		const { data } = query
		let isDisposed = false

		if (!isEnabled) {
			destroyEntity()
			return
		}

		// No answer yet, which is not the same as a camera answering with no
		// points. A pending query must leave the drawn cloud alone.
		if (data === undefined) {
			return
		}

		if (data.length === 0) {
			destroyEntity()
			return
		}

		parsePcdInWorker(data, settings.current.pointBudget)
			.then(({ boundsTree, positions, colors, bounds, shuffled }) => {
				if (isDisposed) {
					return
				}

				const metadata = {
					colors,
					colorFormat: ColorFormat.RGB,
				}

				if (entity) {
					hierarchy.setParent(entity, name)
					const geometry = entity.get(traits.BufferGeometry)

					if (geometry) {
						updateBufferGeometry(geometry, positions, metadata, bounds)
						// Replaces the tree built for the points this refresh just overwrote.
						if (boundsTree) attachPointsBvh(geometry, boundsTree)
						setOrAddTrait(entity, traits.PointSampling, {
							total: positions.length / 3,
							shuffled,
						})
						return
					}
				}

				const geometry = createBufferGeometry(positions, metadata, bounds)
				if (boundsTree) attachPointsBvh(geometry, boundsTree)

				entity = world.spawn(
					...hierarchy.parentTraits(name),
					traits.Name(`${name} pointcloud`),
					traits.BufferGeometry(geometry),
					traits.Points,
					traits.PointSampling({ total: positions.length / 3, shuffled }),
					traits.PointCloudAPI
				)
			})
			.catch((error) => {
				if (isDisposed) {
					return
				}

				bus.publish('diagnostic', {
					message: error?.reason ?? error?.message ?? 'Failed to parse pointcloud',
					level: 'error',
					target: logTarget,
					source,
				})
			})

		return () => {
			isDisposed = true
		}
	})

	$effect(() => destroyEntity)
</script>
