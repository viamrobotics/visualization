<script lang="ts">
	import type { LineBasicMaterial } from 'three'

	import { T, useThrelte } from '@threlte/core/webgpu'
	import { HTML, MeshLineGeometry, MeshLineMaterial } from '@threlte/extras/webgpu'
	import { Group, Matrix4, Vector3 } from 'three'

	import { MOVE_GHOST_COLOR } from './moveGhostColor'

	interface Props {
		/** Where the frame is right now — world space, metres. */
		currentWorldMatrix: Matrix4
		/** Where the gizmo has staged it — world space, metres. */
		targetWorldMatrix: Matrix4
		/**
		 * How far the move goes, such as "120.3 mm · 15.0°", drawn at the middle of the travel line.
		 * Visual only: the panel carries the same text for assistive technology.
		 */
		travelLabel: string | undefined
		/**
		 * How far the IK estimate falls short, drawn beside the target. `undefined` while it reaches.
		 * Visual only, like `travelLabel`.
		 */
		residualLabel: string | undefined
	}

	const { currentWorldMatrix, targetWorldMatrix, travelLabel, residualLabel }: Props = $props()

	const { invalidate } = useThrelte()

	const AXES_LENGTH = 0.08
	/** Below this the travel line degenerates, so only the triad is worth drawing. */
	const MIN_TRAVEL = 0.001

	// Both ends of the travel line, reused across drag frames. The array the
	// derived returns is what tells the geometry to rebuild — a mutated `Vector3`
	// on its own is `===` its old self, so nothing downstream would see it.
	const origin = new Vector3()
	const end = new Vector3()

	const points = $derived.by(() => {
		origin.setFromMatrixPosition(currentWorldMatrix)
		end.setFromMatrixPosition(targetWorldMatrix)
		return [origin, end]
	})

	/** Read through `points` so the distance can never go stale against it. */
	const travel = $derived(points[0].distanceTo(points[1]))

	const hasTravelLine = $derived(travel > MIN_TRAVEL)

	/** Where the travel label sits: mid-line, or on the target for a rotation in place. */
	const travelLabelPosition = $derived(
		hasTravelLine
			? new Vector3().lerpVectors(points[0], points[1], 0.5).toArray()
			: points[1].toArray()
	)

	/**
	 * The staged pose is a rigid world transform, so the triad takes the matrix
	 * whole — no decompose, and no position/quaternion arrays per drag frame.
	 */
	const anchor = new Group()
	anchor.matrixAutoUpdate = false

	$effect.pre(() => {
		anchor.matrix.copy(targetWorldMatrix)
		anchor.updateMatrixWorld()
		invalidate()
	})

	/** Draw the ghost through occluding geometry — the goal is usually behind something. */
	const seeThrough = (material: LineBasicMaterial) => {
		material.depthTest = false
		material.transparent = true
		material.opacity = 0.9
	}
</script>

{#if hasTravelLine}
	<!-- The path from where the frame is to where it has been staged. -->
	<T.Mesh
		raycast={() => null}
		bvh={{ enabled: false }}
		renderOrder={1}
	>
		<MeshLineGeometry {points} />
		<MeshLineMaterial
			width={2}
			color={MOVE_GHOST_COLOR}
			depthTest={false}
			attenuate={false}
			dashArray={0.05}
			dashRatio={0.4}
			transparent
		/>
	</T.Mesh>
{/if}

<!-- The staged pose. The triad reads the orientation the gizmo can't in world space. -->
<T is={anchor}>
	<T.AxesHelper
		args={[AXES_LENGTH]}
		raycast={() => null}
		bvh={{ enabled: false }}
		renderOrder={1}
		oncreate={(ref) => seeThrough(ref.material as LineBasicMaterial)}
	/>

	<T.Mesh
		raycast={() => null}
		bvh={{ enabled: false }}
		renderOrder={1}
	>
		<T.SphereGeometry args={[0.008]} />
		<T.MeshBasicMaterial
			color={MOVE_GHOST_COLOR}
			depthTest={false}
			transparent
			opacity={0.5}
		/>
	</T.Mesh>
</T>

<!-- Styled like the measuring tool's label. `aria-hidden`, since the panel carries the same text. -->
{#if travelLabel}
	<HTML
		center
		position={travelLabelPosition}
		zIndexRange={[3, 0]}
		class="pointer-events-none"
	>
		<div
			aria-hidden="true"
			class="border border-black bg-white px-1 py-0.5 text-xs whitespace-nowrap"
		>
			{travelLabel}
		</div>
	</HTML>
{/if}

{#if residualLabel}
	<!-- Not centered: it hangs below and right of the target, clear of the triad and travel label. -->
	<HTML
		position={points[1].toArray()}
		zIndexRange={[3, 0]}
		class="pointer-events-none"
	>
		<div
			aria-hidden="true"
			class="text-warning-dark border-warning-medium bg-warning-light mt-4 ml-4 border px-1 py-0.5 text-xs whitespace-nowrap"
		>
			{residualLabel}
		</div>
	</HTML>
{/if}
