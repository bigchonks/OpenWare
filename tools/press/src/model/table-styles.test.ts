import { expect, test } from "vitest";
import { readStyles } from "./styles.ts";
import { listedTableStyles, NO_STYLE, ownTableStyles, tableStyleName } from "./table-styles.ts";
import { element } from "./xml.ts";

const tableStyle = (id: string, name: string, more: Record<string, string> = {}) =>
	element("w:style", { "w:type": "table", "w:styleId": id, ...more }, [
		element("w:name", { "w:val": name }),
	]);

const styles = readStyles(
	element("w:styles", {}, [
		tableStyle("TableNormal", "Normal Table", { "w:default": "1" }),
		tableStyle("GridTable4-Accent1", "Grid Table 4 Accent 1"),
		tableStyle("Report", "Report Table", { "w:customStyle": "1" }),
	]),
);

test("Tells the user's own styles from the built-in ones", () => {
	expect(ownTableStyles(styles)).toEqual(["Report Table"]);
	expect(listedTableStyles(styles)).toContain("Report Table");
	expect(listedTableStyles(styles)).toContain("Grid Table 4 - Accent 1");
});

test("Names the style of a table, which has none where it tells none", () => {
	expect(tableStyleName(styles, "GridTable4-Accent1")).toBe("Grid Table 4 - Accent 1");
	expect(tableStyleName(styles, undefined)).toBe(NO_STYLE);
});
