import type { IKOutcome } from './ik-outcome'

/**
 * One color per outcome, shared by the panel swatch and the scene line. Three.js materials cannot
 * read Tailwind tokens, so `hex` repeats the token the swatch class names.
 */
export interface OutcomeStyle {
	hex: string
	swatchClass: string
}

export const OUTCOME_STYLE: Record<IKOutcome, OutcomeStyle> = {
	successful: { hex: '#00c907', swatchClass: 'bg-success-bright' },
	'mid-path-collision': { hex: '#efa300', swatchClass: 'bg-warning-bright' },
	'end-collision': { hex: '#fb2c36', swatchClass: 'bg-danger-bright' },
	// `danger-dark`: still a collision, told apart from an end collision by weight, not hue.
	'self-collision': { hex: '#be3536', swatchClass: 'bg-danger-dark' },
	'constraint-violation': { hex: '#9429ff', swatchClass: 'bg-pending-bright' },
	'no-solution': { hex: '#8a8a8a', swatchClass: 'bg-medium' },
}

/**
 * The plan that actually ran: `gray-9`, a dark neutral that reads against the blue plan arms and
 * stays out of the outcome palette.
 */
export const WHAT_RAN_HEX = '#282829'
