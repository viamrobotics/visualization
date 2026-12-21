---
paths:
  - '**/*.svelte'
  - '**/*.svelte.ts'
---

# Svelte Lifecycle in This Repo

**Never `onDestroy` in a `.svelte` component.** Subscribe inside `$effect` and return the
unsubscribe function as the teardown.

```svelte
<script lang="ts">
	// Wrong: the subscription outlives every dependency change and only unwinds at unmount.
	onDestroy(world.onAdd(traits.Name, handler))

	// Right: setup and teardown in one place, re-run together.
	$effect(() => {
		return world.onAdd(traits.Name, handler)
	})
</script>
```

Setup and teardown belong to the same rune, so neither can be moved or deleted without the
other. `onDestroy` splits them, and it fires only at unmount, so a subscription whose inputs
changed keeps running against the old ones until the component goes away.

This covers `.svelte` components. `onDestroy` in a `.svelte.ts` hook is how a composable
releases what it registered against a context that outlives it, which `useHotkey` and
`useEnvironmentMode` both do. Four components predate this rule and still call `onDestroy`.
Convert one when you are already editing it, not as a sweep.

**A teardown uses what its effect captured, never a fresh read of reactive state.** Assign a
`$derived`, `$state`, or prop to a local `const` in the effect body, and clean up that local.
Teardown runs after the inputs changed or the parent dropped them. A read there re-evaluates
a dirty `$derived` against props that may already be `undefined`, and it crashes or cleans up
an object the effect never set up.

```svelte
<script lang="ts">
	// Wrong: the read re-derives `geometry` from `positions`, which is gone at teardown.
	$effect(() => {
		line.geometry = geometry
		return () => geometry.dispose()
	})

	// Right: the teardown disposes the instance this run set up.
	$effect(() => {
		const current = geometry
		line.geometry = current
		return () => current.dispose()
	})
</script>
```

Svelte 5 authoring conventions beyond lifecycle live in `svelte.md`. `$effect.pre` versus
`$effect`, and why a per-frame update is `useTask` rather than either, live in
`threlte-scene.md`.
