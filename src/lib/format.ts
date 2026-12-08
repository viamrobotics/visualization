export const formatNumeric = (value?: number, decimals = 2) => {
	if (value === undefined) {
		return '––'
	}

	if (Number.isNaN(value)) {
		return 'NaN'
	}

	if (value === Infinity) {
		return '+∞'
	}

	if (value === Number.NEGATIVE_INFINITY) {
		return '-∞'
	}

	return value.toFixed(decimals)
}
