import { render, screen } from '@testing-library/svelte'
import { createRawSnippet } from 'svelte'
import { describe, expect, it } from 'vitest'
import '@testing-library/jest-dom/vitest'

import CompactBanner from '../CompactBanner.svelte'

const text = (content: string) =>
	createRawSnippet(() => ({ render: () => `<span>${content}</span>` }))

describe('<CompactBanner>', () => {
	it.each([
		{ variant: 'info', role: 'status' },
		{ variant: 'success', role: 'status' },
		{ variant: 'warning', role: 'alert' },
		{ variant: 'danger', role: 'alert' },
	] as const)('announces a $variant banner as $role by default', ({ variant, role }) => {
		render(CompactBanner, { props: { variant, children: text('Heads up') } })

		expect(screen.getByRole(role)).toHaveTextContent('Heads up')
	})

	it('takes a note role for a standing caveat that should not announce', () => {
		render(CompactBanner, { props: { role: 'note', children: text('Approximate') } })

		expect(screen.getByRole('note')).toHaveTextContent('Approximate')
		expect(screen.queryByRole('status')).toBeNull()
	})
})
