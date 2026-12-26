import { expect, test } from "vitest";
import { USUAL_OPTIONS } from "./search-options.ts";
import { replacementFor, searchPattern } from "./search-pattern.ts";
import { type FoundText, findText } from "./text-pattern.ts";

const OPTIONS = { ...USUAL_OPTIONS, wildcards: true };

function first(findWhat: string, text: string): FoundText | undefined {
	const pattern = searchPattern(findWhat, OPTIONS);
	return pattern && findText(pattern, { text, itemEnd: () => undefined }, 0);
}

function found(findWhat: string, text: string): string | undefined {
	const match = first(findWhat, text);
	return match && text.slice(match.start, match.end);
}

test("Each wildcard finds what it stands for", () => {
	expect(found("b?ld", "bald bold")).toBe("bald");
	expect(found("f*x", "a fox, a fix")).toBe("fox");
	expect(found("<in>", "within an in tray")).toBe("in");
	expect(found("[b-d]og", "fog dog")).toBe("dog");
	expect(found("[!f]og", "fog dog")).toBe("dog");
	expect(found("lo@se", "lse loose")).toBe("loose");
	expect(found("10{2,3}", "10 1000")).toBe("1000");
	expect(found("\\*", "a*b")).toBe("*");
});

test("Wildcards tell capitals apart and stay in one paragraph", () => {
	expect(found("fox", "Fox")).toBeUndefined();
	expect(found("a*c", "ab\nc")).toBeUndefined();
	expect(found("a^pc", "a\nc")).toBe("a\nc");
});

test("The replacement names what the groups found", () => {
	const text = "Smith, Ann";
	const match = first("(<*>), (<*>)", text);
	expect(match?.groups).toEqual(["Smith", "Ann"]);
	expect(replacementFor("\\2 \\1\\\\", { text, groups: match?.groups ?? [] }, OPTIONS)).toBe(
		"Ann Smith\\",
	);
});

test("Wildcards that make no pattern are a problem", () => {
	for (const wrong of ["(a", "a)", "[", "[]", "[z-a]", "@", "a{3,2}", "a{0}", "()", "\\", "{"]) {
		expect(() => searchPattern(wrong, OPTIONS), wrong).toThrow("Pattern Match");
	}
});

test("A pattern that can go many ways is followed in time that its text allows", () => {
	const text = "a".repeat(3000);
	expect(found("(a@)@(a@)@b", text)).toBeUndefined();
	expect(() => searchPattern("(((a{999}){999}){999})", OPTIONS)).toThrow("too complex");
});
