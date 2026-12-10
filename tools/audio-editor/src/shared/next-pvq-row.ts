/**
 * Turns `row`, holding U(n - 1, k) for each k, into U(n, k) in place: U(n, k), the count of pulse
 * vectors of n dimensions and k pulses whose first pulse is positive, is
 * U(n - 1, k) + U(n, k - 1) + U(n - 1, k - 1), and U(n, 0) is 0.
 */
export function nextPvqRow(row: Float64Array): void {
	let diagonal = row[0] ?? 0;
	row[0] = 0;
	for (let k = 1; k < row.length; k++) {
		const above = row[k] ?? 0;
		row[k] = above + (row[k - 1] ?? 0) + diagonal;
		diagonal = above;
	}
}
