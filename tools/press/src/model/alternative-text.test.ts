import { expect, test } from "vitest";
import {
	alternativeText,
	isDecorative,
	withAlternativeText,
	withDecorative,
} from "./alternative-text.ts";
import { element, findChild } from "./xml.ts";

const other = element("a:ext", { uri: "{OTHER}" });
const link = element("a:hlinkClick", { "r:id": "rId1" });

test("A description is set and an empty one is taken off", () => {
	const names = element("wp:docPr", { id: 1, name: "Oval 1" });
	const described = withAlternativeText(names, "A circle");
	expect(alternativeText(described)).toBe("A circle");
	expect(withAlternativeText(described, "")).toEqual(names);
});

test("The mark of a decorative object comes and goes beside what else its names hold", () => {
	const names = element("wp:docPr", {}, [link, element("a:extLst", {}, [other])]);
	const marked = withDecorative(names, true);
	expect(isDecorative(names)).toBe(false);
	expect(isDecorative(marked)).toBe(true);
	expect(findChild(marked, "a:extLst")?.children).toHaveLength(2);
	expect(withDecorative(marked, true)).toEqual(marked);
	expect(withDecorative(marked, false)).toEqual(names);
});

test("An object whose mark is off is not decorative, and keeps no empty list", () => {
	const mark = element("adec:decorative", { val: 0 });
	const list = element("a:extLst", {}, [element("a:ext", {}, [mark])]);
	const names = element("wp:docPr", {}, [link, list]);
	expect(isDecorative(names)).toBe(false);
	expect(withDecorative(names, false).children).toEqual([link]);
});
