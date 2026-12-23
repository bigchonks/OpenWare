import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	find,
	isOn,
	newDocument,
	openFile,
	openFixture,
	type Press,
	paragraphAt,
	place,
	random,
	runsBetween,
	saveDocx,
	selectText,
	textAt,
} from "./support.ts";
import { flagged, misspelling, realLine, replaceAll, suggestionsAt } from "./support-review.ts";

// The spellings and the languages' answers below are checked against the platform's dictionaries.

/** British spellings that American English does not have, with its own, which it suggests however busy the machine is. */
const AMERICAN: readonly (readonly [british: string, american: string])[] = [
	["sulphur", "sulfur"],
	["sulphate", "sulfate"],
	["sulphide", "sulfide"],
	["sulphuric", "sulfuric"],
];
/** French words that are not English. */
const FRENCH = ["fenêtre", "maison", "voiture", "garçon", "leçon", "fromage"];
const LANGUAGES = [
	["French", "fr-FR"],
	["German", "de-DE"],
	["Spanish", "es-ES"],
	["Italian", "it-IT"],
	["Portuguese (Brazil)", "pt-BR"],
	["Dutch", "nl-NL"],
] as const;
const BRITISH = "English (United Kingdom)";

const languagesOf = (tool: Press, paragraph: number): string[] => [
	...new Set(paragraphAt(tool, paragraph).runs.map((run) => run.language)),
];

test("press.proofing-language.united-states", async () => {
	const values = random("press.proofing-language.united-states");
	const line = realLine(values);
	const [british, american] = values.pick(AMERICAN);
	const tool = await openFile(line.file);
	await replaceAll(tool, line.fox, british);
	expect(flagged(tool)).toEqual([]);
	const { start, end } = await selectText(tool, 1, british);
	await tool.run("review.language", { language: "English (United States)" });
	expect(flagged(tool)).toEqual([british]);
	const runs = runsBetween(paragraphAt(await saveDocx(tool), 1), start, end);
	const tags = runs.map((run) => find(run.xml, "w:rPr/w:lang")?.attributes["w:val"]);
	expect([...new Set(tags)]).toEqual(["en-US"]);
	expect(await suggestionsAt(tool, british)).toContain(american);
});

test("press.proofing-language.document", async () => {
	const values = random("press.proofing-language.document");
	const line = realLine(values);
	const french = values.pick(FRENCH);
	const tool = await openFile(line.file);
	await replaceAll(tool, line.fox, french);
	expect(flagged(tool)).toEqual([french]);
	await place(tool, 1);
	await tool.run("review.language", { language: "French", appliesTo: "Current Document" });
	expect(flagged(tool)).not.toContain(french);
	expect(flagged(tool)).toContain(line.jumps);
	expect(languagesOf(tool, 1)).toEqual(["French"]);
});

test("press.proofing-language.no-proof", async () => {
	const values = random("press.proofing-language.no-proof");
	const line = realLine(values);
	const { wrong } = misspelling(values);
	const tool = await openFile(line.file);
	await replaceAll(tool, line.fox, wrong);
	const { start, end } = await selectText(tool, 1, wrong);
	await tool.run("review.language", { noProof: true });
	expect(flagged(tool)).toEqual([]);
	expect(languagesOf(tool, 1)).toEqual([BRITISH]);
	const runs = runsBetween(paragraphAt(await saveDocx(tool), 1), start, end);
	expect(runs.map((run) => isOn(find(run.xml, "w:rPr/w:noProof")))).toEqual(runs.map(() => true));
});

test("press.proofing-language.detect", async () => {
	const values = random("press.proofing-language.detect");
	const [day, weather] = [
		values.pick(["heute", "morgen"]),
		values.pick(["schön", "warm", "kalt", "windig"]),
	];
	const sentence = `Das Wetter ist ${day} wirklich sehr ${weather}.`;
	const tool = await newDocument();
	await tool.run("text.type", { text: `${sentence}\n` });
	expect(textAt(tool, 1)).toBe(sentence);
	expect(languagesOf(tool, 1)).toEqual(["German"]);
	expect(flagged(tool)).toEqual([]);
	await tool.run("file.new", { unsaved: "discard" });
	await tool.run("review.language", { detect: false });
	await tool.run("text.type", { text: `${sentence}\n` });
	expect(languagesOf(tool, 1)).toEqual([BRITISH]);
	expect(flagged(tool)).toContain("wirklich");
	// Detecting a language opens the dictionaries of all eight.
}, 60_000);

test("press.proofing-language.default", async () => {
	const values = random("press.proofing-language.default");
	const [language, tag] = values.pick(LANGUAGES);
	const tool = await newDocument();
	await tool.run("review.default-language", { language });
	await tool.run("file.new", { unsaved: "discard" });
	await tool.run("text.type", { text: "Radio" });
	expect(languagesOf(tool, 1)).toEqual([language]);
	const docx = await saveDocx(tool);
	const styles = docx.xml(docx.related(docx.main, "styles") ?? "");
	const lang = find(styles, "w:docDefaults/w:rPrDefault/w:rPr/w:lang");
	expect(lang?.attributes["w:val"]).toBe(tag);
});

test("press.proofing-language.settings", async () => {
	const tool = await openFixture("fox.docx");
	await selectText(tool, 1, "quick");
	await expectSettings(tool, "press.proofing-language");
	expect(await dialogSettings(tool, "review.language")).toMatchObject({
		language: BRITISH,
		appliesTo: "Selected text",
		noProof: false,
		detect: true,
	});
});
