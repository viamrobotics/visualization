import { expect, type Page } from '@playwright/test'
import { type JsonValue, Struct } from '@viamrobotics/sdk'
import path from 'node:path'
import url from 'node:url'

import { connectViamClient, getE2EConfig, withRobot } from './fixtures/with-robot'

const dirname = path.dirname(url.fileURLToPath(import.meta.url))
const moduleBinPath = path.resolve(dirname, '.bin/obstacle-store')

const SLOTS = 8

/**
 * The sensor's clock starts when viam-server loads the module, before the page
 * connects, so no test knows t and no named slot is guaranteed present. Each slot
 * hides while sin(0.1t + 0.7i) <= -0.3, a 2.53 rad window that holds at most 4 of
 * the 8 phases, so at least 4 slots are visible at any t.
 */
const MIN_VISIBLE = 4

/** The slot indexes with a row in the tree. */
async function readVisibleSlots(page: Page): Promise<Set<number>> {
	const present = new Set<number>()
	for (let i = 0; i < SLOTS; i++) {
		const count = await page.getByText(`obs-${i}`, { exact: true }).count()
		if (count > 0) present.add(i)
	}
	return present
}

/** Waits for the module, sensor, store, and stream to put obstacles in the tree. */
function waitForObstacles(page: Page) {
	return expect
		.poll(() => readVisibleSlots(page).then((present) => present.size), { timeout: 30_000 })
		.toBeGreaterThanOrEqual(MIN_VISIBLE)
}

const getObstacleConfig = () => ({
	modules: [
		{
			type: 'local',
			name: 'e2e-obstacle-store',
			executable_path: moduleBinPath,
		},
	],
	components: [
		{
			name: 'obstacle-sensor',
			api: 'rdk:component:sensor',
			model: 'viam-viz:obstacles:sensor',
			attributes: {},
		},
	],
	services: [
		{
			name: 'world-state-store',
			api: 'rdk:service:world_state_store',
			model: 'viam-viz:obstacles:store',
			attributes: {},
			depends_on: ['obstacle-sensor'],
		},
	],
})

withRobot.beforeAll(async () => {
	const config = getE2EConfig()
	const viamClient = await connectViamClient()
	await viamClient.appClient.updateRobotPart(
		config.partId,
		config.machineName,
		Struct.fromJson(getObstacleConfig() as unknown as JsonValue)
	)

	// Elapsed time, and it is load-bearing. The browser subscribes once on
	// connect, so a service that appears after the page loads never reaches it,
	// and dropping this made the first test in this file fail outright. It cannot
	// become a poll: the machine is only reachable over WebRTC from a browser, and
	// `createRobotClient` hangs when called from the test process.
	// Give viam-server time to load the module and configure both resources.
	await new Promise((resolve) => setTimeout(resolve, 10000))
})

withRobot.afterAll(async () => {
	const config = getE2EConfig()
	const viamClient = await connectViamClient()
	await viamClient.appClient.updateRobotPart(config.partId, config.machineName, Struct.fromJson({}))
})

withRobot('obstacle store: obstacles appear in tree', async ({ robotPage }) => {
	const { page } = robotPage

	await waitForObstacles(page)
})

withRobot('obstacle store: obstacles churn over time', async ({ robotPage }) => {
	const { page } = robotPage

	await waitForObstacles(page)

	const before = await readVisibleSlots(page)
	expect(before.size).toBeGreaterThan(0)

	// The visibility cycle is sin(t * 0.1 + phase) > -0.3, period about 62s, so a slot
	// crosses the threshold every few seconds. Polling for the crossing rather than
	// sleeping through a worst case ends this as soon as ADDED and REMOVED have both
	// been seen, and says which one is missing when they have not.
	let after = before
	await expect
		.poll(
			async () => {
				after = await readVisibleSlots(page)
				return [...before, ...after].filter((i) => before.has(i) !== after.has(i)).length
			},
			{ timeout: 30_000, intervals: [500] }
		)
		.toBeGreaterThan(0)

	expect(after.size).toBeGreaterThan(0)
})

withRobot('obstacle store: stable UUIDs across polls', async ({ robotPage }) => {
	const { page } = robotPage

	// Select a slot the moment it appears: it then stays visible for its whole span,
	// (2π - 2.53) / 0.1 seconds or about 37s, so the selection outlives the wait
	// below. A slot already showing could be seconds from hiding. Slots appear at
	// most about 14s apart.
	await waitForObstacles(page)
	const before = await readVisibleSlots(page)
	let appeared: number | undefined
	await expect
		.poll(
			async () => {
				const now = await readVisibleSlots(page)
				appeared = [...now].find((i) => !before.has(i))
				return appeared
			},
			{ timeout: 30_000, intervals: [500] }
		)
		.toBeDefined()

	// Scope to the tree treeitem to avoid the label the details panel adds after
	// selection. The row's name ends with its visibility button's label, so match
	// only the leading entity name.
	const obs = page.getByRole('treeitem', { name: new RegExp(String.raw`^obs-${appeared}(\s|$)`) })
	await obs.click()
	await expect(page.getByRole('region', { name: 'Details panel' })).toBeVisible()

	// Elapsed time on purpose, not a readiness guess. This asserts that something
	// does not happen across several 1s poll cycles: re-derived UUIDs would churn
	// the entity through ADDED and REMOVED and drop the selection, while stable
	// UUIDs mean UPDATED on the same entity. There is no event to poll for, so the
	// cycles have to actually pass.
	await page.waitForTimeout(5000)

	await expect(page.getByRole('region', { name: 'Details panel' })).toBeVisible()
	await expect(obs).toBeVisible()
})
