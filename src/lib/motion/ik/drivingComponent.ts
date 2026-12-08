import type { FrameDescriptor } from '#lib/motion/frameDescriptors.js'

/**
 * The frame the move gizmo puts at the goal for `frameName`: a component with a kinematic model
 * resolves to its terminal, the end effector, and any other frame to itself. `undefined` when the
 * frame system has neither.
 */
export const endFrameOf = (
	descriptors: readonly FrameDescriptor[],
	frameName: string
): string | undefined =>
	descriptors.find((descriptor) => descriptor.terminalOf === frameName)?.name ??
	descriptors.find((descriptor) => descriptor.name === frameName)?.name

/**
 * Every component with a joint at or above `frameName` in the frame tree, nearest first, each once.
 * For a gripper on a camera on an arm, seen from the gripper's end, that is the gripper, then the arm.
 */
export const jointComponentsAbove = (
	descriptors: readonly FrameDescriptor[],
	frameName: string
): string[] => {
	const byName = new Map(descriptors.map((descriptor) => [descriptor.name, descriptor]))
	const visited = new Set<string>()
	const components: string[] = []
	let current = byName.get(frameName)
	while (current && !visited.has(current.name)) {
		visited.add(current.name)
		if (current.kind === 'joint' && !components.includes(current.componentName)) {
			components.push(current.componentName)
		}
		current = byName.get(current.parent)
	}
	return components
}
