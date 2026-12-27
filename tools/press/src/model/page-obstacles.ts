import type { Drawing } from "./drawing.ts";
import { type AnchorLine, floatingCorner } from "./float-position.ts";
import type { FloatingRows } from "./flow.ts";
import { isObstacle, type Obstacle, obstacleAt } from "./obstacle.ts";
import type { AnchoredDrawing, OpenDocument } from "./open-document.ts";
import type { SizingPage } from "./relative-size.ts";
import { sizedOnPage } from "./sized-on-page.ts";
import type { ParagraphBlock, TableBlock } from "./stories.ts";
import { tableCorner } from "./table-corner.ts";

/** An object that text goes round, on a page by its place from 0. */
interface PlacedObstacle {
	readonly page: number;
	readonly obstacle: Obstacle;
}

/** Where the objects and tables that text goes round stand. */
export type ObstaclePlaces = ReadonlyMap<AnchoredDrawing | TableBlock, PlacedObstacle>;

/** Where a paragraph starts, for the objects anchored to it. */
interface AnchorPlace {
	readonly page: number;
	readonly line: AnchorLine;
	readonly sizing: SizingPage;
	/** The floating tables that go with it. */
	readonly tables: readonly FloatingRows[];
}

/** How far a place may be from the one before and count as the same, in points. */
const STILL = 0.05;

function isSamePlace(one: PlacedObstacle, other: PlacedObstacle | undefined): boolean {
	if (other === undefined || one.page !== other.page) return false;
	const [from, to] = [one.obstacle, other.obstacle];
	return Math.abs(from.left - to.left) < STILL && Math.abs(from.top - to.top) < STILL;
}

/** A table as text goes round it, with its corner at a place on the page. */
function tableObstacle(
	{ float, frame, height }: FloatingRows,
	{ left, top }: { readonly left: number; readonly top: number },
): Obstacle {
	return {
		...{ wrapping: "square", sides: "both", distances: float.distances, outline: undefined },
		...{ left, top, right: left + frame.width, bottom: top + height },
	};
}

/**
 * The objects that the text of a document's pages goes round. Text is placed from the start of the
 * document on, so an object whose anchor is still to come stands where it did the last time.
 */
export class PageObstacles {
	/** Whether the document has any. */
	readonly hasAny: boolean;
	private readonly before: ObstaclePlaces;
	private readonly found = new Map<AnchoredDrawing | TableBlock, PlacedObstacle>();
	private readonly byParagraph: ReadonlyMap<ParagraphBlock, readonly AnchoredDrawing[]>;

	/** `hasTables` tells whether text goes round any table. */
	constructor(
		{ drawings }: Pick<OpenDocument, "drawings">,
		hasTables: boolean,
		before: ObstaclePlaces,
	) {
		const obstacles = drawings.filter(({ drawing }: { drawing: Drawing }) => isObstacle(drawing));
		this.hasAny = hasTables || obstacles.length > 0;
		this.before = before;
		this.byParagraph = Map.groupBy(obstacles, ({ paragraph }) => paragraph);
	}

	/** Notes where a paragraph starts, which the objects and tables anchored to it go with. */
	anchor(paragraph: ParagraphBlock, { page, line, sizing, tables }: AnchorPlace): void {
		for (const floating of tables) {
			const obstacle = tableObstacle(floating, tableCorner(floating, sizing, line));
			this.found.set(floating.table, { page, obstacle });
		}
		for (const anchored of this.byParagraph.get(paragraph) ?? []) {
			const drawing = sizedOnPage(anchored.drawing, sizing);
			const obstacle = obstacleAt(drawing, floatingCorner(drawing, sizing, line));
			this.found.set(anchored, { page, obstacle });
		}
	}

	/** The objects that text goes round on a page. */
	on(page: number): Obstacle[] {
		const coming = [...this.before].filter(([anchored]) => !this.found.has(anchored));
		return [...this.found, ...coming].flatMap(([, placed]) =>
			placed.page === page ? [placed.obstacle] : [],
		);
	}

	/** Where they stand now that all of the text is placed. */
	get places(): ObstaclePlaces {
		return this.found;
	}

	/** Whether all of them stand where the text was placed for. */
	get isSettled(): boolean {
		if (this.before.size !== this.found.size) return false;
		return [...this.found].every(([anchored, placed]) =>
			isSamePlace(placed, this.before.get(anchored)),
		);
	}
}
