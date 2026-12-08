import { ImageLoader } from 'three'
import { describe, expect, it, vi } from 'vitest'

import type { UrdfFileDropSuccess } from '#lib/fileDropper.js'

import type { DroppedFileEntry } from '../dropped-files'

import { urdfDropper } from '../urdf-dropper'

const entry = (path: string, content: string): DroppedFileEntry => ({
	path,
	file: new File([content], path.split('/').at(-1) ?? path),
	fromDirectory: true,
})

const TRIANGLE_STL = `solid triangle
facet normal 0 0 1
outer loop
vertex 0 0 0
vertex 1 0 0
vertex 0 1 0
endloop
endfacet
endsolid triangle`

const TWO_LINK_URDF = `<?xml version="1.0"?>
<robot name="two_link">
	<material name="red"><color rgba="1 0 0 0.5"/></material>
	<link name="base">
		<visual>
			<geometry><box size="0.1 0.2 0.3"/></geometry>
			<material name="red"/>
		</visual>
	</link>
	<link name="arm">
		<visual name="upper">
			<origin xyz="0 0 0.5"/>
			<geometry><cylinder radius="0.05" length="1"/></geometry>
		</visual>
		<visual name="tip">
			<geometry><sphere radius="0.02"/></geometry>
		</visual>
	</link>
	<joint name="shoulder" type="revolute">
		<parent link="base"/>
		<child link="arm"/>
		<origin xyz="1 0 0"/>
		<axis xyz="0 0 1"/>
		<limit lower="-1" upper="1" effort="1" velocity="1"/>
	</joint>
</robot>`

const MESH_URDF = `<robot name="meshy">
	<link name="base">
		<visual>
			<origin xyz="0 0 1"/>
			<geometry><mesh filename="package://meshy/meshes/base.stl" scale="2 2 2"/></geometry>
		</visual>
	</link>
</robot>`

const expectSuccess = (result: Awaited<ReturnType<typeof urdfDropper>>): UrdfFileDropSuccess => {
	if (!result.success || result.type !== 'urdf') throw new Error('expected a URDF success')
	return result
}

describe('urdfDropper', () => {
	it('converts primitives to mm and poses them with every joint at zero', async () => {
		const urdf = entry('two_link.urdf', TWO_LINK_URDF)
		const { parts } = expectSuccess(await urdfDropper(urdf, [urdf]))

		const byName = new Map(parts.map((part) => [part.name, part]))
		expect([...byName.keys()]).toEqual(['base', 'arm:upper', 'arm:tip'])

		const base = byName.get('base')
		expect(base?.shape).toEqual({ type: 'box', x: 100, y: 200, z: 300 })
		expect(base?.color).toEqual({ r: 1, g: 0, b: 0 })
		expect(base?.opacity).toBe(0.5)

		const upper = byName.get('arm:upper')
		expect(upper?.shape).toEqual({ type: 'cylinder', r: 50, l: 1000 })
		expect(upper?.matrix.elements.slice(12, 15)).toEqual([1, 0, 0.5])
		expect(upper?.color).toBeUndefined()

		expect(byName.get('arm:tip')?.shape).toMatchObject({ type: 'sphere' })
	})

	it('loads a package mesh from the dropped files and bakes its scale into the geometry', async () => {
		const urdf = entry('meshy/urdf/meshy.urdf', MESH_URDF)
		const mesh = entry('meshy/meshes/base.stl', TRIANGLE_STL)
		const { parts, warnings } = expectSuccess(await urdfDropper(urdf, [urdf, mesh]))

		expect(warnings).toEqual([])
		const [part] = parts
		expect(part?.matrix.elements.slice(12, 15)).toEqual([0, 0, 1])
		if (part?.shape.type !== 'mesh') throw new Error('expected a mesh part')

		const positions = part.shape.geometry.getAttribute('position')
		expect(positions.count).toBe(3)
		expect([positions.getX(1), positions.getY(2)]).toEqual([2, 2])
	})

	it('fails with the missing mesh counted when nothing else displays', async () => {
		const urdf = entry('meshy.urdf', MESH_URDF)
		const result = await urdfDropper(urdf, [urdf])

		expect(result.success).toBe(false)
		if (!result.success) {
			expect(result.error.message).toBe(
				'meshy.urdf has no visual geometry to display. 1 mesh(es) failed to load.'
			)
		}
	})

	it('keeps the parts that loaded and reports the mesh that did not', async () => {
		const urdf = entry(
			'mixed.urdf',
			MESH_URDF.replace('</robot>', () =>
				[
					'<link name="cap"><visual><geometry><sphere radius="1"/></geometry></visual></link>',
					'<joint name="cap_joint" type="fixed"><parent link="base"/><child link="cap"/></joint>',
					'</robot>',
				].join('')
			)
		)
		const { parts, warnings } = expectSuccess(await urdfDropper(urdf, [urdf]))

		expect(parts.map((part) => part.name)).toEqual(['cap'])
		expect(warnings).toEqual(['meshy/meshes/base.stl: not found among the dropped files'])
	})

	it('rejects a file without a robot element', async () => {
		const urdf = entry('broken.urdf', '<sdf></sdf>')
		const result = await urdfDropper(urdf, [urdf])

		expect(result.success).toBe(false)
		if (!result.success) expect(result.error.message).toBe('broken.urdf has no <robot> element.')
	})

	it('never requests a texture the URDF names', async () => {
		const requested: string[] = []
		vi.spyOn(ImageLoader.prototype, 'load').mockImplementation(function (this: ImageLoader, url) {
			requested.push(this.manager.resolveURL(url))
			return new Image()
		})
		const urdf = entry(
			'textured.urdf',
			TWO_LINK_URDF.replace(
				'<color rgba="1 0 0 0.5"/>',
				'<color rgba="1 0 0 0.5"/><texture filename="https://example.com/skin.png"/>'
			)
		)

		expectSuccess(await urdfDropper(urdf, [urdf]))
		expect(requested).toEqual(['data:,'])
	})
})
