import { MachineConnectionEvent } from '@viamrobotics/sdk'
import { useConnectionStatus } from '@viamrobotics/svelte-sdk'

import { RefetchRates } from '#lib/components/overlay/refetchRates.js'

import { RefreshRates, useSettings } from './useSettings.svelte'

/**
 * The query options every read that poses a live frame shares: `getPose` and the arm and gantry
 * input reads. They poll at the **Poses** refresh rate, only while the part is connected.
 */
export const usePoseRefetchOptions = (partID: () => string) => {
	const settings = useSettings()
	const connectionStatus = useConnectionStatus(partID)

	const isConnected = $derived(connectionStatus.current === MachineConnectionEvent.CONNECTED)
	const interval = $derived(settings.current.refreshRates[RefreshRates.poses])

	const options = $derived({
		enabled: partID() !== '' && interval !== RefetchRates.OFF && isConnected,
		// The chosen refresh rate is the only thing that polls a pose. Focus is not:
		// `Manual` leaves these queries enabled with no interval, so refetching on
		// focus would fire one request per frame in the scene.
		refetchOnWindowFocus: false,
		refetchInterval: interval === RefetchRates.MANUAL ? (false as const) : interval,
	})

	return {
		get isConnected() {
			return isConnected
		},
		get interval() {
			return interval
		},
		get options() {
			return options
		},
	}
}
