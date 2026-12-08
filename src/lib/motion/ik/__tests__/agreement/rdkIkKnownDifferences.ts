export type RdkIkDifferenceCategory = 'rdk-failed' | 'ours-missed' | 'other-solution'

export interface RdkIkKnownDifference {
	id: string
	category: RdkIkDifferenceCategory
	/**
	Max per-joint gap from RDK's joints to ours, radians or mm, to 4 significant digits. `null` when RDK has no joints.
	*/
	distance: number | null
	/**
	Whether our solve met the IK tolerances.
	*/
	reached: boolean
}

export const RDK_IK_KNOWN_DIFFERENCES: readonly RdkIkKnownDifference[] = [
	{
		id: 'test_mimic_serial/fk-random/0/zero',
		category: 'ours-missed',
		distance: 5.707,
		reached: false,
	},
	{
		id: 'test_mimic_serial/fk-random/0/perturbed',
		category: 'ours-missed',
		distance: 5.707,
		reached: false,
	},
	{
		id: 'test_mimic_serial/fk-random/1/zero',
		category: 'rdk-failed',
		distance: null,
		reached: true,
	},
	{
		id: 'test_mimic_serial/fk-random/2/zero',
		category: 'ours-missed',
		distance: 5.349,
		reached: false,
	},
	{
		id: 'test_mimic_serial/fk-random/2/perturbed',
		category: 'ours-missed',
		distance: 5.349,
		reached: false,
	},
	{
		id: 'test_mimic_serial/fk-random/3/zero',
		category: 'ours-missed',
		distance: 6.216,
		reached: false,
	},
	{
		id: 'test_mimic_serial/fk-random/3/perturbed',
		category: 'ours-missed',
		distance: 6.216,
		reached: false,
	},
	{
		id: 'test_mimic_serial/fk-random/4/zero',
		category: 'rdk-failed',
		distance: null,
		reached: true,
	},
	{
		id: 'test_mimic_serial/fk-random/4/perturbed',
		category: 'rdk-failed',
		distance: null,
		reached: false,
	},
	{
		id: 'test_mimic_serial/fk-random/5/zero',
		category: 'ours-missed',
		distance: 3.703,
		reached: false,
	},
	{
		id: 'test_mimic_serial/fk-random/5/perturbed',
		category: 'ours-missed',
		distance: 3.703,
		reached: false,
	},
	{
		id: 'test_mimic_serial/fk-random/6/zero',
		category: 'ours-missed',
		distance: 0.4183,
		reached: false,
	},
	{
		id: 'test_mimic_serial/fk-random/6/perturbed',
		category: 'ours-missed',
		distance: 0.4197,
		reached: false,
	},
	{
		id: 'test_mimic_serial/fk-random/7/perturbed',
		category: 'rdk-failed',
		distance: null,
		reached: true,
	},
	{
		id: 'test_mimic_serial/fk-random/8/perturbed',
		category: 'rdk-failed',
		distance: null,
		reached: true,
	},
	{
		id: 'test_mimic_serial/fk-random/9/zero',
		category: 'ours-missed',
		distance: 5.696,
		reached: false,
	},
	{
		id: 'test_mimic_serial/fk-random/9/perturbed',
		category: 'ours-missed',
		distance: 5.696,
		reached: false,
	},
	{
		id: 'test_mimic_serial/fk-random/10/perturbed',
		category: 'rdk-failed',
		distance: null,
		reached: true,
	},
	{
		id: 'test_mimic_serial/fk-random/11/zero',
		category: 'rdk-failed',
		distance: null,
		reached: true,
	},
	{
		id: 'test_mimic_serial/fk-random/12/zero',
		category: 'ours-missed',
		distance: 3.542,
		reached: false,
	},
	{
		id: 'test_mimic_serial/fk-random/12/perturbed',
		category: 'ours-missed',
		distance: 3.542,
		reached: false,
	},
	{
		id: 'test_mimic_serial/near-limit/0/zero',
		category: 'rdk-failed',
		distance: null,
		reached: true,
	},
	{
		id: 'test_mimic_serial/near-limit/1/zero',
		category: 'ours-missed',
		distance: 6.06,
		reached: false,
	},
	{
		id: 'test_mimic_serial/near-limit/1/perturbed',
		category: 'ours-missed',
		distance: 6.142,
		reached: false,
	},
	{
		id: 'test_mimic_serial/near-limit/2/zero',
		category: 'rdk-failed',
		distance: null,
		reached: true,
	},
	{
		id: 'test_mimic_serial/near-limit/2/perturbed',
		category: 'rdk-failed',
		distance: null,
		reached: true,
	},
	{
		id: 'test_mimic_serial/large-reorientation/0/zero',
		category: 'rdk-failed',
		distance: null,
		reached: false,
	},
	{
		id: 'test_mimic_serial/large-reorientation/0/perturbed',
		category: 'rdk-failed',
		distance: null,
		reached: false,
	},
	{
		id: 'test_mimic_serial/large-reorientation/1/zero',
		category: 'rdk-failed',
		distance: null,
		reached: false,
	},
	{
		id: 'test_mimic_serial/large-reorientation/1/perturbed',
		category: 'rdk-failed',
		distance: null,
		reached: false,
	},
	{
		id: 'test_mimic_serial/large-reorientation/2/zero',
		category: 'rdk-failed',
		distance: null,
		reached: false,
	},
	{
		id: 'test_mimic_serial/large-reorientation/2/perturbed',
		category: 'rdk-failed',
		distance: null,
		reached: false,
	},
	{
		id: 'test_mimic_gripper/large-reorientation/0/zero',
		category: 'rdk-failed',
		distance: null,
		reached: false,
	},
	{
		id: 'test_mimic_gripper/large-reorientation/0/perturbed',
		category: 'rdk-failed',
		distance: null,
		reached: false,
	},
	{
		id: 'test_mimic_gripper/large-reorientation/1/zero',
		category: 'rdk-failed',
		distance: null,
		reached: false,
	},
	{
		id: 'test_mimic_gripper/large-reorientation/1/perturbed',
		category: 'rdk-failed',
		distance: null,
		reached: false,
	},
	{
		id: 'test_mimic_gripper/large-reorientation/2/zero',
		category: 'rdk-failed',
		distance: null,
		reached: false,
	},
	{
		id: 'test_mimic_gripper/large-reorientation/2/perturbed',
		category: 'rdk-failed',
		distance: null,
		reached: false,
	},
]
