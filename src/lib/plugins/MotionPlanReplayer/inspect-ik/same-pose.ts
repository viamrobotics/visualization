/**
 * How close two joint values must be to count as the same pose: radians for a revolute joint, about
 * half a degree, and millimeters for a prismatic one. Inspection re-solves IK, and seeds that
 * converge on one pose land close to each other rather than equal.
 */
export const SAME_POSE_TOLERANCE = 0.01
