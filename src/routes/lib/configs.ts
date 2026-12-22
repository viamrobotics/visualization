import type { ConnectionConfig } from './connectionConfig'

const parseConfigs = () => {
	const rawRobots = import.meta.env.VITE_CONFIGS
	return JSON.parse(rawRobots ?? '{}')
}

export const envDialConfigs: Record<string, ConnectionConfig> = parseConfigs()

export const envConfigs = Object.values(envDialConfigs)
