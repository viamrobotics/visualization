import { expect, type Page } from '@playwright/test'

interface SettleOptions {
	stableMs?: number
	timeoutMs?: number
}

type RenderMode = 'always' | 'on-demand' | 'manual'

/** The slice of `globalThis.__koota__` that `useWorld` publishes, as far as the asset wait reads it. */
interface KootaHandle {
	world: { get: (trait: unknown) => { isLoading: boolean } | undefined }
	traits: { AssetLoading: unknown }
}

const ASSET_LOAD_TIMEOUT_MS = 30_000

/** The slice of Threlte's context that `Scene.svelte` publishes as `globalThis.__threlte__`. */
interface ThrelteHandle {
	renderMode: { current: RenderMode; set: (mode: RenderMode) => void }
	invalidate: () => void
	shouldRender: () => boolean
}

const withOverlaysHidden = async <T>(page: Page, fn: () => Promise<T>): Promise<T> => {
	const canvas = page.locator('canvas').first()

	await canvas.evaluate((node) => {
		const hidden: HTMLElement[] = []
		let el: Element | null = node
		while (el && el.parentElement) {
			for (const sibling of el.parentElement.children) {
				if (sibling === el || !(sibling instanceof HTMLElement)) {
					continue
				}

				hidden.push(sibling)
				sibling.dataset.screenshotPrevDisplay = sibling.style.display
				sibling.style.display = 'none'
			}
			el = el.parentElement
		}
		;(globalThis as unknown as { __screenshotHidden: HTMLElement[] }).__screenshotHidden = hidden
	})

	try {
		return await fn()
	} finally {
		await page.evaluate(() => {
			const store = globalThis as unknown as { __screenshotHidden?: HTMLElement[] }
			for (const el of store.__screenshotHidden ?? []) {
				el.style.display = el.dataset.screenshotPrevDisplay ?? ''
				delete el.dataset.screenshotPrevDisplay
			}
			delete store.__screenshotHidden
		})
	}
}

async function settleCanvas(
	page: Page,
	{ stableMs = 400, timeoutMs = 10000 }: SettleOptions = {}
): Promise<Buffer> {
	const canvas = page.locator('canvas').first()
	const deadline = Date.now() + timeoutMs

	let previous = await canvas.screenshot()
	while (Date.now() < deadline) {
		await page.waitForTimeout(stableMs)
		const current = await canvas.screenshot()
		if (current.equals(previous)) {
			return current
		}
		previous = current
	}
	return previous
}

/**
 * Waits until the world's `AssetLoading` trait reports nothing loading. The frame after that holds
 * every model and texture, so a capture never races an asset.
 *
 * @throws When assets are still loading after `ASSET_LOAD_TIMEOUT_MS`, rather than capturing anyway.
 */
async function waitForAssetsLoaded(page: Page): Promise<void> {
	try {
		await page.waitForFunction(
			() => {
				const koota = (globalThis as unknown as { __koota__?: KootaHandle }).__koota__
				return koota?.world.get(koota.traits.AssetLoading)?.isLoading === false
			},
			undefined,
			{ timeout: ASSET_LOAD_TIMEOUT_MS }
		)
	} catch (error) {
		throw new Error(`scene assets were still loading after ${ASSET_LOAD_TIMEOUT_MS} ms`, {
			cause: error,
		})
	}
}

/**
 * Pause Threlte's render stage and draw exactly one frame with it, so a scene that keeps
 * rendering, such as one holding a glTF, still yields a deterministic capture. The animation
 * loop and main-stage tasks keep running in manual mode. Only the render stage, which also
 * draws the postprocessing effects, waits for `invalidate()`.
 *
 * Resolves to the render mode the scene was in, for `resumeRendering`.
 */
function pauseAfterOneFrame(page: Page): Promise<RenderMode> {
	return page.evaluate(async () => {
		const threlte = (globalThis as unknown as { __threlte__: ThrelteHandle }).__threlte__
		function waitForNextFrame() {
			return new Promise((resolve) => requestAnimationFrame(resolve))
		}

		const previousMode = threlte.renderMode.current
		threlte.renderMode.set('manual')
		// Let a frame already in flight finish under the old mode.
		await waitForNextFrame()

		threlte.invalidate()
		// In manual mode this reads the invalidation flag, which the animation loop clears right after the frame runs.
		while (threlte.shouldRender()) {
			await waitForNextFrame()
		}
		// One more so the compositor presents what that frame drew.
		await waitForNextFrame()

		return previousMode
	})
}

function resumeRendering(page: Page, mode: RenderMode): Promise<void> {
	return page.evaluate((previousMode) => {
		const threlte = (globalThis as unknown as { __threlte__: ThrelteHandle }).__threlte__
		threlte.renderMode.set(previousMode)
		threlte.invalidate()
	}, mode)
}

/**
 * Wait until no scene asset is loading, then run `capture` against exactly one frame rendered
 * with the loop paused. The prior render mode is restored afterward.
 *
 * Exported for `one-frame.test.ts`, which checks two captures come out byte-identical.
 */
export async function withOneFrame<TCapture>(
	page: Page,
	capture: () => Promise<TCapture>
): Promise<TCapture> {
	await waitForAssetsLoaded(page)
	const previousMode = await pauseAfterOneFrame(page)
	try {
		return await capture()
	} finally {
		await resumeRendering(page, previousMode)
	}
}

/**
 * Soft so a multi-step test keeps going and reports every mismatch at once.
 * Playwright still fails the test, and unlike collecting names by hand it
 * keeps the diff, actual, and expected attachments.
 */
export const screenshotCanvas = (page: Page, name: string): Promise<void> =>
	withOverlaysHidden(page, () =>
		withOneFrame(page, async () => {
			await expect.soft(page.locator('canvas').first()).toHaveScreenshot(`${name}.png`)
		})
	)

export const waitForCanvasToChange = async (
	page: Page,
	reference: Buffer,
	timeoutMs = 10000
): Promise<Buffer | null> => {
	return withOverlaysHidden(page, async () => {
		const canvas = page.locator('canvas').first()
		const deadline = Date.now() + timeoutMs
		while (Date.now() < deadline) {
			const current = await canvas.screenshot()
			if (!current.equals(reference)) {
				return current
			}
			await page.waitForTimeout(150)
		}
		return null
	})
}

/**
 * Wait until the canvas stops changing, then return the settled frame.
 *
 * `waitForCanvasToChange` returns on the first differing pixel, which can be a partially applied
 * update: an entity's mesh and its axes helper are flushed by separate batched renderers, so a
 * move can be visible on one before the other. Screenshotting at that point captures a torn
 * frame and makes a passing snapshot look like a bug. Wait for the scene to settle instead.
 */
export const waitForCanvasToSettle = (page: Page, options?: SettleOptions): Promise<Buffer> =>
	withOverlaysHidden(page, () => settleCanvas(page, options))
