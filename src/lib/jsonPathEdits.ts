import { isJsonObject, type JsonObject } from '#lib/jsonObject.js'

/** Sets `value` at `path` inside `target`, creating each missing object on the way, as a `$set` does. */
export const setAtPath = (target: JsonObject, path: string[], value: unknown): void => {
	const leaf = path.at(-1)
	if (leaf === undefined) {
		return
	}

	let cursor = target
	for (const segment of path.slice(0, -1)) {
		const existing = cursor[segment]
		if (isJsonObject(existing)) {
			cursor = existing
		} else {
			const created: JsonObject = {}
			cursor[segment] = created
			cursor = created
		}
	}

	cursor[leaf] = value
}

/** Removes the key at `path` inside `target`, as an `$unset` does. A missing parent leaves it as it is. */
export const deleteAtPath = (target: JsonObject, path: string[]): void => {
	const leaf = path.at(-1)
	if (leaf === undefined) {
		return
	}

	let cursor = target
	for (const segment of path.slice(0, -1)) {
		const existing = cursor[segment]
		if (!isJsonObject(existing)) {
			return
		}
		cursor = existing
	}

	delete cursor[leaf]
}
