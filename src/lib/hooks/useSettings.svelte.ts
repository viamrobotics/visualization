import type { ColorRepresentation } from 'three'

import { get, set } from 'idb-keyval'
import { getContext, setContext } from 'svelte'

import type { RenderMode } from '#lib/three/surfaceShading.js'

import { withDeprecatedSettings } from './deprecatedSettings'
import {
	migrateStoredSettings,
	SETTINGS_MIGRATION_COUNT,
	type StoredSettings,
} from './settingsMigrations'

const key = Symbol('dashboard-context')

export interface Settings {
	anthropicKey: string
	cameraMode: 'orthographic' | 'perspective'
	cameraSmoothTime: number
	cameraDraggingSmoothTime: number
	enableDollyToCursor: boolean
	interactionMode: 'navigate' | 'measure' | 'select' | 'gizmo' | 'move'
	refreshRates: {
		poses: number
		pointclouds: number
		vision: number
	}

	disabledCameras: Record<string, boolean>
	disabledVisionServices: Record<string, boolean>

	/** The master switch. The four flags below choose what snaps while it is on. */
	snapping: boolean
	/** Step moves, turns, and resizes by `snapTranslate`, `snapRotate`, and `snapScale`. */
	snapIncrement: boolean
	/** Snap moves to the key points and surfaces of other geometries. */
	snapObjects: boolean
	/** Treat the ground, z = 0, as a surface to snap to. Applies with `snapObjects`. */
	snapGroundPlane: boolean
	/** Tilt a surface-snapped object so its +Z follows the surface. Applies with `snapObjects`. */
	snapAlignRotation: boolean
	/** Move snap step, in metres. Unlike pose fields, it never reaches a Viam API, so it skips mm. */
	snapTranslate: number
	snapRotate: number
	snapScale: number
	transformMode: 'none' | 'translate' | 'rotate' | 'scale'
	transformSpace: 'local' | 'world'

	grid: boolean
	gridCellSize: number
	gridSectionSize: number
	gridFadeDistance: number

	pointSize: number
	pointColor: ColorRepresentation
	/** Max points drawn across all clouds while the camera moves. 0 draws every point. */
	pointBudget: number
	/** Ceiling on a point's on-screen diameter, in CSS pixels. */
	maxPointSize: number

	lineWidth: number
	lineDotSize: number

	enableMeasureAxisX: boolean
	enableMeasureAxisY: boolean
	enableMeasureAxisZ: boolean

	enableLabels: boolean

	/** Whether the sensor-coverage plugin draws camera view frusta into the scene. */
	enableSensorCoverage: boolean
	/** Far-plane depth of a coverage frustum, in metres. */
	sensorCoverageRange: number
	/** Cameras switched out of the coverage drawing, by resource name. */
	disabledCoverageCameras: Record<string, boolean>

	renderStats: boolean
	/** What each kinematic link of an arm, gripper or generic component draws. */
	renderComponentModels: 'colliders' | 'colliders+model' | 'model'
	/** @deprecated Use `renderComponentModels`, which this reads and writes. */
	renderArmModels?: Settings['renderComponentModels']
	/** How entity surfaces are shaded. `realistic` is the only mode that casts shadows. */
	renderMode: RenderMode
	/** Darkens creases and contacts between surfaces. Applies in `realistic` mode only. */
	ambientOcclusion: boolean
	/** How strongly ambient occlusion darkens. 0 darkens nothing, and 1 is SSAO's own default. */
	ambientOcclusionIntensity: number
	/**
	 * Opacity of geometry drawn see-through around what it wraps, such as colliders. A
	 * per-object opacity edit in the details panel outranks it.
	 */
	geometryOpacity: number

	/** Lights physically based materials with the environment map. */
	environmentLighting: boolean
	/** Shows the environment map behind the scene. */
	environmentBackground: boolean
	/** Projects the background onto a ground plane, so objects stand on it. Applies with `environmentBackground`. */
	environmentGround: boolean
	/** Height the environment map was captured from, in metres. */
	environmentGroundHeight: number
	/** Radius of the projected ground, in metres. It must exceed the camera's reach. */
	environmentGroundRadius: number
	/** Scales the brightness of the environment's lighting and background. 1 leaves it as captured. */
	environmentIntensity: number
	/** Turn of the environment map about the world Z axis, in degrees. */
	environmentRotation: number

	enableXR: boolean
	xrMode: 'frame-configure' | 'arm-teleop'
	xrCameras: string[]
	xrController: {
		left: {
			armName?: string
			gripperName?: string
			scaleFactor: number
			rotationEnabled: boolean
		}
		right: {
			armName?: string
			gripperName?: string
			scaleFactor: number
			rotationEnabled: boolean
		}
	}
}

interface Context {
	current: Settings
	isLoaded: boolean
	merge(value: Settings): void
}

export const RefreshRates = {
	poses: 'poses',
	pointclouds: 'pointclouds',
	vision: 'vision',
} as const

export type RefreshRateId = keyof Settings['refreshRates']

const DEFAULT_REFRESH_RATES: Settings['refreshRates'] = {
	poses: 1000,
	pointclouds: 5000,
	vision: 1000,
}

const defaults = (): Settings => ({
	anthropicKey: '',
	cameraMode: 'perspective',
	cameraSmoothTime: 0.05,
	cameraDraggingSmoothTime: 0.05,
	enableDollyToCursor: false,

	refreshRates: { ...DEFAULT_REFRESH_RATES },

	disabledCameras: {},
	disabledVisionServices: {},

	snapping: false,
	snapIncrement: true,
	snapObjects: false,
	snapGroundPlane: false,
	snapAlignRotation: false,
	snapTranslate: 0.1,
	snapRotate: 7.5,
	snapScale: 0.1,
	transformMode: 'none',
	transformSpace: 'world',

	grid: true,
	gridCellSize: 0.5,
	gridSectionSize: 10,
	gridFadeDistance: 25,

	pointSize: 0.01,
	pointColor: '#333333',
	pointBudget: 800_000,
	maxPointSize: 32,

	lineWidth: 0.005,
	lineDotSize: 0.005,

	interactionMode: 'navigate',

	enableMeasureAxisX: true,
	enableMeasureAxisY: true,
	enableMeasureAxisZ: true,

	enableLabels: false,

	enableSensorCoverage: true,
	sensorCoverageRange: 2,
	disabledCoverageCameras: {},

	renderStats: false,
	renderComponentModels: 'colliders+model',
	renderMode: 'realistic',
	ambientOcclusion: true,
	ambientOcclusionIntensity: 4,
	geometryOpacity: 0.5,

	environmentLighting: true,
	environmentBackground: false,
	environmentGround: false,
	environmentGroundHeight: 15,
	environmentGroundRadius: 100,
	environmentIntensity: 1,
	environmentRotation: 0,

	enableXR: false,
	xrMode: 'frame-configure',
	xrCameras: [],
	xrController: {
		left: {
			scaleFactor: 1,
			rotationEnabled: true,
		},
		right: {
			scaleFactor: 1,
			rotationEnabled: true,
		},
	},
})

/** The IndexedDB key the settings are saved under, after the visualizer's `storageKey` prefix. */
export const SETTINGS_STORAGE_KEY = 'settings'

/**
 * Loads and saves the settings in IndexedDB, in the host's origin, under `<storageKey>:settings`.
 * Without a `storageKey` the settings start from the defaults and IndexedDB is never read or
 * written.
 */
export const provideSettings = (storageKey: string | undefined) => {
	const databaseKey = storageKey === undefined ? undefined : `${storageKey}:${SETTINGS_STORAGE_KEY}`
	let isLoaded = $state(databaseKey === undefined)
	let settings = $state<Settings>(withDeprecatedSettings(defaults()))

	if (databaseKey !== undefined) {
		get<StoredSettings>(databaseKey)
			.then((response) => {
				if (response) {
					settings = withDeprecatedSettings({
						...settings,
						...migrateStoredSettings(response),
					})
				}
			})
			.finally(() => {
				isLoaded = true
			})
	}

	// A record is stamped with the migration count on the way out, so the next load
	// runs only what it has not seen. A user with no stored record never runs one,
	// because `defaults()` is already current.
	$effect(() => {
		if (databaseKey !== undefined && isLoaded) {
			set(
				databaseKey,
				$state.snapshot({
					...settings,
					interactionMode: 'navigate',
					migrationsApplied: SETTINGS_MIGRATION_COUNT,
				})
			)
		}
	})

	const context: Context = {
		get current() {
			return settings
		},
		set current(value: Settings) {
			settings = withDeprecatedSettings(value)
		},
		get isLoaded() {
			return isLoaded
		},
		merge(value: Settings) {
			settings = withDeprecatedSettings({ ...settings, ...value })
		},
	}

	setContext<Context>(key, context)

	return context
}

export const useSettings = () => {
	return getContext<Context>(key)
}
