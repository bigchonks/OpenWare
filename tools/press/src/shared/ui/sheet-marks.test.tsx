import { render } from "@solidjs/testing-library";
import { expect, test } from "vitest";
import { SheetMarks } from "./sheet-marks.tsx";

test("A path inside another is a hole in the preview, as it is in print", () => {
	const path = "M0 0L9 0L9 9L0 9ZM3 3L6 3L6 6L3 6Z";
	const { container } = render(() => (
		<svg aria-hidden="true">
			<SheetMarks marks={[{ kind: "path", path, fill: { hex: "#112233" }, outline: undefined }]} />
		</svg>
	));
	expect(container.querySelector("path")?.getAttribute("fill-rule")).toBe("evenodd");
});
