import { describe, expect, it } from "vitest";
import {
	addSources,
	changePages,
	type DocumentPage,
	documentName,
	newKey,
	openDocument,
	pages,
	sources,
} from "./document.ts";

function page(label: string): DocumentPage {
	return { key: newKey("page"), label, source: "f1", index: 0, width: 10, height: 20, rotation: 0 };
}

describe("the open document", () => {
	it("replaces the document and its files when another is opened", () => {
		openDocument("alpha.pdf", [page("alpha.pdf page 1")]);
		addSources(new Map([["f1", new Uint8Array([1])]]));
		openDocument("beta.pdf", [page("beta.pdf page 1"), page("beta.pdf page 2")]);
		expect(documentName()).toBe("beta.pdf");
		expect(pages().map((item) => item.label)).toEqual(["beta.pdf page 1", "beta.pdf page 2"]);
		expect([...sources().keys()]).toEqual([]);
	});

	it("adds files and changes pages without touching the name", () => {
		openDocument("alpha.pdf", [page("alpha.pdf page 1")]);
		addSources(new Map([["f1", new Uint8Array([1])]]));
		addSources(new Map([["f2", new Uint8Array([2])]]));
		changePages([...pages(), page("alpha.pdf page 2")]);
		expect([...sources().keys()]).toEqual(["f1", "f2"]);
		expect(pages()).toHaveLength(2);
		expect(documentName()).toBe("alpha.pdf");
	});

	it("gives every page and file its own key", () => {
		expect(newKey("page")).not.toBe(newKey("page"));
	});
});
