<script
	module
	lang="ts"
>
	const MAX_ENVIRONMENT_INTENSITY = 3
	const ENVIRONMENT_INTENSITY_STEP = 0.05
	const FULL_TURN_DEGREES = 360
	const ENVIRONMENT_ROTATION_STEP = 1
</script>

<script lang="ts">
	import { NumberField, Slider, ToggleButtons } from '@viamrobotics/prime-controls'
	import { Switch } from '@viamrobotics/prime-ui'

	import { useEnvironmentMap } from '#lib/hooks/useEnvironmentMap.svelte.js'
	import { useSettings } from '#lib/hooks/useSettings.svelte.js'
	import { RENDER_MODES, type RenderMode } from '#lib/three/surfaceShading.js'

	const settings = useSettings()
	const environmentMap = useEnvironmentMap('<SceneSettings>')
	const uid = $props.id()

	const SIZE_STEP = 0.1

	type SizeKey =
		| 'gridCellSize'
		| 'gridSectionSize'
		| 'gridFadeDistance'
		| 'environmentGroundHeight'
		| 'environmentGroundRadius'

	// A size of 0 collapses the grid or the projected ground, so only a positive size is written.
	const setSize = (key: SizeKey, value: number | undefined): void => {
		if (value !== undefined && value > 0) settings.current[key] = value
	}

	const gridSizeFields: { key: SizeKey; label: string }[] = [
		{ key: 'gridCellSize', label: 'Cell size (m)' },
		{ key: 'gridSectionSize', label: 'Section size (m)' },
		{ key: 'gridFadeDistance', label: 'Fade distance (m)' },
	]

	const groundSizeFields: { key: SizeKey; label: string }[] = [
		{ key: 'environmentGroundHeight', label: 'Capture height (m)' },
		{ key: 'environmentGroundRadius', label: 'Ground radius (m)' },
	]

	const setEnvironmentIntensity = (value: number): void => {
		if (Number.isNaN(value)) return
		settings.current.environmentIntensity = Math.min(MAX_ENVIRONMENT_INTENSITY, Math.max(0, value))
	}

	const setEnvironmentRotation = (value: number): void => {
		if (Number.isNaN(value)) return
		settings.current.environmentRotation = Math.min(FULL_TURN_DEGREES, Math.max(0, value))
	}

	const GEOMETRY_OPACITY_STEP = 0.01

	const MAX_OCCLUSION_INTENSITY = 6
	const OCCLUSION_INTENSITY_STEP = 0.1

	const setOcclusionIntensity = (value: number): void => {
		if (Number.isNaN(value)) return
		settings.current.ambientOcclusionIntensity = Math.min(
			MAX_OCCLUSION_INTENSITY,
			Math.max(0, value)
		)
	}

	// The slider's readout accepts typed values, which are neither clamped nor guaranteed to be numbers.
	const setGeometryOpacity = (value: number): void => {
		if (Number.isNaN(value)) return
		settings.current.geometryOpacity = Math.min(1, Math.max(0, value))
	}

	const renderModeItems = RENDER_MODES.map((mode) => ({ label: mode, value: mode }))

	type ArmModel = 'colliders' | 'model'

	const armModelItems: { label: string; value: ArmModel }[] = [
		{ label: 'Colliders', value: 'colliders' },
		{ label: 'Model', value: 'model' },
	]

	// The setting is a `+`-joined set, and at least colliders always draws, so turning everything off keeps them.
	const toggleArmModel = (model: ArmModel) => {
		const shown = new Set(settings.current.renderArmModels.split('+'))
		if (shown.has(model)) shown.delete(model)
		else shown.add(model)

		settings.current.renderArmModels = (armModelItems
			.filter((item) => shown.has(item.value))
			.map((item) => item.value)
			.join('+') || 'colliders') as 'colliders' | 'model' | 'colliders+model'
	}
</script>

<div class="text-gray-9 flex flex-col gap-1 text-xs">
	<div class="flex items-center justify-between gap-2 py-1">
		<span id="{uid}-shading">Shading</span>

		<ToggleButtons
			aria-labelledby="{uid}-shading"
			items={renderModeItems}
			bind:value={
				() => settings.current.renderMode,
				(mode) => {
					// Pressing the active button clears the group's value. A scene always has
					// a shading mode, so an empty selection keeps the current one.
					if (mode) settings.current.renderMode = mode as RenderMode
				}
			}
		/>
	</div>

	{#if settings.current.renderMode === 'realistic'}
		<label class="flex items-center justify-between gap-2">
			Ambient occlusion <Switch bind:checked={settings.current.ambientOcclusion} />
		</label>

		{#if settings.current.ambientOcclusion}
			<Slider
				label="Occlusion strength"
				min={0}
				max={MAX_OCCLUSION_INTENSITY}
				step={OCCLUSION_INTENSITY_STEP}
				bind:value={() => settings.current.ambientOcclusionIntensity, setOcclusionIntensity}
			/>
		{/if}
	{/if}

	<div class="flex items-center justify-between gap-2 py-1">
		<span id="{uid}-arm-models">Arm Models</span>

		<div
			class="button-group"
			role="group"
			aria-labelledby="{uid}-arm-models"
		>
			{#each armModelItems as item (item.value)}
				{@const isShown = settings.current.renderArmModels.includes(item.value)}
				<button
					type="button"
					class={['button button-compact', isShown && 'button-dark']}
					aria-pressed={isShown}
					onclick={() => toggleArmModel(item.value)}
				>
					{item.label}
				</button>
			{/each}
		</div>
	</div>

	<Slider
		label="Geometry opacity"
		min={0}
		max={1}
		step={GEOMETRY_OPACITY_STEP}
		bind:value={() => settings.current.geometryOpacity, setGeometryOpacity}
	/>

	<label class="flex items-center justify-between gap-2">
		Object labels <Switch bind:checked={settings.current.enableLabels} />
	</label>

	<h3 class="border-gray-3 border-b py-1 text-sm"><strong>Grid</strong></h3>

	<label class="flex items-center justify-between gap-2 py-1">
		Visible <Switch bind:checked={settings.current.grid} />
	</label>

	{#each gridSizeFields as { key, label } (key)}
		{@render sizeField(key, label)}
	{/each}

	<h3 class="border-gray-3 border-b py-1 text-sm"><strong>Environment</strong></h3>

	<div class="flex items-center justify-between gap-2 py-1">
		<span class="flex min-w-0 gap-1">
			Map
			<span
				class="text-subtle-1 font-roboto-mono truncate"
				title={environmentMap.current?.name}
			>
				{environmentMap.current?.name ?? 'Studio (default)'}
			</span>
		</span>

		{#if environmentMap.current}
			<button
				type="button"
				class="button button-compact button-outline shrink-0"
				onclick={environmentMap.reset}
			>
				Reset
			</button>
		{/if}
	</div>

	<label class="flex items-center justify-between gap-2 py-1">
		Lighting <Switch bind:checked={settings.current.environmentLighting} />
	</label>

	<label class="flex items-center justify-between gap-2 py-1">
		Background <Switch bind:checked={settings.current.environmentBackground} />
	</label>

	{#if settings.current.environmentBackground}
		<label class="flex items-center justify-between gap-2 py-1">
			Ground projection <Switch bind:checked={settings.current.environmentGround} />
		</label>

		{#if settings.current.environmentGround}
			{#each groundSizeFields as { key, label } (key)}
				{@render sizeField(key, label)}
			{/each}
		{/if}
	{/if}

	<Slider
		label="Intensity"
		min={0}
		max={MAX_ENVIRONMENT_INTENSITY}
		step={ENVIRONMENT_INTENSITY_STEP}
		bind:value={() => settings.current.environmentIntensity, setEnvironmentIntensity}
	/>

	<Slider
		label="Rotation (°)"
		min={0}
		max={FULL_TURN_DEGREES}
		step={ENVIRONMENT_ROTATION_STEP}
		bind:value={() => settings.current.environmentRotation, setEnvironmentRotation}
	/>
</div>

{#snippet sizeField(key: SizeKey, label: string)}
	<div class="flex items-center justify-between gap-2">
		<label
			id="{uid}-{key}-label"
			for="{uid}-{key}"
		>
			{label}
		</label>

		<div class="w-20">
			<NumberField
				id="{uid}-{key}"
				aria-labelledby="{uid}-{key}-label"
				min={SIZE_STEP}
				step={SIZE_STEP}
				bind:value={() => settings.current[key], (value) => setSize(key, value)}
				onkeydown={(event) => event.stopImmediatePropagation()}
			/>
		</div>
	</div>
{/snippet}
