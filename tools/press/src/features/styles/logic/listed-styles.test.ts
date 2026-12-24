import { expect, test } from "vitest";
import { listedStyles } from "./listed-styles.ts";

const style = (name: string, priority: number, more = {}) => ({
	...{ name, priority, type: "paragraph", link: undefined, shown: "always" as const },
	...more,
});

const STYLES = [
	style("Quote", 29),
	style("Heading 10", 9),
	style("Heading 4", 9),
	style("Heading 3", 9),
	style("Heading 2", 9),
	style("Normal", 0),
	style("Caption", 35, { shown: "once used" }),
	style("Secret", 1, { shown: "never" }),
	style("Heading 2 Char", 9, { type: "character", link: "Heading2" }),
];

const namesWith = (...used: string[]) =>
	listedStyles(STYLES, new Set(used)).map(({ name }) => name);

test("Styles stand by their priority, then by their name with its number", () => {
	expect(namesWith()).toEqual(["Normal", "Heading 2", "Heading 10", "Quote"]);
});

test("A deeper heading joins once the one above it is used, and other styles once they are", () => {
	expect(namesWith("Heading 2", "Caption", "Secret")).toEqual([
		...["Normal", "Heading 2", "Heading 3", "Heading 10", "Quote", "Caption"],
	]);
	expect(namesWith("Heading 4")).toContain("Heading 4");
	expect(namesWith("Heading 4")).not.toContain("Heading 3");
});
