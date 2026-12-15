import path from 'node:path'
import url from 'node:url'

import { expect, test } from './fixtures/drawing'
import { readEntityState } from './matrix/entityState'

const __filename = url.fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

test('a dropped PLY file spawns its mesh entity', async ({ page, dropFile }) => {
	await dropFile(path.resolve(__dirname, '../client/data/lod_100.ply'))

	await expect(page.getByText('lod_100.ply loaded.')).toBeVisible({ timeout: 10_000 })
	expect(
		await readEntityState(page, 'lod_100.ply'),
		'the 223 vertices of client/data/lod_100.ply'
	).toMatchObject({ present: true, pointCount: 223 })
})
