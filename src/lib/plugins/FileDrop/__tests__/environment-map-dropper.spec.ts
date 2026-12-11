import { EquirectangularReflectionMapping } from 'three'
import { describe, expect, it } from 'vitest'

import { environmentMapDropper } from '../environment-map-dropper'

/** A 2×1 Radiance file. Rows narrower than 8 pixels are stored flat, without run-length encoding. */
const buildHdr = (): ArrayBuffer => {
	const header = new TextEncoder().encode('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 1 +X 2\n')
	const pixels = new Uint8Array([128, 64, 32, 129, 255, 255, 255, 128])
	const file = new Uint8Array(header.length + pixels.length)
	file.set(header)
	file.set(pixels, header.length)
	return file.buffer
}

const drop = (name: string, content: ArrayBuffer) =>
	environmentMapDropper({
		name,
		extension: name.split('.').at(-1) ?? '',
		prefix: undefined,
		content,
	})

describe('environmentMapDropper', () => {
	it('parses an .hdr into an equirectangular texture of its size', async () => {
		const result = await drop('sky.hdr', buildHdr())

		if (!result.success || result.type !== 'environment') {
			throw new Error('expected an environment result')
		}
		expect(result.texture.image.width).toBe(2)
		expect(result.texture.image.height).toBe(1)
		expect(result.texture.mapping).toBe(EquirectangularReflectionMapping)
	})

	it('fails an .hdr with no Radiance header', async () => {
		const result = await drop('sky.hdr', new TextEncoder().encode('not an image').buffer)

		if (result.success) throw new Error('expected a failure')
		expect(result.error.message).toMatch(/^sky\.hdr failed to parse: /)
	})

	it('fails an .exr that is not OpenEXR', async () => {
		const result = await drop('sky.exr', new Uint8Array(64).buffer)

		if (result.success) throw new Error('expected a failure')
		expect(result.error.message).toMatch(/^sky\.exr failed to parse: /)
	})
})
