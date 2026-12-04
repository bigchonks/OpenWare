import { describe, expect, it } from "vitest";
import { createFakePlatform } from "./testing/index.ts";
import {
	createText,
	direction,
	isLanguage,
	LANGUAGES,
	language,
	PSEUDO,
	pseudo,
	SOURCE,
	setLanguage,
} from "./text.ts";

const en = {
	"edit.undo": "Undo",
	"file.saved": "Saved {name}",
	"tracks.count": { one: "{count} track", other: "{count} tracks" },
	"only.english": "Only here",
};
const catalogs: Record<string, Record<string, unknown>> = {
	de: { "edit.undo": "Rückgängig", "file.saved": "{name} gespeichert" },
	pl: {
		"tracks.count": { one: "{count} ścieżka", few: "{count} ścieżki", many: "{count} ścieżek" },
	},
	ar: { "edit.undo": "تراجع" },
};
const load = async (code: string) => {
	const found = catalogs[code];
	if (found === undefined) throw new Error("no catalog");
	return found as never;
};
const t = createText(en);

describe("a tool's text", () => {
	it("lists Openware's languages, the source first, each with a script", () => {
		expect(LANGUAGES[0]?.code).toBe(SOURCE);
		expect(new Set(LANGUAGES.map((each) => each.code)).size).toBe(LANGUAGES.length);
		expect(LANGUAGES.length).toBeGreaterThanOrEqual(20);
		expect(LANGUAGES.every((each) => each.name !== "" && each.script !== "")).toBe(true);
		expect(isLanguage("pt-BR") && isLanguage(PSEUDO) && !isLanguage("tlh")).toBe(true);
	});

	it("is the source's until another language is shown, with places filled", async () => {
		await setLanguage(SOURCE, load);
		expect([t("edit.undo"), t("file.saved", { name: "a.wav" })]).toEqual(["Undo", "Saved a.wav"]);
		expect([t("tracks.count", { count: 1 }), t("tracks.count", { count: 4 })]).toEqual([
			"1 track",
			"4 tracks",
		]);
		expect(t("file.saved")).toBe("Saved {name}");
	});

	it("follows the shown language and falls back to the source key by key", async () => {
		await setLanguage("de", load);
		expect([language(), direction()]).toEqual(["de", "ltr"]);
		expect([t("edit.undo"), t("file.saved", { name: "a.wav" })]).toEqual([
			"Rückgängig",
			"a.wav gespeichert",
		]);
		expect([t("only.english"), t("tracks.count", { count: 2 })]).toEqual(["Only here", "2 tracks"]);
		await setLanguage("ar", load);
		expect([t("edit.undo"), direction()]).toEqual(["تراجع", "rtl"]);
	});

	it("picks a plural form by the language's own rules", async () => {
		await setLanguage("pl", load);
		const counted = [1, 3, 5, 22].map((count) => t("tracks.count", { count }));
		expect(counted).toEqual(["1 ścieżka", "3 ścieżki", "5 ścieżek", "22 ścieżki"]);
	});

	it("stays in its language when another's catalog cannot be fetched or is not offered", async () => {
		await setLanguage("de", load);
		await expect(setLanguage("ja", load)).rejects.toThrow("no catalog");
		await expect(setLanguage("tlh", load)).rejects.toThrow("not one of Openware's languages");
		expect([language(), t("edit.undo")]).toEqual(["de", "Rückgängig"]);
	});

	it("shows the pseudo-language from the source, keeping places and what fills them", async () => {
		await setLanguage(PSEUDO, load);
		expect(pseudo("Open")).toBe("[Öþéñ]");
		expect(t("edit.undo")).toBe(pseudo("Undo"));
		expect(t("file.saved", { name: "a.wav" })).toBe("[Šåṽéð a.wav]");
		expect(t("tracks.count", { count: 1 })).toBe("[1 ţŕåçķ]");
		await setLanguage(SOURCE, load);
	});

	it("reaches a tool through the platform", () => {
		const platform = createFakePlatform({ language: "fr" });
		expect(platform.openware.ui.language()).toBe("fr");
		const heard: string[] = [];
		platform.openware.ui.onLanguageChange((next) => heard.push(next));
		platform.setLanguage("ja");
		expect(heard).toEqual(["ja"]);
	});
});
