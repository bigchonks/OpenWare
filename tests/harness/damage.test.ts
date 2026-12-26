import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { type Damage, damaged, withPart } from "./damage.ts";
import { png, unzip, zip } from "./office/binary.ts";
import { random } from "./seed.ts";
import { ROOT } from "./validation.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
const text = (content: Uint8Array | undefined) => new TextDecoder().decode(content);
const NOTES = { name: "notes.txt", bytes: bytes("another file") };

/** Damaged copies of `content`, made with `seed`. */
function copies(content: Uint8Array, count: number, seed = "a"): Damage[] {
	return damaged({ name: "file", bytes: content }, NOTES, random("test", seed), count);
}

const DOCUMENT = '<w:p w:rsid="7"><w:t>Hello</w:t></w:p>';
const LINK = '<Relationship Id="rId1" Target="document.xml"/>';
const DOCX = zip([
	["word/document.xml", DOCUMENT],
	["word/_rels/document.xml.rels", LINK],
]);

describe("damaged copies of a file", () => {
	it("are the same for the same seed and others for another", () => {
		const made = copies(DOCX, 30);
		expect(copies(DOCX, 30)).toEqual(made);
		expect(copies(DOCX, 30, "b").slice(2)).not.toEqual(made.slice(2));
	});

	it("start with an empty file and another file's content, and none equals the file", () => {
		const made = copies(DOCX, 30);
		expect(made).toHaveLength(30);
		expect(made[0]?.bytes).toHaveLength(0);
		expect(made[1]?.bytes).toEqual(NOTES.bytes);
		expect(made.filter((copy) => Buffer.from(copy.bytes).equals(DOCX))).toEqual([]);
		expect(new Set(made.map((copy) => copy.how)).size, "each says what was done").toBe(30);
	});

	it("reach inside the parts of a ZIP-based file, which still opens as an archive", () => {
		const inside = copies(DOCX, 60).filter((copy) => copy.how.startsWith("word/"));
		const parts = inside.map((copy) => unzip(copy.bytes));
		expect(
			parts.some((found) => !found.has("word/document.xml")),
			"a part missing",
		).toBe(true);
		const documents = parts.map((found) => text(found.get("word/document.xml")));
		expect(documents.some((found) => found.includes("<w:t><w:t><w:t>"))).toBe(true);
		expect(
			documents.some((found) => /w:rsid="(?!7)/.test(found)),
			"a number changed",
		).toBe(true);
		const links = parts.map((found) => text(found.get("word/_rels/document.xml.rels")));
		expect(links.some((found) => found.includes('Target="/word/document.xml"'))).toBe(true);
	});

	it("make a page tree of a PDF point at itself", () => {
		const pdf = bytes("%PDF-1.3\n2 0 obj\n<< /Kids [4 0 R] >>\nendobj\n4 0 obj\n<<>>\nendobj\n");
		const made = copies(pdf, 40).map((copy) => text(copy.bytes));
		expect(made.some((found) => found.includes("/Kids [2 0 R]"))).toBe(true);
	});

	it("change a picture's claimed size and put its checksum right, so that a reader believes it", () => {
		const picture = png(4, 4, () => "#FF0000");
		const claims = copies(picture, 60).filter((copy) => copy.how.startsWith("IHDR width"));
		expect(claims.length).toBeGreaterThan(0);
		for (const claim of claims) {
			const data = new DataView(claim.bytes.buffer);
			expect(data.getUint32(16), claim.how).not.toBe(4);
			expect(data.getUint32(29)).toBe(crc32(claim.bytes.subarray(12, 29)));
		}
	});
});

it("withPart changes one part of a ZIP-based file, or takes it out", () => {
	const changed = withPart(DOCX, "word/document.xml", (part) => text(part).replace("Hello", "Bye"));
	expect(text(unzip(changed).get("word/document.xml"))).toBe(DOCUMENT.replace("Hello", "Bye"));
	expect([...unzip(withPart(DOCX, "word/document.xml", () => undefined)).keys()]).toEqual([
		"word/_rels/document.xml.rels",
	]);
	expect(() => withPart(DOCX, "nothing.xml", () => "")).toThrow("no part nothing.xml");
});

describe("a project's damaged-file tests", () => {
	const folder = join(ROOT, "tests/damaged");
	const projects = readdirSync(folder).map((file) => file.replace(".test.ts", ""));
	interface Command {
		id: string;
		args?: Record<string, unknown>;
	}

	it.each(projects)("of %s name commands of its spec and its fixtures", (project) => {
		const source = readFileSync(join(folder, `${project}.test.ts`), "utf8");
		const spec = parse(readFileSync(join(ROOT, "product/spec", `${project}.yaml`), "utf8")) as {
			features: { commands?: Command[] }[];
		};
		const commands = spec.features.flatMap((feature) => feature.commands ?? []);
		const taking = commands.filter(({ args }) => args && ("files" in args || "file" in args));
		const known = new Set(["open", ...taking.map(({ id }) => id)]);
		const named = [...source.matchAll(/command: "([^"]+)"/g)].map((match) => match[1] ?? "");
		expect(named.filter((command) => !known.has(command))).toEqual([]);
		const fixtures = readdirSync(join(ROOT, "product/fixtures", project));
		const files = [...source.matchAll(/"([\w-]+\.\w{2,4})"/g)].map((match) => match[1] ?? "");
		expect(files.filter((file) => !fixtures.includes(file) && !known.has(file))).toEqual([]);
	});
});
