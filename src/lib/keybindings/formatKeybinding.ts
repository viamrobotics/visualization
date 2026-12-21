import type { Keybinding } from './keybinding'

const ARROW_SYMBOLS: Record<string, string> = {
	arrowup: '↑',
	arrowdown: '↓',
	arrowleft: '←',
	arrowright: '→',
}

/**
 * Apple keyboards label the modifiers with symbols and print them unseparated, so a combo
 * reads `⌘⇧Z` there and `Ctrl+Shift+Z` everywhere else.
 */
const isAppleDevice = () => /Mac|iPod|iPhone|iPad/.test(navigator.userAgent)

/** A single key as it should be printed. `w` reads as `W`, `arrowup` as `↑`. */
export const formatKey = (key: string): string => {
	return ARROW_SYMBOLS[key] ?? (key.length === 1 ? key.toUpperCase() : key)
}

/** Keys whose printed name differs by platform. Apple keyboards label Backspace "delete". */
const EDITING_KEY_LABELS: Record<string, { apple: string; other: string }> = {
	backspace: { apple: '⌫', other: 'Backspace' },
	delete: { apple: '⌦', other: 'Delete' },
}

/** The keys of a binding pressing `key`, in press order, before any of them are printed. */
const toTokens = (binding: Keybinding, key: string): string[] => {
	if (binding.kind !== 'hotkey') return [key]

	const tokens: string[] = []

	if (binding.mod) tokens.push('Mod')
	if (binding.shift) tokens.push('Shift')
	tokens.push(key)

	return tokens
}

const formatTokens = (tokens: string[]): string[] => {
	const apple = isAppleDevice()

	return tokens.map((token) => {
		if (token === 'Mod') return apple ? '⌘' : 'Ctrl'
		if (token === 'Shift') return apple ? '⇧' : 'Shift'
		const label = EDITING_KEY_LABELS[token]
		if (label) return apple ? label.apple : label.other
		return formatKey(token)
	})
}

/**
 * The printed keys of a binding, one entry per key, for rendering a chip each.
 *
 * `formatKeybinding` prints the same keys as one string. Use that where markup will not
 * fit, such as an attribute.
 */
export const keybindingParts = (binding: Keybinding): string[] =>
	formatTokens(toTokens(binding, binding.key))

/**
 * The printed keys of each press that triggers a binding: its key, then its alternate key if it
 * has one. Shown joined by "or".
 */
export const keybindingAlternatives = (binding: Keybinding): string[][] => {
	const alternatives = [keybindingParts(binding)]
	if (binding.kind === 'hotkey' && binding.alternateKey) {
		alternatives.push(formatTokens(toTokens(binding, binding.alternateKey)))
	}

	return alternatives
}

/** A binding as one run of text. */
export const formatKeybinding = (binding: Keybinding): string => {
	const separator = isAppleDevice() ? '' : '+'
	return keybindingAlternatives(binding)
		.map((parts) => parts.join(separator))
		.join(' or ')
}
