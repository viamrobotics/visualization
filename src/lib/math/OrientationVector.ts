import { Euler, MathUtils, Quaternion, Vector3 } from 'three'

export const EPSILON = 0.0001

const xAxis = new Quaternion(-1, 0, 0, 0)
const zAxis = new Quaternion(0, 0, +1, 0)

const quatA = new Quaternion()
const quatB = new Quaternion()
const quatC = new Quaternion()
const quatD = new Quaternion()
const quatE = new Quaternion()

type OrientationVectorLike = OrientationVector | { x: number; y: number; z: number; th: number }

/**
 * Whether a vector, once normalized, lies within `EPSILON` of ±Z. Inside this radius rdk measures
 * theta as if the longitude were zero, so encoder and decoder must make the same call.
 */
const isInPoleRadius = (x: number, y: number, z: number): boolean =>
	1 - Math.abs(z / Math.hypot(x, y, z)) <= EPSILON

/**
 * Below this, a theta is float noise from the conversion, such as 1.9e-17 for (1, 1, 1), and reads
 * as exactly 0, as rdk's `QuatToOV` snaps it.
 */
const THETA_NOISE_RADIANS = 1e-15

/**
 * `math.Remainder` from Go: the signed remainder whose magnitude is at most half the divisor. A
 * quotient exactly halfway rounds to even, as Go's does, so a theta of exactly π keeps its sign.
 */
const remainder = (dividend: number, divisor: number): number => {
	const quotient = dividend / divisor
	const isHalfway = Math.abs(quotient % 1) === 0.5
	return dividend - divisor * (isHalfway ? 2 * Math.round(quotient / 2) : Math.round(quotient))
}

/**
 * Viam’s orientation vector is a method for describing the orientation of an object in 3D space.
 * It is part of a Pose which also includes the position in 3D space.
 *
 * The vector extends from the center of the object to another point in the reference frame. This defines the direction something is pointing in.
 *
 * @see https://docs.viam.com/internals/orientation-vector/
 * @see https://github.com/viamrobotics/rdk/blob/main/spatialmath/orientationVector.go
 * @see https://github.com/viamrobotics/rust-utils/blob/main/src/spatialmath/utils.rs
 */
export class OrientationVector {
	readonly isOrientationVector = true

	#units: 'degrees' | 'radians' = 'radians'
	#vec = new Vector3()
	#th = 0

	#onChangeCallback: (() => void) | undefined

	autoNormalize = true

	constructor(x = 0, y = 0, z = 1, th = 0) {
		this.#vec.set(x, y, z)

		if (this.autoNormalize) {
			this.#normalize()
		}

		this.#th = th
	}

	/**
	 * Scales the vector to unit length, reading zero length as unset and
	 * substituting +Z — what rdk's `OrientationVector.Normalize` does.
	 */
	#normalize() {
		// A protobuf pose carrying only a position decodes to an all-zero vector,
		// which is identity to rdk but `acos(0)` — a quarter turn — to us.
		if (this.#vec.lengthSq() === 0) {
			this.#vec.set(0, 0, 1)
			return
		}

		this.#vec.normalize()
	}

	get units(): 'degrees' | 'radians' {
		return this.#units
	}

	get x(): number {
		return this.#vec.x
	}

	set x(value: number) {
		this.#vec.setX(value)

		if (this.autoNormalize) {
			this.#normalize()
		}

		this.#onChangeCallback?.()
	}

	get y(): number {
		return this.#vec.y
	}

	set y(value: number) {
		this.#vec.setY(value)

		if (this.autoNormalize) {
			this.#normalize()
		}

		this.#onChangeCallback?.()
	}

	/**
	 * The vector's z component.
	 * @default 1
	 */
	get z() {
		return this.#vec.z
	}

	set z(value: number) {
		this.#vec.setZ(value)

		if (this.autoNormalize) {
			this.#normalize()
		}

		this.#onChangeCallback?.()
	}

	/** Rotation about the vector, in the current `units`, radians unless `setUnits('degrees')` was called. */
	get th() {
		if (this.#units === 'degrees') {
			return MathUtils.radToDeg(this.#th)
		}
		return this.#th
	}

	set th(value: number) {
		this.#th = this.#units === 'degrees' ? MathUtils.degToRad(value) : value
		this.#onChangeCallback?.()
	}

	get w() {
		return this.th
	}

	set w(value: number) {
		this.th = value
	}

	_onChange(callback: () => void) {
		this.#onChangeCallback = callback
		return this
	}

	set(x = 0, y = 0, z = 0, th = 0): this {
		this.#vec.set(x, y, z)

		if (this.autoNormalize) {
			this.#normalize()
		}

		this.th = th

		this.#onChangeCallback?.()

		return this
	}

	setUnits(units: 'degrees' | 'radians'): this {
		this.#units = units

		return this
	}

	length(): number {
		return this.#vec.length()
	}

	normalize() {
		this.#normalize()
		return this
	}

	copy(ov: OrientationVectorLike): this {
		this.#vec.set(ov.x, ov.y, ov.z)

		if (this.autoNormalize) {
			this.#normalize()
		}

		this.th = ov.th

		this.#onChangeCallback?.()

		return this
	}

	equals(orientationVector: OrientationVectorLike) {
		return (
			this.x === orientationVector.x &&
			this.y === orientationVector.y &&
			this.z === orientationVector.z &&
			this.th === orientationVector.th
		)
	}

	fromArray(array: number[], offset = 0) {
		this.#vec.set(array[offset] ?? 0, array[offset + 1] ?? 0, array[offset + 2] ?? 0)
		this.th = array[offset + 3] ?? 0

		this.#onChangeCallback?.()

		return this
	}

	toArray(array: number[] = [], offset = 0) {
		array[offset] = this.x
		array[offset + 1] = this.y
		array[offset + 2] = this.z
		array[offset + 3] = this.th

		return array
	}

	toJson() {
		return this.toArray()
	}

	setFromQuaternion(quaternion: Quaternion): this {
		// Get the transform of our +Z point
		const conj = quatA.copy(quaternion).conjugate()
		const newZ = quatC.multiplyQuaternions(quaternion, zAxis).multiply(conj)

		// Solve q = Rz(lon) Ry(lat) Rz(twist) directly, the exact inverse of toQuaternion.
		// Mirrors QuatToOV in rdk spatialmath/quaternion.go, as of rdk#6880.
		const lon = Math.atan2(newZ.y, newZ.x)
		const lat = Math.atan2(Math.hypot(newZ.x, newZ.y), newZ.z)
		const inverseLonLat = quatD
			.set(0, 0, Math.sin(lon / 2), Math.cos(lon / 2))
			.multiply(quatE.set(0, Math.sin(lat / 2), 0, Math.cos(lat / 2)))
			.conjugate()
		const twist = inverseLonLat.multiply(quaternion)
		const twistTheta = 2 * Math.atan2(twist.z, twist.w)

		let th = remainder(twistTheta, 2 * Math.PI)
		if (isInPoleRadius(newZ.x, newZ.y, newZ.z)) {
			// Pointing along Z: theta comes from the local-x, global-z, origin plane instead, which is exact only on the
			// pole itself. The twist corrects it off the pole, keeping the choice between -π and π made here.
			const newX = quatB.multiplyQuaternions(quaternion, xAxis).multiply(conj)
			th = newZ.z < 0 ? -Math.atan2(newX.y, newX.x) : -Math.atan2(newX.y, -newX.x)
			th += remainder(twistTheta + (newZ.z > 0 ? lon : -lon) - th, 2 * Math.PI)
		}

		if (Math.abs(th) < THETA_NOISE_RADIANS) th = 0

		this.set(newZ.x, newZ.y, newZ.z, th)

		this.#onChangeCallback?.()

		return this
	}

	toQuaternion(dest: Quaternion): Quaternion {
		// atan2 rather than acos(z) keeps full precision near the poles. Mirrors OrientationVector.Quaternion in
		// rdk spatialmath/orientationVector.go, as of rdk#6880.
		const lat = Math.atan2(Math.hypot(this.x, this.y), this.z)
		const lon = Math.atan2(this.y, this.x)

		// Near a pole theta is measured as if lon were 0 (see setFromQuaternion). Rz(lon) Ry(lat) Rz(theta ∓ lon)
		// keeps that meaning while still pointing along x/y. Mirrors rdk#6630.
		// The stored radians, not the `th` getter, which reads in degrees after `setUnits('degrees')`.
		let th = this.#th
		if (isInPoleRadius(this.x, this.y, this.z)) {
			th += this.z > 0 ? -lon : lon
		}

		const s0 = Math.sin(lon / 2)
		const c0 = Math.cos(lon / 2)
		const s1 = Math.sin(lat / 2)
		const c1 = Math.cos(lat / 2)
		const s2 = Math.sin(th / 2)
		const c2 = Math.cos(th / 2)

		return dest.set(
			c0 * s1 * s2 - s0 * s1 * c2,
			c0 * s1 * c2 + s0 * s1 * s2,
			s0 * c1 * c2 + c0 * c1 * s2,
			c0 * c1 * c2 - s0 * c1 * s2
		)
	}

	toEuler(dest: Euler) {
		return dest.setFromQuaternion(this.toQuaternion(quatA), 'ZYX')
	}
}
