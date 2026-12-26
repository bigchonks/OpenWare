import { expect, test } from "vitest";
import { listedStyles } from "./listed-styles.ts";

const style = (name: string, priority: number, more = {}) => ({
	...{ name, priority, type: "paragraph", link: undefined, shown: "always" as const },
	...{ font: "Inter", base: "Normal", ...more },
});

const STYLES = [
	style("Quote", 29, { font: "Carlito" }),
	style("Heading 10", 9),
	style("Heading 4", 9),
	style("Heading 3", 9),
	style("Heading 2", 9),
	style("Normal", 0, { base: "" }),
	style("Strong", 22, { type: "character", base: "Default Paragraph Font" }),
	style("Caption", 35, { shown: "once used" }),
	style("Secret", 1, { shown: "never" }),
	style("Heading 2 Char", 9, { type: "character", link: "Heading2" }),
];

const USUAL = { show: "Recommended", sort: "As Recommended", showNextHeading: true } as const;

const namesWith = (used: readonly string[], listing = {}) => {
	const source = {
		used: new Set(used),
		held: new Set(["Normal", "Secret", "Heading 2 Char"]),
		fontOf: ({ font }: (typeof STYLES)[number]) => font,
		baseOf: ({ base }: (typeof STYLES)[number]) => base,
	};
	return listedStyles(STYLES, source, { ...USUAL, ...listing }).map(({ name }) => name);
};

test("Styles stand by their priority, then by their name with its number", () => {
	expect(namesWith([])).toEqual(["Normal", "Heading 2", "Heading 10", "Strong", "Quote"]);
});

test("A deeper heading joins once the one above it is used, and other styles once they are", () => {
	expect(namesWith(["Heading 2", "Caption", "Secret"])).toEqual([
		...["Normal", "Heading 2", "Heading 3", "Heading 10", "Strong", "Quote", "Caption"],
	]);
	expect(namesWith(["Heading 4"])).toContain("Heading 4");
	expect(namesWith(["Heading 4"])).not.toContain("Heading 3");
	expect(namesWith(["Heading 2"], { showNextHeading: false })).not.toContain("Heading 3");
});

test("Lists show the styles in use, those of the document or all but the twins of linked ones", () => {
	expect(namesWith(["Heading 2", "Secret"], { show: "In use" })).toEqual(["Secret", "Heading 2"]);
	expect(namesWith([], { show: "In current document" })).toEqual(["Normal", "Secret"]);
	expect(namesWith([], { show: "All styles" })).toHaveLength(STYLES.length - 1);
});

test("Styles stand in the order chosen, those that it takes for equal by their names", () => {
	expect(namesWith([], { sort: "Alphabetical" })).toEqual([
		...["Heading 2", "Heading 10", "Normal", "Quote", "Strong"],
	]);
	expect(namesWith([], { sort: "Font" })[0]).toBe("Quote");
	expect(namesWith([], { sort: "Based on" }).slice(0, 2)).toEqual(["Normal", "Strong"]);
	expect(namesWith([], { sort: "By type" }).at(-1)).toBe("Strong");
});
