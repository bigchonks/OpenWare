// @vitest-environment node
import { expect, it } from "vitest";
import { addSlide } from "./add-slide.ts";
import { copySlides } from "./copy-slides.ts";
import { newPresentationPackage } from "./new-presentation.ts";
import { contentTypeOf, relatedPart, relateParts, withContentType, withPart } from "./package.ts";
import { mainPart, readPresentation } from "./presentation.ts";
import { removeSlides } from "./remove-slides.ts";
import { slideEntries } from "./slide-list.ts";
import { element, findChild } from "./xml.ts";

const NOTES = "ppt/notesSlides/notesSlide1.xml";

/** Two slides: the first with notes, the second with a link to the first. */
function linkedPackage() {
	const start = newPresentationPackage();
	const layout = readPresentation(start).masters[0]?.layouts[6];
	if (layout === undefined) throw new Error("There is no Blank layout");
	const first = addSlide(start, layout, 0);
	const second = addSlide(first.pack, layout, 1);
	let pack = withPart(second.pack, NOTES, element("p:notes"));
	pack = withContentType(pack, NOTES, "notes");
	pack = relateParts(pack, first.path, "notesSlide", NOTES).pack;
	pack = relateParts(pack, NOTES, "slide", first.path).pack;
	const link = relateParts(pack, second.path, "slide", first.path);
	const linked = element("p:sld", {}, [element("a:hlinkClick", { "r:id": link.id })]);
	return {
		pack: withPart(link.pack, second.path, linked),
		first: first.path,
		second: second.path,
	};
}

it("removes a slide with its notes and the links to it", () => {
	const { pack, first, second } = linkedPackage();
	const left = removeSlides(pack, new Set([first]));
	expect(slideEntries(left).map((each) => each.path)).toEqual([second]);
	expect([left.parts.has(first), left.parts.has(NOTES)]).toEqual([false, false]);
	expect(contentTypeOf(left, NOTES)).toBe("application/xml");
	expect(relatedPart(left, second, "slide")).toBeUndefined();
	const root = left.parts.get(second);
	expect(root instanceof Uint8Array || findChild(root, "a:hlinkClick")).toBeUndefined();
	expect(left.parts.has(mainPart(left))).toBe(true);
});

it("gives a copied slide its own notes, which lead back to the copy", () => {
	const { pack, first } = linkedPackage();
	const copied = copySlides(pack, [first], 1);
	const [copy = ""] = copied.paths;
	const notes = relatedPart(copied.pack, copy, "notesSlide") ?? "";
	expect(notes).toMatch(/^ppt\/notesSlides\/notesSlide\d+\.xml$/);
	expect(notes).not.toBe(NOTES);
	expect(relatedPart(copied.pack, notes, "slide")).toBe(copy);
	expect(contentTypeOf(copied.pack, notes)).toBe("notes");
	expect(relatedPart(copied.pack, copy, "slideLayout")).toBe(
		relatedPart(pack, first, "slideLayout"),
	);
});
