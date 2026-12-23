import { describe, expect, it } from "vitest";
import { openHyphenator } from "../src/hyphenation.ts";
import { LANGUAGES, type Language, openDictionary } from "../src/spelling.ts";

interface Sample {
	readonly right: string[];
	readonly wrong: string;
	readonly meant: string;
	readonly parts: string[];
}

const SAMPLES: Record<Language, Sample> = {
	"en-GB": {
		right: ["colour", "it's"],
		wrong: "color",
		meant: "colour",
		parts: ["de", "vel", "op", "ment"],
	},
	"en-US": {
		right: ["color", "it's"],
		wrong: "recieve",
		meant: "receive",
		parts: ["de", "vel", "op", "ment"],
	},
	"fr-FR": {
		right: ["maison", "l'homme"],
		wrong: "maisonn",
		meant: "maison",
		parts: ["mai", "son"],
	},
	"de-DE": {
		right: ["Haus", "Straße"],
		wrong: "Hauss",
		meant: "Haus",
		parts: ["Ent", "wick", "lung"],
	},
	"es-ES": {
		right: ["casa", "niño"],
		wrong: "casaa",
		meant: "casa",
		parts: ["de", "sa", "rro", "llo"],
	},
	"it-IT": {
		right: ["casa", "dell'uomo"],
		wrong: "casaa",
		meant: "casa",
		parts: ["svi", "lup", "po"],
	},
	"pt-BR": { right: ["ação", "fato"], wrong: "caza", meant: "casa", parts: ["ca", "der", "no"] },
	"nl-NL": { right: ["huis"], wrong: "huiss", meant: "huis", parts: ["ont", "wik", "ke", "ling"] },
};

describe.each(LANGUAGES)("%s", (language) => {
	const { right, wrong, meant, parts } = SAMPLES[language];

	it("checks spelling and suggests what was meant", async () => {
		const dictionary = await openDictionary(language);
		expect(right.filter((word) => !dictionary.isCorrect(word))).toEqual([]);
		expect(dictionary.isCorrect(wrong)).toBe(false);
		expect(dictionary.suggest(wrong)).toContain(meant);
		dictionary.add(wrong);
		expect(dictionary.isCorrect(wrong)).toBe(true);
		dictionary.close();
	});

	it("splits a word where a line may end", async () => {
		expect((await openHyphenator(language))(parts.join(""))).toEqual(parts);
	});
});
