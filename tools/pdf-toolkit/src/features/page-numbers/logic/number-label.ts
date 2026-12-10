/** The text stamped on a page: its position among `total` pages. */
export function numberLabel(position: number, total: number): string {
	return `Page ${position} of ${total}`;
}
