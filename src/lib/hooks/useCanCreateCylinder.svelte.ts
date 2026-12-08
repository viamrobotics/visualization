import { createRobotQuery, useRobotClient } from '@viamrobotics/svelte-sdk'

import { supportsCylinderConfig } from '#lib/cylinderServerSupport.js'
import { usePartID } from '#lib/hooks/usePartID.svelte.js'

/**
 * Whether the current part's viam-server can run a config with a solid cylinder in it. False
 * until `GetVersion` answers, and when it fails.
 *
 * Must be called during setup, inside the part ID provider.
 */
export const useCanCreateCylinder = (): { readonly current: boolean } => {
	const partID = usePartID()
	const client = useRobotClient(() => partID.current)

	// The server version is fixed for the life of the connection.
	const query = createRobotQuery(client, 'getVersion', {
		refetchInterval: false,
		staleTime: Number.POSITIVE_INFINITY,
	})

	return {
		get current() {
			const apiVersion = query.data?.apiVersion
			return apiVersion !== undefined && supportsCylinderConfig(apiVersion)
		},
	}
}
