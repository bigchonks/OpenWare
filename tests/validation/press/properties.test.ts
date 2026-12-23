import { expect, test } from "vitest";
import type { PressStatistics } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	dialogSettings,
	makeLine,
	openFile,
	type Press,
	random,
	readDocx,
	saveDocx,
	textsIn,
} from "./support.ts";
import { madeWords, makeExtra } from "./support-files.ts";

const statistics = async (tool: Press) => (await tool.run("file.statistics")) as PressStatistics;

test("press.properties.set", async () => {
	const values = random("press.properties.set");
	const line = makeLine(values);
	const [title = "", subject = "", author = "", tag = "", ...rest] = madeWords(values, 8);
	const [other = "", category = "", comments = "", status = ""] = rest;
	const tags = `${tag.toLowerCase()}; ${other.toLowerCase()}`;
	const properties = { title, subject, author, tags, category, comments, status };
	const tool = await openFile(line.file);
	await tool.run("file.properties", properties);
	const docx = await saveDocx(tool);
	expect(docx.properties).toMatchObject({
		"dc:title": title,
		"dc:subject": subject,
		"dc:creator": author,
		"cp:keywords": tags,
		"cp:category": category,
		"dc:description": comments,
		"cp:contentStatus": status,
	});
	expect(textsIn(docx)).toEqual([line.paragraph(1).text]);
});

test("press.properties.company", async () => {
	const values = random("press.properties.company");
	const line = makeLine(values);
	const [name = "", manager = ""] = madeWords(values, 2);
	const company = `${name} Ltd`;
	const tool = await openFile(line.file);
	await tool.run("file.properties", { company, manager });
	const saved = await tool.save();
	expect(readDocx(saved).properties).toMatchObject({ Company: company, Manager: manager });
	const again = await openFile(saved);
	expect(await dialogSettings(again, "file.properties")).toMatchObject({ company, manager });
});

test("press.properties.counts", async () => {
	const line = makeLine(random("press.properties.counts"));
	const { text } = line.paragraph(1);
	const counts = {
		...{ pages: 1, words: 7, paragraphs: 1 },
		characters: text.replaceAll(" ", "").length,
		charactersWithSpaces: text.length,
	};
	const tool = await openFile(line.file);
	expect(await statistics(tool)).toMatchObject(counts);
	const { properties } = await saveDocx(tool);
	expect(properties).toMatchObject({
		...{ Pages: "1", Words: "7", Paragraphs: "1" },
		Characters: String(counts.characters),
		CharactersWithSpaces: String(counts.charactersWithSpaces),
	});
});

test("press.properties.new", async () => {
	const extra = makeExtra(random("press.properties.new"));
	const tool = await openFile(extra.file);
	const { title, author } = extra;
	expect(await dialogSettings(tool, "file.properties")).toMatchObject({ title, author });
	await tool.run("file.new");
	expect((await dialogSettings(tool, "file.properties")).title).toBe("");
	expect((await statistics(tool)).editingMinutes).toBe(0);
});
