import { expect, test } from "vitest";
import {
	emptyToolkit,
	makeDocument,
	openDocument,
	outline,
	random,
	savePdf,
	word,
} from "./support.ts";

test("pdf.bookmarks.view", async () => {
	const document = makeDocument(random("pdf.bookmarks.view"));
	const tool = await emptyToolkit();
	await tool.open([document.file]);
	expect(tool.state().bookmarks).toEqual(document.bookmarks);
});

test("pdf.bookmarks.go-to", async () => {
	const values = random("pdf.bookmarks.go-to");
	const document = makeDocument(values);
	const chosen = values.int(1, document.pages);
	const tool = await openDocument(document);
	await tool.run("bookmarks.go-to", { bookmark: chosen });
	expect(tool.state().selected).toEqual([chosen]);
});

test("pdf.bookmarks.add", async () => {
	const values = random("pdf.bookmarks.add");
	const document = makeDocument(values);
	const page = values.int(1, document.pages);
	const title = word(values, [document.word]);
	const tool = await openDocument(document);
	await tool.run("pages.select", { position: page });
	await tool.run("bookmarks.add");
	await tool.run("bookmarks.rename", { title });
	const expected = document.bookmarks.map((mark, index) => ({ title: mark, page: index + 1 }));
	expected.splice(page, 0, { title, page });
	expect(outline(await savePdf(tool))).toEqual(expected);
});

test("pdf.bookmarks.rename", async () => {
	const values = random("pdf.bookmarks.rename");
	const document = makeDocument(values);
	const chosen = values.int(1, document.pages);
	const title = word(values, [document.word]);
	const tool = await openDocument(document);
	await tool.run("bookmarks.go-to", { bookmark: chosen });
	await tool.run("bookmarks.rename", { title });
	expect(outline(await savePdf(tool))).toEqual(
		document.bookmarks.map((mark, index) => ({
			title: index + 1 === chosen ? title : mark,
			page: index + 1,
		})),
	);
});

test("pdf.bookmarks.delete", async () => {
	const values = random("pdf.bookmarks.delete");
	const document = makeDocument(values);
	const chosen = values.int(1, document.pages);
	const tool = await openDocument(document);
	await tool.run("bookmarks.go-to", { bookmark: chosen });
	await tool.run("bookmarks.delete");
	const kept = document.bookmarks
		.map((title, index) => ({ title, page: index + 1 }))
		.filter(({ page }) => page !== chosen);
	expect(tool.state().bookmarks).toEqual(kept.map(({ title }) => title));
	expect(outline(await savePdf(tool))).toEqual(kept);
});
