import { beforeEach, describe, expect, it, vi } from "vitest";

async function load(languages: string[], stored?: string) {
	vi.resetModules();
	localStorage.clear();
	if (stored !== undefined) localStorage.setItem("openware.language", stored);
	vi.spyOn(navigator, "languages", "get").mockReturnValue(languages);
	return await import("./language.ts");
}

describe("the apps' language", () => {
	beforeEach(() => vi.restoreAllMocks());

	it("starts as the first of the browser's languages that Openware has", async () => {
		expect((await load(["de-AT", "en"])).languageState.language()).toBe("de");
		expect((await load(["tlh", "pt-PT"])).languageState.language()).toBe("pt-BR");
		expect((await load(["zh-TW"])).languageState.language()).toBe("zh-Hant");
		expect((await load(["zh-CN"])).languageState.language()).toBe("zh-Hans");
		expect((await load(["tlh"])).languageState.language()).toBe("en");
	});

	it("keeps the person's choice, and takes only Openware's languages", async () => {
		const { languageState } = await load(["de"], "ja");
		expect(languageState.language()).toBe("ja");
		languageState.setLanguage("ko");
		languageState.setLanguage("tlh");
		expect([languageState.language(), localStorage.getItem("openware.language")]).toEqual([
			"ko",
			"ko",
		]);
		expect((await load(["de"], "tlh")).languageState.language()).toBe("de");
	});
});
