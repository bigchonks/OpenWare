/** The sizing handles clockwise from the top-left corner, each with the sides of the frame it is on. */
export const HANDLES = [
	{ name: "top-left", side: { x: -1, y: -1 } },
	{ name: "top", side: { x: 0, y: -1 } },
	{ name: "top-right", side: { x: 1, y: -1 } },
	{ name: "right", side: { x: 1, y: 0 } },
	{ name: "bottom-right", side: { x: 1, y: 1 } },
	{ name: "bottom", side: { x: 0, y: 1 } },
	{ name: "bottom-left", side: { x: -1, y: 1 } },
	{ name: "left", side: { x: -1, y: 0 } },
] as const;
