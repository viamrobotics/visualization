/** A parsed JSON object, such as a part config or a `fragment_mods` entry, whose values are unchecked. */
export type JsonObject = Record<string, unknown>

/** Whether `value` is a JSON object: an object that is neither `null` nor an array. */
export const isJsonObject = (value: unknown): value is JsonObject =>
	value !== null && typeof value === 'object' && !Array.isArray(value)
