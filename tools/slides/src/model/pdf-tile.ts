import {
	concatTransformationMatrix,
	drawObject,
	PDFName,
	PDFOperator,
	PDFOperatorNames,
	type PDFRef,
	type PDFStream,
	popGraphicsState,
	pushGraphicsState,
	setFillingRgbColor,
	setGraphicsState,
} from "pdf-lib";
import { rgbOf } from "./colour-maths.ts";
import type { FillTile } from "./fill-tile.ts";
import type { Matrix } from "./matrix.ts";
import { pathOperators } from "./path-operators.ts";
import type { PdfResources } from "./pdf-resources.ts";

type TilePart = FillTile["parts"][number];

/** What draws a part of a tile, with the resources that takes by the name given. */
interface DrawnPart {
	readonly operators: readonly PDFOperator[];
	readonly images?: Readonly<Record<string, PDFRef>>;
	readonly states?: Readonly<Record<string, { readonly ca: number }>>;
}

async function drawPart(resources: PdfResources, part: TilePart, name: string): Promise<DrawnPart> {
	if ("path" in part) {
		const { hex, transparency } = part.colour;
		return {
			operators: [
				setGraphicsState(name),
				setFillingRgbColor(...rgbOf(hex)),
				...pathOperators(part.path),
				PDFOperator.of(PDFOperatorNames.FillNonZero),
			],
			states: { [name]: { ca: 1 - transparency / 100 } },
		};
	}
	const image = await resources.image(part.image);
	if (image === undefined) return { operators: [] };
	const { width, height } = part.size;
	return {
		operators: [
			pushGraphicsState(),
			concatTransformationMatrix(...part.place),
			concatTransformationMatrix(width, 0, 0, -height, 0, height),
			drawObject(name),
			popGraphicsState(),
		],
		images: { [name]: image.ref },
	};
}

/** The pattern that repeats a tile. `matrix` takes its first copy to its place on the page. */
export async function tilePattern(
	resources: PdfResources,
	{ width, height, parts }: FillTile,
	matrix: Matrix,
): Promise<PDFStream> {
	const drawn = await Promise.all(
		parts.map((part, index) => drawPart(resources, part, `Part${index}`)),
	);
	const operators = drawn.flatMap((part) => part.operators);
	return resources.document.context.contentStream(operators, {
		Type: PDFName.of("Pattern"),
		PatternType: 1,
		PaintType: 1,
		TilingType: 1,
		BBox: [0, 0, width, height],
		XStep: width,
		YStep: height,
		Matrix: [...matrix],
		Resources: {
			XObject: Object.assign({}, ...drawn.map(({ images }) => images)),
			ExtGState: Object.assign({}, ...drawn.map(({ states }) => states)),
		},
	});
}
