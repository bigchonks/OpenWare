import { expect, test } from "vitest";
import { damagedLimit, takesDamagedFiles } from "../../harness/damaged.ts";

// Damaged files that stop the toolkit (tests/harness/damaged.ts).

test(
	"pdf.bookmarks.bug-endless-bookmarks",
	{ timeout: damagedLimit(1) },
	takesDamagedFiles({ command: "open" }, "alpha.pdf", (pdf) => {
		// Object 12 is the first bookmark, and 16 the one after it.
		const text = Buffer.from(pdf).toString("latin1");
		const looped = text.replace("/Next 16 0 R", "/Next 12 0 R");
		expect(looped, "alpha.pdf has the bookmark to change").not.toBe(text);
		const bytes = new Uint8Array(Buffer.from(looped, "latin1"));
		return [{ how: "with a bookmark that follows itself", bytes }];
	}),
);

test(
	"pdf.images.bug-cut-png",
	{ timeout: damagedLimit(1) },
	takesDamagedFiles({ command: "file.add-images" }, "photo.png", (png) => [
		{ how: "cut to 60 bytes", bytes: png.slice(0, 60) },
	]),
);
