import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test } from '../fixtures/drawing'
import { dismissToast } from './dismissToast'
import { withOneFrame } from './screenshot'

const snapshotsDir = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	'../../draw/__snapshots__'
)
// Holds a glTF, whose idle animation task keeps an on-demand scene rendering every frame.
const MODEL_SNAPSHOT = 'visualization_snapshot_model.pb.gz'

test('one-frame captures of a continuously rendering scene are byte-identical', async ({
	page,
	dropFile,
}) => {
	await dropFile(path.resolve(snapshotsDir, MODEL_SNAPSHOT))
	await dismissToast(page, `${MODEL_SNAPSHOT} loaded.`)

	const canvas = page.locator('canvas').first()
	const capture = () => withOneFrame(page, () => canvas.screenshot())

	const first = await capture()
	const second = await capture()
	expect(first.equals(second), 'two consecutive one-frame captures').toBe(true)

	expect(
		await page.evaluate(
			() =>
				(globalThis as unknown as { __threlte__: { renderMode: { current: string } } }).__threlte__
					.renderMode.current
		),
		'the render mode the scene was in before the capture'
	).toBe('on-demand')

	// The one frame must include the postprocessing render task, ambient occlusion among it.
	await page.getByRole('button', { name: 'Settings', exact: true }).click()
	await page.getByRole('switch', { name: 'Ambient occlusion' }).click()
	await page.keyboard.press('Escape')

	const withoutOcclusion = await capture()
	expect(withoutOcclusion.equals(first), 'a capture with ambient occlusion turned off').toBe(false)
})
