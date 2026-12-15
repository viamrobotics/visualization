import { packFloats, toDrawing, toTransform } from '../src/lib/__tests__/__fixtures__/entityDrafts'
import { Points } from '../src/lib/buf/draw/v1/drawing_pb'
import { type DrawScene, expect, type Page, test } from './fixtures/drawing'
import { readCameraPose } from './helpers/cameraPose'
import {
	type ExpectedEntityState,
	readDistinctPointColors,
	readEntityState,
	readPointColorsAt,
	readSceneNames,
} from './matrix/entityState'

// The draw server outlives each page and replays every entity to a reconnecting
// client. A test that dies before its reset would otherwise strand entities into
// the snapshots of later tests sharing this worker's server.
test.beforeEach(async ({ drawClient }) => {
	await drawClient.removeAll({})
})

test('draw service events lifecycle', async ({ page, drawScene, resetScene }) => {
	drawScene('lifecycle/add')

	await expect(page.getByText('lifecycle-box')).toBeVisible({ timeout: 10000 })
	await expect(page.getByText('lifecycle-line')).toBeVisible({ timeout: 10000 })
	await expect
		.poll(() => readEntityState(page, 'lifecycle-box'))
		.toMatchObject({ center: { x: 0, y: 0, z: 300 }, color: { r: 1, g: 0, b: 0 } })
	await expect
		.poll(() => readEntityState(page, 'lifecycle-line'))
		.toMatchObject({ color: { r: 1, g: 1, b: 0 } })

	// The same IDs again at a new height and color, so both entities update in place.
	drawScene('lifecycle/update')

	await expect
		.poll(() => readEntityState(page, 'lifecycle-box'))
		.toMatchObject({ center: { x: 0, y: 0, z: 600 }, color: { r: 0, g: 0.501961, b: 0 } })
	await expect
		.poll(() => readEntityState(page, 'lifecycle-line'))
		.toMatchObject({ color: { r: 0, g: 1, b: 1 } })
	expect(await readSceneNames(page)).toEqual(['lifecycle-box', 'lifecycle-line'])

	drawScene('lifecycle/remove-all')

	await expect(page.getByText('Nothing in the scene yet', { exact: true })).toBeVisible({
		timeout: 15000,
	})

	await resetScene()
})

type ExpectedScene = Record<string, ExpectedEntityState>

const SCENE_TIMEOUT_MS = 15_000
const CHUNKED_POINTS = 2_500_000
const SMALL_CHUNKED_POINTS = 50_000

/** `frame-system/draw` articulates the UR5e to 1 rad per joint. Centers in mm, from rdk's `FrameSystemGeometries`. */
const FRAME_SYSTEM: ExpectedScene = {
	'arm1:arm1:base_link': { center: { x: 0, y: 0, z: 120 } },
	'arm1:arm1:upper_arm_link': { center: { x: 47.356829, y: -166.852151, z: -16.312584 } },
	'arm1:arm1:forearm_link': { center: { x: -79.976674, y: -124.55629, z: -373.438394 } },
	'arm1:arm1:wrist_1_link': { center: { x: 20.19949, y: -91.898025, z: -551.751619 } },
	'arm1:arm1:wrist_2_link': { center: { x: 80.084468, y: -121.989567, z: -502.400493 } },
	'arm1:arm1:ee_link': { center: { x: 128.987068, y: -95.678279, z: -458.968975 } },
	frame0: { center: { x: 0, y: 0, z: 0 } },
	frame1: { center: { x: 173.998258, y: -75.327505, z: -464.876707 } },
}

const RED = { r: 1, g: 0, b: 0 }
const BLACK = { r: 0, g: 0, b: 0 }
/** `readEntityState` rounds to 1e-6. */
const READ_PRECISION = 1e6
const COS_45 = Math.round(Math.SQRT1_2 * READ_PRECISION) / READ_PRECISION

const FRAMES: ExpectedScene = {
	'DrawFrames Axes': {
		color: BLACK,
		localMatrix: [COS_45, COS_45, 0, 0, -COS_45, COS_45, 0, 0, 0, 0, 1, 0, 1.001, 0.001, 0.001, 1],
	},
	'DrawFrames Sphere': { worldPosition: [1.501, 0, 0], color: RED },
	'DrawFrames Capsule:Capsule': { worldPosition: [2.002, 0.003, 0.2], color: RED },
	'DrawFrames Red:Box': { worldPosition: [0.5, 0, 0], color: RED },
	'DrawFrames Blue:Sphere': { worldPosition: [-0.5, 0, 0], color: { r: 0, g: 0, b: 1 } },
	'DrawFrames Default': { worldPosition: [0, 0.5, 0], color: BLACK },
}

const GEOMETRIES: ExpectedScene = {
	'DrawGeometries Box': {
		center: { x: 1001, y: 1, z: 1 },
		color: { r: 0.937255, g: 0.603922, b: 0.603922 },
	},
	'DrawGeometries Sphere': {
		center: { x: 1501, y: 0, z: 0 },
		color: { r: 0.937255, g: 0.32549, b: 0.313725 },
	},
	'DrawGeometries Capsule': {
		center: { x: 2002, y: 3, z: 200 },
		color: { r: 0.956863, g: 0.262745, b: 0.211765 },
	},
	'DrawGeometries Mesh': {
		center: { x: 2800, y: 10, z: -200 },
		color: { r: 0, g: 1, b: 0 },
		pointCount: 384,
	},
	// Zaghetto's 59,685 points as an octree thinned to 25 mm, characterized from the draw server.
	'DrawGeometries PointCloud': { color: RED, pointCount: 258 },
}

/**
 * Centers as RDK's motion planner sees them: frame0's obstacles move by its parent base's 1000 mm
 * along x but not by frame0's own 300 mm up. Colors are `ChromaticColorChooser`'s first three.
 */
const WORLD_STATE: ExpectedScene = {
	box0: { center: { x: 1000, y: 0, z: 0 }, color: { r: 0, g: 1, b: 1 } },
	box1: { center: { x: 1300, y: 0, z: 0 }, color: { r: 0.498039, g: 1, b: 0.831373 } },
	box2: { center: { x: 0, y: 0, z: 300 }, color: { r: 1, g: 0.894118, b: 0.768627 } },
}

const POINT_CLOUD_FILES: ExpectedScene = {
	octagon: { pointCount: 628 },
	Zaghetto: { pointCount: 59_685 },
	simple: { pointCount: 213 },
	boat: { pointCount: 661_698 },
}

/** CSS keyword colors, in the order `point-cloud/palette` names them, sorted as strings. */
const PALETTE_COLORS = [
	'0,0,255',
	'0,128,0',
	'0,255,0',
	'0,255,255',
	'128,0,128',
	'255,0,0',
	'255,165,0',
	'255,215,0',
	'255,255,0',
	'255,69,0',
]
/** Collects past the 10 palette colors, so an 11th would show up in the result. */
const PALETTE_SCAN_LIMIT = 20

async function readSceneStates(page: Page, names: string[]) {
	const states = await Promise.all(names.map((name) => readEntityState(page, name)))
	return Object.fromEntries(names.map((name, index) => [name, states[index]]))
}

/** Waits until the scene holds exactly the expected entities, each matching its expected state. */
async function expectScene(page: Page, expected: ExpectedScene) {
	const names = Object.keys(expected).toSorted()
	await expect.poll(() => readSceneNames(page), { timeout: SCENE_TIMEOUT_MS }).toEqual(names)
	await expect
		.poll(() => readSceneStates(page, names), { timeout: SCENE_TIMEOUT_MS })
		.toMatchObject(expected)
}

test('draw frame system', async ({ page, drawScene, resetScene }) => {
	drawScene('frame-system/draw')

	await expectScene(page, FRAME_SYSTEM)

	await resetScene()
})

test('draw frames', async ({ page, drawScene, resetScene }) => {
	drawScene('frames/draw')

	await expectScene(page, FRAMES)

	await resetScene()
})

test('draw geometries', async ({ page, drawScene, snapshotAndReset }) => {
	drawScene('geometries/draw')

	await expectScene(page, GEOMETRIES)

	await snapshotAndReset('DRAW_GEOMETRIES')
})

test('draw geometries in toon shading', async ({ page, drawScene, snapshotAndReset }) => {
	drawScene('geometries/draw')
	await expectScene(page, GEOMETRIES)

	await page.getByRole('button', { name: 'Settings', exact: true }).click()
	await page
		.getByRole('radiogroup', { name: 'Shading' })
		.getByRole('radio', { name: 'toon' })
		.click()
	await page.keyboard.press('Escape')

	await snapshotAndReset('DRAW_GEOMETRIES_TOON')
})

test('draw world state', async ({ page, drawScene, resetScene }) => {
	drawScene('world-state/draw')

	await expectScene(page, WORLD_STATE)

	await resetScene()
})

test('draw point cloud', async ({ page, drawScene, snapshotAndReset }) => {
	drawScene('point-cloud/files')

	await expectScene(page, POINT_CLOUD_FILES)

	await snapshotAndReset('DRAW_POINT_CLOUD')
})

test('draw point cloud updating', async ({ page, drawScene, resetScene }) => {
	const name = 'DrawPointCloud updating'

	drawScene('point-cloud/updating')

	await expectScene(page, { [name]: { color: { r: 0, g: 1, b: 1 }, pointCount: 628 } })
	expect(
		await readDistinctPointColors(page, name, 1),
		'the last of 100 redraws, palette[99 % 7], is cyan'
	).toEqual(['0,255,255'])

	await resetScene()
})

test('draw point cloud in chunks', async ({ page, drawSceneAsync, resetScene }) => {
	// 2.5M points pulled a chunk at a time, with the progress bar asserted mid-flight.
	test.slow()
	const name = 'chunked_point_cloud'

	const pull = drawSceneAsync('point-cloud/chunked')
	await expect(page.getByRole('progressbar', { name: /Loading/ })).toBeVisible({ timeout: 120_000 })
	const midFlight = await readEntityState(page, name)
	await pull
	await expect(page.getByRole('progressbar')).toHaveCount(0, { timeout: 120_000 })

	expect(midFlight.drawnPointCount, 'drawn while chunks are still arriving').toBeLessThan(
		CHUNKED_POINTS
	)
	await expect
		.poll(() => readEntityState(page, name), { timeout: 30_000 })
		.toMatchObject({ pointCount: CHUNKED_POINTS, drawnPointCount: CHUNKED_POINTS })
	expect(await readDistinctPointColors(page, name, 1)).toEqual(['0,255,255'])

	await resetScene()
})

test('chunked point cloud survives a reconnect', async ({ page, drawScene, resetScene }) => {
	const name = 'chunked_point_cloud_small'

	// The small chunked cloud on purpose: this test loads one twice, and the
	// multi-million point fixtures are too slow to do that inside the timeout.
	drawScene('point-cloud/chunked-small')

	await expect(page.getByText(name)).toBeVisible({ timeout: 30_000 })
	await expect(page.getByRole('progressbar')).toHaveCount(0, { timeout: 60_000 })

	// Reload rather than reconnect the socket: either way the client resubscribes and the service
	// replays the scene, and a reload is the one a user actually performs.
	await page.reload()
	await expect(page.getByText('World', { exact: true })).toBeVisible({ timeout: 30_000 })
	await expect(page.getByText(name)).toBeVisible({ timeout: 30_000 })

	// A replayed chunked entity has to finish pulling. A missing chunks descriptor
	// means the client never starts, and a stalled pull means it never ends. Either
	// way the scene holds only the first chunk.
	const progress = page.getByRole('progressbar', { name: /Loading/ })
	const stalledAt = async () =>
		`pull did not finish, last progress: ${await progress.getAttribute('aria-label')}`
	await expect(progress)
		.toHaveCount(0, { timeout: 60_000 })
		.catch(async (error: unknown) => {
			throw new Error(await stalledAt(), { cause: error })
		})

	await expect
		.poll(() => readEntityState(page, name), { timeout: 30_000 })
		.toMatchObject({ pointCount: SMALL_CHUNKED_POINTS, drawnPointCount: SMALL_CHUNKED_POINTS })
	expect(
		await readPointColorsAt(page, name, [0, 10_000, 25_000, 49_999]),
		"the hue ramp at hue 0, at the second chunk, at hue 0.5, and at the last point, per Go's ColorFromHSV"
	).toEqual([
		[255, 0, 0],
		[203, 255, 0],
		[0, 255, 255],
		[255, 0, 0],
	])

	await resetScene()
})

test('draw point cloud with a single color', async ({ page, drawScene, resetScene }) => {
	const name = 'octagon_single_color'

	drawScene('point-cloud/single-color')

	await expectScene(page, { [name]: { color: RED, pointCount: 628 } })
	expect(await readDistinctPointColors(page, name, 1)).toEqual(['255,0,0'])

	await resetScene()
})

test('draw point cloud with opacity', async ({ page, drawScene, resetScene }) => {
	const name = 'octagon_with_opacity'

	drawScene('point-cloud/opacity')

	await expectScene(page, { [name]: { opacity: 0.25098, pointCount: 628 } })
	expect(await readDistinctPointColors(page, name, 1), 'RGBA (0, 0, 0, 64)').toEqual(['0,0,0'])

	await resetScene()
})

test('draw point cloud with a color palette', async ({ page, drawScene, resetScene }) => {
	const name = 'Zaghetto_palette'

	drawScene('point-cloud/palette')

	await expectScene(page, { [name]: { pointCount: 59_685 } })
	expect(await readDistinctPointColors(page, name, PALETTE_SCAN_LIMIT)).toEqual(PALETTE_COLORS)

	await resetScene()
})

test('draw point cloud with fewer per-point colors than points', async ({
	page,
	drawScene,
	resetScene,
}) => {
	const name = 'simple_per_point'

	drawScene('point-cloud/per-point-colors')

	await expectScene(page, { [name]: { pointCount: 59_685 } })
	expect(
		await readPointColorsAt(page, name, [0]),
		'the first of 213 colors, HSV (0, 0.5, 1), on a 59,685 point cloud'
	).toEqual([[255, 127, 127]])

	await resetScene()
})

test('draw point clouds with downscaling', async ({ page, drawScene, resetScene }) => {
	drawScene('point-cloud/downscaled')

	await expectScene(page, { boat_downscaled: {} })
	const { pointCount } = await readEntityState(page, 'boat_downscaled')
	expect(
		pointCount,
		"Zaghetto's 59,685 points thinned to 25 mm, characterized from the draw server"
	).toBe(213)

	await resetScene()
})

/**
 * The only test that drives `SetScene` and its `StreamSceneChanges` broadcast.
 * Asserted numerically rather than as a canvas baseline: a camera that lands a
 * few degrees off still produces a plausible-looking image.
 */
test('set camera pose', async ({ page, drawScene, resetScene }) => {
	drawScene('camera/top-down')

	await expect(page.getByText('reference_box')).toBeVisible()

	// The service sends millimetres, the client renders metres.
	await expect
		.poll(() => readCameraPose(page), { timeout: 15_000 })
		.toEqual({ position: [0, 0, 5], target: [0, 0, 0] })

	drawScene('camera/reset')

	await expect
		.poll(() => readCameraPose(page), { timeout: 15_000 })
		.toEqual({ position: [3, 3, 3], target: [0, 0, 0] })

	await resetScene()
})

const CLEAR_BOX = 'clear-box'
const CLEAR_POINTS = 'clear-points'

const clearBox = () =>
	toTransform({
		name: CLEAR_BOX,
		kind: 'transform',
		uuid: 1,
		pose: { x: 0, y: 0, z: 0 },
		geometry: { case: 'box', value: { dimsMm: { x: 100, y: 100, z: 100 } } },
		metadata: {},
	})

const clearPoints = () =>
	toDrawing({
		name: CLEAR_POINTS,
		kind: 'drawing',
		uuid: 2,
		pose: { x: 0, y: 0, z: 0 },
		shape: {
			case: 'points',
			value: new Points({ positions: packFloats(0, 0, 0, 100, 0, 0, 100, 100, 0) }),
		},
		metadata: {},
	})

/**
 * The three scoped clears in one scene, because what distinguishes them is
 * which half of a mixed scene survives. Each is checked by what is left in the
 * tree and by the count the RPC reports.
 */
test('scoped clears', async ({ page, drawClient, resetScene }) => {
	const box = page.getByText(CLEAR_BOX, { exact: true })
	const points = page.getByText(CLEAR_POINTS, { exact: true })

	const seed = async () => {
		await drawClient.addEntities({
			entities: [
				{ entity: { case: 'transform', value: clearBox() } },
				{ entity: { case: 'drawing', value: clearPoints() } },
			],
		})
		await expect(box).toBeVisible()
		await expect(points).toBeVisible()
	}

	await seed()
	expect(await drawClient.removeAllDrawings({})).toMatchObject({ count: 1 })
	await expect(points).toBeHidden()
	await expect(box).toBeVisible()

	await seed()
	expect(await drawClient.removeAllTransforms({})).toMatchObject({ count: 1 })
	await expect(box).toBeHidden()
	await expect(points).toBeVisible()

	await seed()
	expect(await drawClient.removeAll({})).toMatchObject({ transformCount: 1, drawingCount: 1 })
	await expect(page.getByText('Nothing in the scene yet', { exact: true })).toBeVisible()

	await resetScene()
})

test('replay', async ({ page, drawScene, resetScene }) => {
	const ball = 'bouncing_ball'

	drawScene('replay/record')
	await expectScene(page, {
		[ball]: { center: { x: 0, y: 0, z: 1450 }, color: { r: 1, g: 0.647059, b: 0 } },
	})
	const recorded = await readSceneStates(page, [ball])
	await resetScene()

	drawScene('replay/playback')

	await expect.poll(() => readSceneNames(page), { timeout: SCENE_TIMEOUT_MS }).toEqual([ball])
	await expect
		.poll(() => readSceneStates(page, [ball]), {
			timeout: SCENE_TIMEOUT_MS,
			message: 'playback ends on the last recorded frame, 29 rises of 50 mm',
		})
		.toEqual(recorded)

	await resetScene()
})

interface RedrawRun {
	page: Page
	drawScene: DrawScene
	resetScene: () => Promise<void>
}

const REDRAW_GRID_COLUMNS = 6
const REDRAW_GRID_SPACING_MM = 150

// red, orange, yellow, green, blue, magenta as SVG keywords, over 255.
const REDRAW_PALETTE = [
	{ r: 1, g: 0, b: 0 },
	{ r: 1, g: 0.647059, b: 0 },
	{ r: 1, g: 1, b: 0 },
	{ r: 0, g: 0.501961, b: 0 },
	{ r: 0, g: 0, b: 1 },
	{ r: 1, g: 0, b: 1 },
]

const REDRAW_GRID = Array.from({ length: 24 }, (_, index) => ({
	name: `redraw-box-${String(index).padStart(2, '0')}`,
	color: REDRAW_PALETTE[index % REDRAW_GRID_COLUMNS],
	center: {
		x: (index % REDRAW_GRID_COLUMNS) * REDRAW_GRID_SPACING_MM,
		y: Math.floor(index / REDRAW_GRID_COLUMNS) * REDRAW_GRID_SPACING_MM,
		z: 0,
	},
}))

const readRedrawGrid = (page: Page) =>
	Promise.all(
		REDRAW_GRID.map(async ({ name }) => {
			const { color, center } = await readEntityState(page, name)
			return { name, color, center }
		})
	)

const runRedrawLoop = async ({ page, drawScene, resetScene }: RedrawRun, sceneName: string) => {
	drawScene(sceneName)

	await expect(page.getByText('redraw-box-00', { exact: true })).toBeVisible({ timeout: 10000 })

	// The tree is virtualized, so its rows prove nothing. A lost change leaves a name missing from
	// the scene, a doubled one repeats it, and a misapplied one puts the wrong color in a cell.
	await expect.poll(() => readSceneNames(page)).toEqual(REDRAW_GRID.map(({ name }) => name))
	await expect.poll(() => readRedrawGrid(page)).toEqual(REDRAW_GRID)

	await resetScene()
}

/**
 * The reported failure: a producer clearing the scene and redrawing it every tick.
 *
 * Both tests below draw the identical grid and must produce the identical scene. The first clears
 * before each redraw, the second does not, and the point is that the visualizer converges to the
 * same scene either way. Before this fix the clearing variant lost entities: a removal and the
 * re-add that followed it could land in the same animation frame, where the re-add was discarded.
 */
test('redraw loop clearing and redrawing', async ({ page, drawScene, resetScene }) => {
	await runRedrawLoop({ page, drawScene, resetScene }, 'redraw-loop/with-clear')
})

// The pattern we recommend instead: identities are deterministic, so redrawing upserts in place
// and the service never publishes a removal at all.
test('redraw loop without clearing', async ({ page, drawScene, resetScene }) => {
	await runRedrawLoop({ page, drawScene, resetScene }, 'redraw-loop/without-clear')
})

/**
 * A known service gap, not a flake: StreamEntityChanges replays entities to a reconnecting
 * client but not relationships, so a HoverLink is lost on reload. Written out as a fixme so
 * the gap is visible in the report and turns green on its own once the service replays them.
 */
test.fixme('relationships survive a reload', async ({ page, drawScene, resetScene }) => {
	drawScene('relationships/setup')
	await expect(page.getByText('rel-source', { exact: true })).toBeVisible({ timeout: 10000 })

	drawScene('relationships/create')
	await page.getByText('rel-source', { exact: true }).click()
	await expect(page.getByText('rel-target (HoverLink)')).toBeVisible({ timeout: 10000 })

	await page.reload()
	await expect(page.getByText('World', { exact: true })).toBeVisible({ timeout: 30_000 })

	await page.getByText('rel-source', { exact: true }).click()
	await expect(page.getByText('rel-target (HoverLink)')).toBeVisible({ timeout: 10000 })

	await resetScene()
})
