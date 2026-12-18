const PLAN_TIME_FORMAT: Intl.DateTimeFormatOptions = {
	month: 'short',
	day: 'numeric',
	hour: 'numeric',
	minute: '2-digit',
	second: '2-digit',
}

/** For example `Dec 16, 4:12:05 PM`. Seconds tell apart plans captured in quick succession. */
export function formatPlanTime(date: Date): string {
	return date.toLocaleString(undefined, PLAN_TIME_FORMAT)
}
