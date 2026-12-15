import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test } from './fixtures/drawing'
import { readEntityState } from './matrix/entityState'

const snapshotsDir = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	'../draw/__snapshots__'
)
const BOX_SNAPSHOT = 'visualization_snapshot_box.pb.gz'

test('a dropped snapshot file spawns its entities', async ({ page, dropFile }) => {
	await dropFile(path.resolve(snapshotsDir, BOX_SNAPSHOT))
	await expect(page.getByText(`${BOX_SNAPSHOT} loaded.`)).toBeVisible({ timeout: 30_000 })

	expect(
		await readEntityState(page, 'chimney_4'),
		'the chimney origin (1000, 500, 3000) mm plus chimney_4 three 500 mm voxels up, per draw/snapshot_test.go'
	).toMatchObject({ present: true, center: { x: 1000, y: 500, z: 4500 } })
})
