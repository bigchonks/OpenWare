import { expect, test } from "vitest";
import {
	compoundStreams,
	fixture,
	isCompoundFile,
	makeDocument,
	makeLine,
	newDocument,
	openFile,
	problemAfter,
	random,
	readDocx,
	saveDocx,
	selectText,
	setting,
	textsIn,
	unzip,
	word,
} from "./support.ts";
import { openLocked, typeAtStart } from "./support-files.ts";

/** locked.docx's one paragraph, once it is decrypted. */
const FOX = "The quick brown fox jumps over the lazy dog.";
const PASSWORD = "openware";

test("press.protect-file.encrypt", async () => {
	const values = random("press.protect-file.encrypt");
	const line = makeLine(values);
	const password = word(values).toLowerCase();
	const tool = await openFile(line.file);
	await tool.run("file.encrypt", { password });
	const saved = await tool.save();
	expect(isCompoundFile(saved.bytes), "a compound file").toBe(true);
	expect(() => unzip(saved.bytes), "a zip package").toThrow();
	expect(compoundStreams(saved.bytes)).toEqual(
		expect.arrayContaining(["EncryptionInfo", "EncryptedPackage"]),
	);
	const other = await newDocument();
	await openLocked(other, saved, password);
	expect(textsIn(other)).toEqual([line.paragraph(1).text]);
});

test("press.protect-file.open", async () => {
	const values = random("press.protect-file.open");
	const report = makeDocument(values);
	const locked = fixture("locked.docx");
	const wrong = word(values).toLowerCase();
	const tool = await openFile(report.file);
	const unchanged = () => {
		expect(tool.state().document.name).toBe(report.file.name);
		expect(textsIn(tool)).toEqual(report.paragraphs.map((paragraph) => paragraph.text));
	};
	expect(await problemAfter(tool, () => openLocked(tool, locked, wrong))).toBe(
		"The password is incorrect. Press cannot open locked.docx.",
	);
	unchanged();
	await openLocked(tool, locked);
	unchanged();
	await openLocked(tool, locked, PASSWORD);
	expect(tool.state().document.name).toBe("locked.docx");
	expect(tool.state().waitingForPassword).toBeNull();
	expect(textsIn(tool)).toEqual([FOX]);
});

test("press.protect-file.remove", async () => {
	const tool = await newDocument();
	await openLocked(tool, fixture("locked.docx"), PASSWORD);
	await tool.run("file.encrypt", { password: "" });
	const saved = await tool.save();
	expect(textsIn(readDocx(saved))).toEqual([FOX]);
	const other = await openFile(saved);
	expect(other.state().waitingForPassword).toBeNull();
	expect(textsIn(other)).toEqual([FOX]);
});

test("press.protect-file.final", async () => {
	const values = random("press.protect-file.final");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const chosen = line.word(1, values.int(2, 6));
	const typed = word(values).toLowerCase();
	const tool = await openFile(line.file);
	await selectText(tool, 1, chosen.text);
	await tool.run("file.mark-as-final", { on: true });
	expect(tool.state().document.markedAsFinal).toBe(true);
	expect(tool.state().disabled).toEqual(expect.arrayContaining(["text.type", "text.delete"]));
	await tool.run("text.type", { text: typed }).catch(() => undefined);
	expect(textsIn(tool)).toEqual([text]);
	const docx = await saveDocx(tool);
	expect(docx.customProperties._MarkAsFinal).toMatch(/^(true|1)$/);
	await tool.run("file.edit-anyway");
	expect(tool.state().document.markedAsFinal).toBe(false);
	await tool.run("text.type", { text: typed });
	expect(textsIn(tool)).toEqual([text.slice(0, chosen.start) + typed + text.slice(chosen.end)]);
});

test("press.protect-file.read-only", async () => {
	const values = random("press.protect-file.read-only");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const typed = word(values);
	const marking = await openFile(line.file);
	await marking.run("file.always-read-only", { on: true });
	expect(marking.state().document.readOnly, "the document open while it is set").toBe(false);
	const saved = await marking.save();
	const protection = setting(readDocx(saved), "w:writeProtection");
	expect(protection?.attributes["w:recommended"]).toMatch(/^(1|true|on)$/);
	const tool = await openFile(saved);
	expect(tool.state().document.readOnly).toBe(true);
	await typeAtStart(tool, 1, typed).catch(() => undefined);
	expect(textsIn(tool)).toEqual([text]);
	await tool.run("file.edit-anyway");
	expect(tool.state().document.readOnly).toBe(false);
	await typeAtStart(tool, 1, `${typed} `);
	expect(textsIn(tool)).toEqual([`${typed} ${text}`]);
	expect(tool.state().document.alwaysReadOnly).toBe(true);
});
