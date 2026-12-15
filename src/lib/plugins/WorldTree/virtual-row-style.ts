/**
 * Overrides virtua's item style for tree rows. Its default `width: 100%` and `contain: layout`
 * would stop a deeply indented row from widening the tree's scroll area, so a long name could no
 * longer be scrolled into view.
 */
export const VIRTUAL_ROW_STYLE: Readonly<Record<string, string>> = {
	contain: 'style',
	width: 'max-content',
	'min-width': '100%',
}
