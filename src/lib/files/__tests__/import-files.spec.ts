import { describe, expect, it, vi } from 'vitest'

import type { ImportFileEntry } from '../import-file-entry'
import type { FileImporter, ImportResult } from '../useFileHandlers.svelte'

import { importFiles, type ImportNotice } from '../import-files'
import { planImport } from '../plan-import'

const buildEntry = (path: string): ImportFileEntry => ({
	path,
	file: new File([''], path.split('/').at(-1) ?? path),
})

const buildImporter = (overrides: Partial<FileImporter> & Pick<FileImporter, 'extensions'>) =>
	({
		label: overrides.extensions.join(','),
		load: vi.fn(() => Promise.resolve({ success: true as const })),
		...overrides,
	}) satisfies FileImporter

const collectLoadedPaths = (plan: ReturnType<typeof planImport>) =>
	plan.jobs.map(({ entry }) => entry.path)

describe('planImport', () => {
	const pcd = buildImporter({ extensions: ['pcd'] })
	const snapshot = buildImporter({
		extensions: ['json', 'pb.gz'],
		prefix: 'visualization_snapshot',
		hidden: true,
	})
	const urdf = buildImporter({ extensions: ['urdf'], claimsDrop: true })
	const gltf = buildImporter({ extensions: ['gltf'], assetExtensions: ['bin', 'png'] })
	const importers = [pcd, snapshot, urdf, gltf]

	it('keeps asset files of a loading importer out of the skipped list', () => {
		const plan = planImport(
			[
				buildEntry('model/scene.gltf'),
				buildEntry('model/scene.bin'),
				buildEntry('model/albedo.png'),
				buildEntry('model/notes.txt'),
				buildEntry('model/scan.pcd'),
			],
			importers
		)

		expect(collectLoadedPaths(plan)).toEqual(['model/scene.gltf', 'model/scan.pcd'])
		expect(plan.skipped.map(({ path }) => path)).toEqual(['model/notes.txt'])
	})

	it('skips asset files when no importer that references them is loading', () => {
		const plan = planImport([buildEntry('scene.bin'), buildEntry('scan.pcd')], importers)

		expect(plan.skipped.map(({ path }) => path)).toEqual(['scene.bin'])
	})

	it('loads every supported file in a folder without a claiming file', () => {
		const plan = planImport(
			[buildEntry('scans/a.pcd'), buildEntry('scans/b.PCD'), buildEntry('scans/readme.txt')],
			importers
		)

		expect(collectLoadedPaths(plan)).toEqual(['scans/a.pcd', 'scans/b.PCD'])
		expect(plan.skipped.map(({ path }) => path)).toEqual(['scans/readme.txt'])
	})

	it('gives a claiming file the whole drop and loads nothing else', () => {
		const entries = [
			buildEntry('robot/robot.urdf'),
			buildEntry('robot/meshes/base.stl'),
			buildEntry('robot/scan.pcd'),
		]
		const plan = planImport(entries, importers)

		expect(plan.jobs).toEqual([{ importer: urdf, entry: entries[0], drop: entries }])
		expect(plan.skipped).toEqual([])
	})

	it('ignores dot files', () => {
		const plan = planImport([buildEntry('scans/.DS_Store'), buildEntry('scans/a.pcd')], importers)

		expect(collectLoadedPaths(plan)).toEqual(['scans/a.pcd'])
		expect(plan.skipped).toEqual([])
	})

	it('ignores every file inside a hidden folder', () => {
		const plan = planImport(
			[
				buildEntry('repo/.git/objects/ab'),
				buildEntry('repo/.cache/a.pcd'),
				buildEntry('repo/a.pcd'),
			],
			importers
		)

		expect(collectLoadedPaths(plan)).toEqual(['repo/a.pcd'])
		expect(plan.skipped).toEqual([])
	})

	it('reports supported files a claiming file crowds out, but not its assets', () => {
		const plan = planImport(
			[buildEntry('robot/robot.urdf'), buildEntry('robot/base.stl'), buildEntry('scans/room.pcd')],
			importers
		)

		expect(plan.crowdedOut.map(({ path }) => path)).toEqual(['scans/room.pcd'])
	})

	it('matches hidden importers, multi-part extensions, and prefixes', () => {
		const plan = planImport(
			[buildEntry('visualization_snapshot_1.pb.gz'), buildEntry('other.json')],
			importers
		)

		expect(plan.jobs.map(({ importer }) => importer)).toEqual([snapshot])
		expect(plan.skipped.map(({ path }) => path)).toEqual(['other.json'])
	})
})

describe('importFiles', () => {
	const collectNotices = async (entries: ImportFileEntry[], importers: FileImporter[]) => {
		const notices: ImportNotice[] = []
		await importFiles(entries, importers, (notice) => {
			notices.push(notice)
		})
		return notices
	}

	it('reports success, warning, and failure per file', async () => {
		const resultsByName: Record<string, ImportResult> = {
			'ok.pcd': { success: true },
			'warn.pcd': { success: true, warning: 'careful' },
			'bad.pcd': { success: false, message: 'broken' },
		}
		const importer = buildImporter({
			extensions: ['pcd'],
			load: ({ file }) => Promise.resolve(resultsByName[file.name]),
		})

		const notices = await collectNotices(
			[buildEntry('ok.pcd'), buildEntry('warn.pcd'), buildEntry('bad.pcd')],
			[importer]
		)

		expect(notices).toEqual([
			{ level: 'success', message: 'ok.pcd loaded.' },
			{ level: 'warning', message: 'careful' },
			{ level: 'danger', message: 'broken' },
		])
	})

	it('reports a rejected load as a failure to load', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {})
		const importer = buildImporter({
			extensions: ['pcd'],
			load: vi.fn(() => Promise.reject(new Error('boom'))),
		})

		const notices = await collectNotices([buildEntry('a.pcd')], [importer])

		expect(notices).toEqual([{ level: 'danger', message: 'a.pcd failed to load.' }])
	})

	it('reports a lone unsupported file as an error', async () => {
		const notices = await collectNotices([buildEntry('notes.txt')], [])

		expect(notices).toEqual([
			{ level: 'danger', message: 'notes.txt is not a supported file type.' },
		])
	})

	it('counts skipped files as a warning when others load', async () => {
		const notices = await collectNotices(
			[buildEntry('dir/a.pcd'), buildEntry('dir/a.txt'), buildEntry('dir/b.txt')],
			[buildImporter({ extensions: ['pcd'] })]
		)

		expect(notices).toEqual([
			{ level: 'warning', message: 'Skipped 2 files whose types are not supported.' },
			{ level: 'success', message: 'a.pcd loaded.' },
		])
	})

	it('names a crowded-out file and the format that took the drop', async () => {
		const urdf = buildImporter({ label: 'URDF', extensions: ['urdf'], claimsDrop: true })
		const pcd = buildImporter({ extensions: ['pcd'] })

		const notices = await collectNotices(
			[buildEntry('robot/robot.urdf'), buildEntry('scans/room.pcd')],
			[urdf, pcd]
		)

		expect(notices).toEqual([
			{
				level: 'warning',
				message: 'Skipped room.pcd because URDF files take the whole drop. Load it separately.',
			},
			{ level: 'success', message: 'robot.urdf loaded.' },
		])
	})

	it('reports a drop of only hidden files as nothing to load', async () => {
		const notices = await collectNotices(
			[buildEntry('.env')],
			[buildImporter({ extensions: ['pcd'] })]
		)

		expect(notices).toEqual([
			{
				level: 'danger',
				message: 'Nothing to load. Files and folders whose names start with "." are ignored.',
			},
		])
	})
})
