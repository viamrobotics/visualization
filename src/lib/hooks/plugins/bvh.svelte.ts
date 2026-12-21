import { injectPlugin, isInstanceOf } from '@threlte/core/webgpu'
import { BatchedMesh, Mesh, Points, type Raycaster } from 'three'
import {
	acceleratedRaycast,
	BVHHelper,
	type BVHOptions,
	computeBatchedBoundsTree,
	computeBoundsTree,
	disposeBatchedBoundsTree,
	disposeBoundsTree,
	PointsBVH,
	SAH,
} from 'three-mesh-bvh'

import { PointCloud } from '#lib/three/PointCloud.js'
import { pointsBvhOptions, raycastNearestPointToRay } from '#lib/three/pointsBvh.js'

interface Options extends BVHOptions {
	helper?: boolean
	enabled?: boolean
}

/** `Line2` and its base, which raycast in screen space against their own segments. */
function isLineSegments2(object: object): boolean {
	return 'isLineSegments2' in object && object.isLineSegments2 === true
}

export const bvh = (raycaster: Raycaster, options?: () => Options) => {
	const bvhOptions = $derived<Options>({
		strategy: SAH,
		verbose: false,
		setBoundingBox: true,
		maxDepth: 20,
		targetLeafSize: 10,
		indirect: false,
		helper: false,
		...options?.(),
	})

	raycaster.firstHitOnly = true
	raycaster.params.Points.threshold = 0.005

	injectPlugin('bvh', (args) => {
		const { props } = $derived(args)
		const opts = $derived<Options>(props.bvh ? { ...bvhOptions, ...props.bvh } : bvhOptions)

		let computed = false
		let helper: BVHHelper | undefined

		$effect(() => {
			const { ref } = args

			if (computed || opts.enabled === false) return

			// Some PCDs parse without a position attribute, and the BVH build reads it.
			if (ref instanceof PointCloud && ref.cloud.attributes.position) {
				ref.cloud.computeBoundsTree = computeBoundsTree
				ref.cloud.disposeBoundsTree = disposeBoundsTree
				if (!ref.cloud.boundsTree) {
					computeBoundsTree.call(ref.cloud, { type: PointsBVH, ...opts, ...pointsBvhOptions })
				}
			} else if (isInstanceOf(ref, 'Points') && ref.geometry?.attributes.position) {
				ref.geometry.computeBoundsTree = computeBoundsTree
				ref.geometry.disposeBoundsTree = disposeBoundsTree
				ref.raycast = raycastNearestPointToRay
				// A cloud parsed in a worker arrives with its tree already built, and rebuilding it
				// here would stall the main thread for as long as the parse itself took.
				if (!ref.geometry.boundsTree) {
					computeBoundsTree.call(ref.geometry, { type: PointsBVH, ...opts, ...pointsBvhOptions })
				}
			} else if (isInstanceOf(ref, 'BatchedMesh')) {
				/* @ts-expect-error Some sort of ambient type is conflicing here, likely from @threlte/extras */
				ref.geometry.computeBoundsTree = computeBatchedBoundsTree
				ref.geometry.disposeBoundsTree = disposeBatchedBoundsTree
				ref.raycast = acceleratedRaycast
				// Line2 is a Mesh whose `position` holds only the quad each segment is drawn from, so a BVH over it hits an invisible quad near the origin.
			} else if (
				isInstanceOf(ref, 'Mesh') &&
				!isLineSegments2(ref) &&
				ref.geometry?.attributes.position
			) {
				ref.geometry.computeBoundsTree = computeBoundsTree
				ref.geometry.disposeBoundsTree = disposeBoundsTree
				ref.raycast = acceleratedRaycast
				computeBoundsTree.call(ref.geometry, opts)
			} else {
				return
			}

			if (opts.helper) {
				helper = new BVHHelper(ref, ref instanceof PointCloud ? ref.cloud.boundsTree : null)
				ref.add(helper)
			}
			computed = true
		})

		$effect(() => {
			const { ref } = args
			return () => {
				if (!computed) return
				if (ref instanceof PointCloud) {
					ref.cloud.disposeBoundsTree?.()
				} else if (isInstanceOf(ref, 'Points')) {
					ref.geometry.disposeBoundsTree?.()
					ref.raycast = Points.prototype.raycast
				} else if (isInstanceOf(ref, 'BatchedMesh')) {
					ref.geometry.disposeBoundsTree?.()
					ref.raycast = BatchedMesh.prototype.raycast
				} else if (isInstanceOf(ref, 'Mesh')) {
					ref.geometry.disposeBoundsTree?.()
					ref.raycast = Mesh.prototype.raycast
				}
				if (helper) {
					ref.remove(helper)
					helper = undefined
				}
				computed = false
			}
		})
	})
}
