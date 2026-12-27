/** The width and height between the margins of a page, or of what goes there, in points. */
export interface Room {
	readonly width: number;
	readonly height: number;
}

/** The size of a picture behind the text: as wide as the room, or a percentage of its own, no side longer than `longest`. */
export function pictureSize(
	natural: Room,
	{ scale, room, longest }: { scale: string; room: Room; longest: number },
): Room {
	const wanted = scale === "Auto" ? room.width / natural.width : Number.parseFloat(scale) / 100;
	const share = Math.min(wanted, longest / natural.width, longest / natural.height);
	return { width: natural.width * share, height: natural.height * share };
}
