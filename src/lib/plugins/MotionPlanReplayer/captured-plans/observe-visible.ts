/**
 * Calls `onvisible` whenever `node` scrolls into view, and once on observe if it already is.
 *
 * @returns The teardown that stops observing, for use as an attachment's cleanup.
 */
export function observeVisible(node: Element, onvisible: () => void): () => void {
	const observer = new IntersectionObserver((entries) => {
		if (entries.some((entry) => entry.isIntersecting)) onvisible()
	})
	observer.observe(node)
	return () => observer.disconnect()
}
