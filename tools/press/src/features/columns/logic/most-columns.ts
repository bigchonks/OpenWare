/** The most columns, one at least, that leave each of them `least` wide in `room` with a space between them. */
export function mostColumns(spacing: number, room: number, least: number): number {
	return Math.max(1, Math.floor((room + spacing) / (least + spacing)));
}
