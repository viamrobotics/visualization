import { describe, expect, it } from 'vitest'

import type { FileDropperSuccess } from '#lib/fileDropper.js'
import type { ImportResult } from '#lib/files/useFileHandlers.svelte.js'

import { buildFixtureFile } from '#lib/test-harness/buildFixtureFile.js'

import { createFileImporters } from '../file-importers'

const SIMPLE_PCD = 'client/data/simple.pcd'
const LOD_100_PLY = 'client/data/lod_100.ply'
const BOUNDS_DIGITS = 5

/** Loads `path` through the importer `<FileDrop>` registers for it, and returns what reached `spawn`. */
async function importFixture(path: string): Promise<FileDropperSuccess> {
	const spawned: FileDropperSuccess[] = []
	function spawn(result: FileDropperSuccess): ImportResult {
		spawned.push(result)
		return { success: true }
	}
	const file = await buildFixtureFile(path)
	const extension = file.name.split('.').at(-1) ?? ''
	const importer = createFileImporters(spawn).find((candidate) =>
		candidate.extensions.includes(extension)
	)
	if (!importer) throw new Error(`no importer claims .${extension}`)

	const entry = { path: file.name, file }
	const imported = await importer.load(entry, [entry])
	expect(imported, `${file.name} imports`).toEqual({ success: true })

	const [result] = spawned
	if (!result) throw new Error(`${file.name} never reached spawn`)
	return result
}

function collectDistinctColors(colors: Uint8Array): Set<string> {
	const distinct = new Set<string>()
	for (let index = 0; index < colors.length; index += 3) {
		distinct.add(`${colors[index]},${colors[index + 1]},${colors[index + 2]}`)
	}
	return distinct
}

describe('createFileImporters', () => {
	describe('simple.pcd', () => {
		it('decodes all 213 points from the header POINTS count', async () => {
			const result = await importFixture(SIMPLE_PCD)
			if (result.type !== 'pcd') throw new Error(`expected a pcd result, got ${result.type}`)

			expect(result.pcd.positions.length / 3).toBe(213)
		})

		it('measures the bounds of the flat cloud, z = 0 throughout', async () => {
			const result = await importFixture(SIMPLE_PCD)
			if (result.type !== 'pcd') throw new Error(`expected a pcd result, got ${result.type}`)

			const { min, max } = result.pcd.bounds ?? {}
			expect(min?.x).toBeCloseTo(-0.95526, BOUNDS_DIGITS)
			expect(min?.y).toBeCloseTo(-0.31546, BOUNDS_DIGITS)
			expect(max?.x).toBeCloseTo(0.99185, BOUNDS_DIGITS)
			expect(max?.y).toBeCloseTo(0.35641, BOUNDS_DIGITS)
			expect(min?.z).toBe(0)
			expect(max?.z).toBe(0)
		})

		it('carries one RGB triple per point, in the two packed colors the file uses', async () => {
			const result = await importFixture(SIMPLE_PCD)
			if (result.type !== 'pcd') throw new Error(`expected a pcd result, got ${result.type}`)

			const { colors } = result.pcd
			expect(colors?.length).toBe(213 * 3)
			expect(collectDistinctColors(colors ?? new Uint8Array()).size).toBe(2)
		})
	})

	describe('lod_100.ply', () => {
		it('decodes 223 vertices and 99 triangles', async () => {
			const result = await importFixture(LOD_100_PLY)
			if (result.type !== 'ply') throw new Error(`expected a ply result, got ${result.type}`)

			expect(result.ply.getAttribute('position').count).toBe(223)
			expect(result.ply.getIndex()?.count).toBe(99 * 3)
		})

		it('keeps the vertex bounds the file declares', async () => {
			const result = await importFixture(LOD_100_PLY)
			if (result.type !== 'ply') throw new Error(`expected a ply result, got ${result.type}`)

			result.ply.computeBoundingBox()
			const { min, max } = result.ply.boundingBox ?? {}
			expect(min?.x).toBeCloseTo(-0.191209, BOUNDS_DIGITS)
			expect(min?.y).toBeCloseTo(-0.331906, BOUNDS_DIGITS)
			expect(min?.z).toBeCloseTo(0, BOUNDS_DIGITS)
			expect(max?.x).toBeCloseTo(0.202461, BOUNDS_DIGITS)
			expect(max?.y).toBeCloseTo(0.228366, BOUNDS_DIGITS)
			expect(max?.z).toBeCloseTo(0.596167, BOUNDS_DIGITS)
		})
	})
})
