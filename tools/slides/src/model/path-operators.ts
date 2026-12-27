import { appendBezierCurve, closePath, lineTo, moveTo, type PDFOperator } from "pdf-lib";
import type { OutlinePath } from "./outline-path.ts";

/** What traces a path in a PDF, for what follows to fill, stroke or clip to. */
export function pathOperators(path: OutlinePath): PDFOperator[] {
	return path.map(({ command, points }) => {
		const [[x1, y1] = [0, 0], [x2, y2] = [0, 0], [x3, y3] = [0, 0]] = points;
		if (command === "M") return moveTo(x1, y1);
		if (command === "L") return lineTo(x1, y1);
		if (command === "C") return appendBezierCurve(x1, y1, x2, y2, x3, y3);
		return closePath();
	});
}
