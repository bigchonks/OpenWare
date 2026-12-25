import type { Border } from "./border.ts";
import type { Area, Corner } from "./pdf-canvas.ts";
import type { Surface } from "./pdf-pen.ts";

/** The lengths of the dashes and gaps of a line that is not solid, in its widths. */
const DASHES: Readonly<Record<string, readonly number[]>> = {
	dotted: [1, 1],
	dashed: [3, 2],
	dashSmallGap: [3, 1],
	dotDash: [3, 2, 1, 2],
	dotDotDash: [3, 2, 1, 2, 1, 2],
};

/** The lines at the four sides of a cell or a paragraph. */
type Borders = Readonly<Record<"top" | "bottom" | "left" | "right", Border | null>>;

function drawBorder(canvas: Surface, from: Corner, to: Corner, border: Border): void {
	const paint = { hex: border.colour };
	if (border.style !== "double") {
		const dashes = (DASHES[border.style] ?? []).map((length) => length * border.width);
		canvas.line(from, to, { paint, width: border.width, dashes });
		return;
	}
	const width = border.width / 3;
	const isLevel = from.top === to.top;
	for (const by of [-width, width]) {
		const moved = ({ left, top }: Corner) =>
			isLevel ? { left, top: top + by } : { left: left + by, top };
		canvas.line(moved(from), moved(to), { paint, width });
	}
}

/** Draws the lines at the sides of an area, the middle of each on its edge, that reach to the outside of the others. */
export function drawBorders(canvas: Surface, area: Area, borders: Borders): void {
	const half = (border: Border | null) => (border?.width ?? 0) / 2;
	const { left, top } = area;
	const [right, bottom] = [left + area.width, top + area.height];
	const across = [left - half(borders.left), right + half(borders.right)] as const;
	const down = [top - half(borders.top), bottom + half(borders.bottom)] as const;
	const level = (at: number, border: Border | null) => {
		if (border === null) return;
		drawBorder(canvas, { left: across[0], top: at }, { left: across[1], top: at }, border);
	};
	const upright = (at: number, border: Border | null) => {
		if (border === null) return;
		drawBorder(canvas, { left: at, top: down[0] }, { left: at, top: down[1] }, border);
	};
	level(top, borders.top);
	level(bottom, borders.bottom);
	upright(left, borders.left);
	upright(right, borders.right);
}
