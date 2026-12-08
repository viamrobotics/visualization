<script lang="ts">
	import { Controller } from '@threlte/xr'

	import { useSettings } from '#lib/hooks/useSettings.svelte.js'

	import ArmTeleop from '../ArmTeleop.svelte'

	const settings = useSettings()

	const config = $derived(settings.current.xrController)

	const leftArmName = $derived(config.left.armName)
	const leftGripperName = $derived(config.left.gripperName)
	const leftScaleFactor = $derived(config.left.scaleFactor)
	const isLeftRotationEnabled = $derived(config.left.rotationEnabled)

	const rightArmName = $derived(config.right.armName)
	const rightGripperName = $derived(config.right.gripperName)
	const rightScaleFactor = $derived(config.right.scaleFactor)
	const isRightRotationEnabled = $derived(config.right.rotationEnabled)
</script>

<Controller left />
<Controller right />

{#if leftArmName}
	{#key `${leftArmName}-${leftGripperName}-${leftScaleFactor}-${isLeftRotationEnabled}`}
		<ArmTeleop
			armName={leftArmName}
			gripperName={leftGripperName}
			scaleFactor={leftScaleFactor}
			rotationEnabled={isLeftRotationEnabled}
			hand="left"
		/>
	{/key}
{/if}

{#if rightArmName}
	{#key `${rightArmName}-${rightGripperName}-${rightScaleFactor}-${isRightRotationEnabled}`}
		<ArmTeleop
			armName={rightArmName}
			gripperName={rightGripperName}
			scaleFactor={rightScaleFactor}
			rotationEnabled={isRightRotationEnabled}
			hand="right"
		/>
	{/key}
{/if}
