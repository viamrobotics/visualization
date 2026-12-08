<script lang="ts">
	import type { Entity } from 'koota'
	import type { HTMLAttributes } from 'svelte/elements'
	import type { Matrix4 } from 'three'

	import { Select, Tabs } from '@viamrobotics/prime-controls'
	import { useToast } from '@viamrobotics/prime-ui'
	import { MotionClient } from '@viamrobotics/sdk'
	import { createResourceClient, useResourceStatuses } from '@viamrobotics/svelte-sdk'

	import type { Pose, PosePatch } from '#lib/math/index.js'

	import CompactBanner from '#lib/components/overlay/CompactBanner.svelte'
	import DetailsPanel from '#lib/components/overlay/details/DetailsPanel.svelte'
	import {
		DEFAULT_ORIENTATION_FORMAT,
		ORIENTATION_FORMAT_KEY,
		type OrientationFormat,
	} from '#lib/components/overlay/details/orientationFormat.js'
	import SharedNumberFields from '#lib/components/overlay/details/SharedNumberFields.svelte'
	import { useArmClient } from '#lib/hooks/useArmClient.svelte.js'
	import { useFrames } from '#lib/hooks/useFrames.svelte.js'
	import { usePartID } from '#lib/hooks/usePartID.svelte.js'
	import { usePersistedStates } from '#lib/hooks/usePersistedStates.svelte.js'
	import { setOrientationFromEuler } from '#lib/math/transform.js'
	import { executeCommand } from '#lib/motion/planDoCommand.js'

	import Collisions from './collisions/Collisions.svelte'
	import { moveButtonAction } from './moveButtonAction'
	import { defaultMotionService, motionServiceNames } from './moveControls'
	import { moveExecutionOwner } from './moveExecutionOwner.svelte'
	import MoveGizmo from './MoveGizmo.svelte'
	import { moveGizmoOptions } from './moveGizmoOptions.svelte'
	import { moveGizmoOwner } from './moveGizmoOwner.svelte'
	import MoveJsonField from './MoveJsonField.svelte'
	import MovePreview from './MovePreview.svelte'
	import MoveTargetGhost from './MoveTargetGhost.svelte'
	import { fromDestinationPose, moveDelta, toDestinationPose } from './moveTargetPose'
	import { parseMoveOptions } from './parseMoveOptions'
	import { residualReadout } from './residualReadout'
	import SavePoseButton from './savedPoses/SavePoseButton.svelte'
	import StopMoveButton from './StopMoveButton.svelte'
	import { travelReadout } from './travelReadout'
	import { useGhostHandoff } from './useGhostHandoff.svelte'
	import { useIkGhost } from './useIkGhost.svelte'
	import { useMovedFrameMatrix } from './useMovedFrameMatrix.svelte'
	import { useMoveGhosts } from './useMoveGhosts.svelte'
	import { usePlanOnSettle } from './usePlanOnSettle.svelte'
	import { usePreviewMove } from './usePreviewMove.svelte'

	interface Props extends HTMLAttributes<HTMLDivElement> {
		/**
		The selected frame this panel is the details for.
		*/
		entity: Entity
		frameName: string
	}

	const { entity, frameName, ...rest }: Props = $props()

	/**
	The gizmo is dragged in world space, so the goal is committed against it.
	*/
	const WORLD_FRAME = 'world'

	const id = $props.id()
	const targetHeadingId = `${id}-target`
	const moveActionLineId = `${id}-move-action`

	const frames = useFrames()
	const armClient = useArmClient()
	const partID = usePartID()
	const toast = useToast()
	const motionResources = useResourceStatuses(() => partID.current, 'motion')

	const motionServices = $derived(
		motionServiceNames(
			motionResources.current.map((resource) => resource.name).filter((name) => name !== undefined)
		)
	)
	const defaultService = $derived(defaultMotionService(motionServices))

	let selectedService = $state<string>()
	const service = $derived(selectedService ?? defaultService)

	const motion = createResourceClient(
		MotionClient,
		() => partID.current,
		() => service
	)

	// Hand-written JSON is expensive to retype, and the panel unmounts with the
	// selection, so keep each frame's fields across mounts and reloads.
	const persistedState = usePersistedStates()
	const worldStateJson = $derived(
		persistedState(`move-world-state:${partID.current}:${frameName}`, '')
	)
	const constraintsJson = $derived(
		persistedState(`move-constraints:${partID.current}:${frameName}`, '')
	)

	/**
	This panel's own move is running, so it shows progress rather than disabling outright.
	*/
	const isExecuting = $derived(moveExecutionOwner.movingFrame === frameName)

	/**
	Another panel is already driving the machine; see `moveExecutionOwner` for why that matters.
	*/
	const isOtherPanelMoving = $derived(
		moveExecutionOwner.movingFrame !== undefined && moveExecutionOwner.movingFrame !== frameName
	)

	/**
	A resource *name* is not a client: names come from cache, while `createResourceClient` yields
	`undefined` until the connection is `CONNECTED`, so `service` can be set when `motion` is not.
	*/
	const canCommand = $derived(motion.current !== undefined && service !== undefined)

	/**
	The staged goal in world space, or `undefined` while the gizmo still tracks
	the frame. Raw because it is a Three.js instance replaced wholesale on every
	drag frame.
	*/
	let targetWorldMatrix = $state.raw<Matrix4>()

	/**
	The end effector, not the `<name>_origin` mount the scene draws the
	component at — that is the frame the motion service moves, so it is the
	frame the handle belongs on. Resolved in world space.
	*/
	const currentWorldMatrix = useMovedFrameMatrix(
		() => partID.current,
		() => frameName,
		() => true
	)

	// The handle is live for as long as the panel is. Claim the single gizmo slot
	// so only one open panel drags at a time.
	$effect(() => {
		moveGizmoOwner.arm(frameName)
		return () => moveGizmoOwner.disarm(frameName)
	})

	const isArmed = $derived(moveGizmoOwner.armedFrame === frameName)

	/**
	Another open panel took the gizmo out from under this one.
	*/
	const isPreempted = $derived(!isArmed)

	const isShowGizmo = $derived(isArmed && !isExecuting && currentWorldMatrix.current !== undefined)

	/**
	Whether the handle has been dragged off the frame's live pose.
	*/
	const isStaged = $derived(targetWorldMatrix !== undefined)

	/**
	What the readout describes: the staged goal once dragged, otherwise where
	the frame is right now. The panel shows the same rows either way, so the
	numbers are readable before the first drag rather than appearing with it.
	*/
	const readoutMatrix = $derived(targetWorldMatrix ?? currentWorldMatrix.current)

	// The handle is placed and dragged in world space, so the goal is expressed in
	// world too — no `<name>_origin` round-trip between what is dragged and what
	// is committed.
	const targetPose = $derived(readoutMatrix ? toDestinationPose(readoutMatrix) : undefined)

	const delta = $derived(
		readoutMatrix && currentWorldMatrix.current
			? moveDelta(currentWorldMatrix.current, readoutMatrix)
			: undefined
	)

	const orientationFormat = persistedState<OrientationFormat>(
		ORIENTATION_FORMAT_KEY,
		DEFAULT_ORIENTATION_FORMAT
	)

	/**
	The orientation as Euler angles (deg), for the Euler rotation tab.
	*/
	const eulerValue = $derived.by(() => {
		return targetPose ? targetPose.toEulerDegrees() : { roll: 0, pitch: 0, yaw: 0 };
	})

	const POSITION_FIELDS = [
		{ key: 'x', label: 'X' },
		{ key: 'y', label: 'Y' },
		{ key: 'z', label: 'Z' },
	] as const
	const ORIENTATION_FIELDS = [
		{ key: 'oX', label: 'X' },
		{ key: 'oY', label: 'Y' },
		{ key: 'oZ', label: 'Z' },
		{ key: 'theta', label: 'Th' },
	] as const
	const EULER_FIELDS = [
		{ key: 'roll', label: 'X' },
		{ key: 'pitch', label: 'Y' },
		{ key: 'yaw', label: 'Z' },
	] as const

	// Ghosts are entities, drawn by the scene's own renderers — see `moveGhosts`.
	// The subtree rides the delta between these two matrices, which the hook
	// composes itself so a live gizmo isn't allocating one per frame.
	useMoveGhosts(
		() => (isArmed ? entity : undefined),
		() => currentWorldMatrix.current,
		() => targetWorldMatrix
	)

	const ikGhost = useIkGhost({
		frames,
		frameName: () => frameName,
		currentPositions: (arm) => armClient.currentPositions[arm],
	})

	/**
	Stage an edited pose as the goal. Typing into a field before the first drag
	stages the frame's current pose with that one value changed, so the inputs
	and the gizmo are two views of the same goal.
	*/
	const stagePose = (pose: Pose) => {
		const matrix = fromDestinationPose(pose)
		targetWorldMatrix = matrix
		planOnSettle.edit()
		ikGhost.drag(matrix)
	}

	const stagePosePatch = (patch: PosePatch) => {
		if (targetPose) stagePose(targetPose.clone().merge(patch))
	}

	const stageEulerPatch = (patch: Partial<Record<'roll' | 'pitch' | 'yaw', number>>) => {
		if (!targetPose) return
		const pose = targetPose.clone()
		setOrientationFromEuler(targetPose, patch, pose)
		stagePose(pose)
	}

	const preview = usePreviewMove({
		frames,
		client: () => motion.current,
		service: () => service,
		frameName: () => frameName,
		destination: () => (targetPose ? { referenceFrame: WORLD_FRAME, pose: targetPose } : undefined),
		moveOptions: () => parseMoveOptions(worldStateJson.current, constraintsJson.current),
		// The other plan inputs are `replanOn` below, so one effect owns each input.
		invalidateOn: () => targetWorldMatrix,
	})

	const planOnSettle = usePlanOnSettle({
		preview,
		canPlan: () => isStaged && !isExecuting && !isOtherPanelMoving && canCommand,
		replanOn: () => [
			worldStateJson.current,
			constraintsJson.current,
			service,
			// `useFrames` refetches on every config revision, and kinematics that changed underneath a
			// drawn plan put the twins somewhere the machine never was.
			frames.parts,
		],
	})

	useGhostHandoff({
		status: () => preview.status,
		target: () => targetWorldMatrix,
		ikGhost,
	})

	const moveButton = $derived(
		moveButtonAction({
			status: preview.status,
			isStaged: isStaged,
			isMoving: isExecuting || isOtherPanelMoving,
			canCommand,
		})
	)

	const residualLine = $derived(residualReadout(ikGhost.residual))
	const travelLine = $derived(delta ? travelReadout(delta) : undefined)

	const isResetDisabled = $derived(!isStaged || isExecuting)

	/**
	Drop the staged goal so the gizmo snaps back to wherever the frame is now.
	*/
	const resetTarget = () => {
		targetWorldMatrix = undefined
		planOnSettle.cancel()
	}

	/**
	Runs the trajectory the preview drew, exactly as drawn. `execute` does not replan, which is
	the point: the preview is what is being approved.
	*/
	const executePreviewedMove = async () => {
		const client = motion.current
		if (!client || preview.status !== 'ready' || !moveExecutionOwner.claim(frameName)) return

		let didFail = false
		try {
			// `execute` answers `{execute: true}` or errors; there is no partial-success reply to read.
			await client.doCommand(executeCommand(preview.trajectory))
			toast.success(`Moved "${frameName}" along the previewed plan.`)
			resetTarget()
		} catch (error) {
			toast.danger(
				error instanceof Error ? error.message : `Failed to execute the plan for "${frameName}".`
			)
			// RDK batches the waypoints to the component, which can stop anywhere along them, so the
			// drawn plan no longer starts where the machine is.
			didFail = true
		} finally {
			moveExecutionOwner.release(frameName)
		}
		if (didFail) planOnSettle.replan()
	}

	const executeMove = async () => {
		const client = motion.current
		if (!client || !targetPose || !service || !isStaged || !moveExecutionOwner.claim(frameName)) return

		// Canceling before rather than after drops a plan still in flight, which would otherwise land
		// and describe a configuration the machine has already left.
		planOnSettle.cancel()
		let didFail = false
		try {
			const { worldState, constraints } = parseMoveOptions(
				worldStateJson.current,
				constraintsJson.current
			)
			const isSuccess = await client.move(
				{ referenceFrame: WORLD_FRAME, pose: targetPose },
				frameName,
				worldState,
				constraints
			)
			if (isSuccess) {
				toast.success(`Moved "${frameName}" to the target.`)
				resetTarget()
			} else {
				toast.warning(`Move for "${frameName}" did not complete.`)
				didFail = true
			}
		} catch (error) {
			toast.danger(error instanceof Error ? error.message : `Failed to move "${frameName}".`)
			didFail = true
		} finally {
			moveExecutionOwner.release(frameName)
		}
		// Replanned after the lock is released, so the panel never sits at `idle` with a target staged.
		if (didFail) planOnSettle.replan()
	}

	const runMoveButton = () => {
		if (moveButton.action === 'run-drawn-plan') void executePreviewedMove()
		else if (moveButton.action === 'plan-and-move') void executeMove()
	}
</script>

<DetailsPanel
	entities={[entity]}
	{...rest}
>
	<div class="bg-extralight px-2 pt-3 pb-2">
		<div class="flex flex-col gap-4">
			{#if service}
				<div>
					<strong class="font-semibold">motion service</strong>
					<Select
						aria-label="motion service"
						items={motionServices.map((name) => ({ value: name, label: name }))}
						bind:value={() => service, (next) => (selectedService = next)}
					/>
				</div>
			{:else}
				<p class="text-subtle-2">No motion service available.</p>
			{/if}

			<!-- Options for the motion service, sent by both the plan and the Move fallback. -->
			<div class="flex flex-col gap-1">
				<MoveJsonField
					label="World state"
					value={worldStateJson.current}
					onChange={(next) => (worldStateJson.current = next)}
				/>
				<MoveJsonField
					label="Constraints"
					value={constraintsJson.current}
					onChange={(next) => (constraintsJson.current = next)}
				/>
			</div>
		</div>
	</div>

	<div class="bg-extralight flex flex-col gap-4 px-2 pt-3 pb-2">
		{#if isPreempted}
			<!-- `role={null}`: this notice had no live region before, and a panel taking the gizmo is not urgent. -->
			<CompactBanner role={null}>
				<div class="flex items-center justify-between gap-2">
					<span>Another move panel has the gizmo.</span>
					<button
						type="button"
						class="button button-compact button-ghost"
						onclick={() => moveGizmoOwner.arm(frameName)}
					>
						Use it here
					</button>
				</div>
			</CompactBanner>
		{/if}

		<section
			class="flex flex-col gap-2"
			aria-labelledby={targetHeadingId}
		>
			<div class="flex items-center justify-between">
				<h4
					id={targetHeadingId}
					class="text-subtle-2"
				>
					Target
				</h4>
				<button
					type="button"
					class="button button-compact button-ghost"
					aria-disabled={isResetDisabled || undefined}
					title="Put the target back where the frame is"
					onclick={() => {
						if (!isResetDisabled) resetTarget()
					}}
				>
					Reset
				</button>
			</div>

			{#if targetPose}
				<div>
					<strong class="font-semibold">world position</strong>
					<span class="text-subtle-2">(mm)</span>

					<SharedNumberFields
						aria-label="move target position (mm)"
						fields={POSITION_FIELDS}
						values={{ x: targetPose.x, y: targetPose.y, z: targetPose.z }}
						disabled={isExecuting}
						onchange={stagePosePatch}
					/>
				</div>

				<div>
					<strong class="font-semibold">world orientation</strong>

					<Tabs
						bind:value={
							() => orientationFormat.current,
							(next) => (orientationFormat.current = next as OrientationFormat)
						}
					>
						<Tabs.List aria-label="move target orientation format">
							<Tabs.Trigger value="ov">OV (deg)</Tabs.Trigger>
							<Tabs.Trigger value="euler">Euler (deg)</Tabs.Trigger>
						</Tabs.List>
						<Tabs.Content value="ov">
							<SharedNumberFields
								aria-label="move target orientation (OV, deg)"
								fields={ORIENTATION_FIELDS}
								values={{
									oX: targetPose.oX,
									oY: targetPose.oY,
									oZ: targetPose.oZ,
									theta: targetPose.theta,
								}}
								disabled={isExecuting}
								onchange={stagePosePatch}
							/>
						</Tabs.Content>
						<Tabs.Content value="euler">
							<SharedNumberFields
								aria-label="move target orientation (Euler, deg)"
								fields={EULER_FIELDS}
								values={eulerValue}
								disabled={isExecuting}
								onchange={stageEulerPatch}
							/>
						</Tabs.Content>
					</Tabs>
				</div>
			{:else}
				<p class="text-subtle-2">Resolving the frame's pose…</p>
			{/if}

			<!-- Drawn in the scene beside the travel line. This copy is the one assistive technology reads. -->
			{#if travelLine}
				<p class="sr-only">Travel: {travelLine}</p>
			{/if}
		</section>

		<MovePreview
			{preview}
			{frameName}
		>
			{#if residualLine}
				<!--
					Drawn in the scene beside the target, so this copy is for assistive technology only. The IK
					ghost is an estimate, so this warns and never holds Move back. Not a live region: it changes
					on every drag frame, and a screen reader would queue one announcement per frame.
				-->
				<p class="sr-only">{residualLine}</p>
			{/if}
		</MovePreview>

		<Collisions />

		<!--
			Last and apart, because Move drives hardware. Save current pose sits at the far end, so it
			does not read as saving the staged target Move is about to go to. All stay mounted when
			disabled, so nothing shifts under the cursor or drops keyboard focus.
		-->
		<div class="border-light flex flex-col gap-1 border-t pt-3">
			<div class="flex items-center justify-between gap-2">
				<button
					type="button"
					class="button button-compact button-success"
					aria-disabled={moveButton.action === 'disabled' || undefined}
					aria-busy={isExecuting || undefined}
					aria-describedby={moveActionLineId}
					onclick={runMoveButton}
				>
					{#if isExecuting}
						<span
							class="progress-dots"
							aria-hidden="true"
						></span>
					{/if}
					Move
				</button>
				<StopMoveButton
					arm={frameName}
					isMoving={isExecuting}
				/>
				{#if armClient.names.includes(frameName)}
					<SavePoseButton
						arm={frameName}
						hasStagedMove={isStaged}
					/>
				{/if}
			</div>
			<p
				id={moveActionLineId}
				class="text-subtle-2"
			>
				{moveButton.line}
			</p>
		</div>
	</div>
</DetailsPanel>

{#if isShowGizmo && currentWorldMatrix.current}
	<MoveGizmo
		currentWorldMatrix={currentWorldMatrix.current}
		{targetWorldMatrix}
		mode={moveGizmoOptions.mode}
		space={moveGizmoOptions.space}
		onDrag={(matrix: Matrix4) => {
			targetWorldMatrix = matrix
			planOnSettle.drag()
			ikGhost.drag(matrix)
		}}
		onRelease={planOnSettle.release}
	/>
{/if}

{#if isArmed && targetWorldMatrix && currentWorldMatrix.current}
	<MoveTargetGhost
		currentWorldMatrix={currentWorldMatrix.current}
		{targetWorldMatrix}
		travelLabel={travelLine}
		residualLabel={residualLine}
	/>
{/if}
