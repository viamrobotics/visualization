import { isVersionAtLeast } from '#lib/isVersionAtLeast.js'

/**
 * The `go.viam.com/api` release that added `common.v1.Cylinder`. rdk adopted it in v1.18.0 in the
 * same change that stopped `Cylinder.ToProtobuf` panicking, so it marks a server that can serve a
 * cylinder from its config. `apiVersion` is read over `version` because a dev build of rdk reports
 * `dev-<hash>` as its version.
 */
const CYLINDER_API_VERSION = 'v0.1.609'

/** Why a new cylinder cannot be created, shown wherever one is refused. */
export const CYLINDER_UNAVAILABLE_MESSAGE = 'Cylinders need viam-server v1.18 or newer.'

/**
 * Whether a viam-server reporting `apiVersion` from `GetVersion` can run a config with a solid
 * cylinder in it. An older one accepts the config, then panics serving it.
 */
export const supportsCylinderConfig = (apiVersion: string): boolean =>
	isVersionAtLeast(apiVersion, CYLINDER_API_VERSION)
