import { expect, test } from "vitest";
import { type MarkdownBlock, readMarkdown } from "./markdown-blocks.ts";

/** A block in short: its kind and place, and its source. */
function short(block: MarkdownBlock): string {
	if (block.kind === "rule") return "rule";
	if (block.kind === "table") return `table ${JSON.stringify(block.rows)}`;
	const { heading, isQuoted, isCode, item, depth, source } = block;
	const label = item?.isNumbered ? `${item.start}.` : "-";
	const kind = [
		...(heading > 0 ? [`h${heading}`] : []),
		...(isQuoted ? [">"] : []),
		...(isCode ? ["code"] : []),
		...(depth > 0 ? [`${item === undefined ? "in" : label}${depth}`] : []),
	];
	return [...kind, source].join(" ");
}

function blocks(...lines: string[]): string[] {
	return readMarkdown(lines.join("\n")).blocks.map(short);
}

test("Reads headings of both kinds, and no hashtag as one", () => {
	expect(blocks("# One #", "###### Six", "#tag", "", "Under", "===", "Second", "---")).toEqual([
		...["h1 One", "h6 Six", "#tag", "h1 Under", "h2 Second"],
	]);
});

test("Reads the lines of a paragraph as one, and a rule between two", () => {
	expect(blocks("a", "  b", "2. c", "", "* * *", "d")).toEqual(["a\nb\n2. c", "rule", "d"]);
});

test("Reads lists in one another with what else their items hold", () => {
	expect(
		blocks("- a", "  1. b", "  2. c", "", "     more", "- d", "lazy", "", "end", "7) e", "8) f"),
	).toEqual(["-1 a", "1.2 b", "1.2 c", "in2 more", "-1 d\nlazy", "end\n7) e\n8) f"]);
	expect(blocks("7) e", "8) f", "- - g", "-")).toEqual(["7.1 e", "7.1 f", "-1 ", "-2 g", "-1 "]);
	expect(blocks("-\ta", "\t- b")).toEqual(["-1 a", "-2 b"]);
});

test("Reads quotes and code", () => {
	expect(blocks("> a", "b", "> > c", "", "> - d")).toEqual(["> a\nb\nc", "> -1 d"]);
	expect(blocks("```js", "# x", "", "  y", "```", "z")).toEqual(["code # x\n\n  y", "z"]);
	expect(blocks("    x", "", "      y", "", "z")).toEqual(["code x\n\n  y", "z"]);
	expect(blocks("~~~", "open")).toEqual(["code open"]);
});

test("Reads tables, each row with as many cells as the first", () => {
	expect(blocks("| a | b |", "| --- | :-: |", "| 1 |", "x \\| y | 2 | 3", "", "z")).toEqual([
		'table [["a","b"],["1",""],["x | y","2"]]',
		"z",
	]);
	expect(blocks("a | b", "--- | --- | ---")).toEqual(["a | b\n--- | --- | ---"]);
	const [table] = readMarkdown("|a|b|c|\n|:-|:-:|-:|").blocks;
	expect(table).toMatchObject({ aligns: ["left", "center", "right"] });
});

test("Notes the links that a text defines", () => {
	const { blocks: read, references } = readMarkdown(
		'[Site]: <https://a.example> "T"\n[site]: other',
	);
	expect(read).toEqual([]);
	expect([...references]).toEqual([["site", { address: "https://a.example", title: "T" }]]);
});

test("Reads deep and long texts in little time", () => {
	const count = 20_000;
	const start = performance.now();
	const texts = [
		...["> ", "- ", "> - ", "#", "|"].map((sign) => `${sign.repeat(count)}x`),
		...["- a\n", "```\n", "a | b\n- | -\n", "a\n", "1. a\n\n", " \n"].map((line) =>
			line.repeat(count),
		),
		`${"|a".repeat(63)}\n${"|-".repeat(63)}\n${"b\n".repeat(count)}`,
	];
	for (const text of texts) readMarkdown(text);
	expect(performance.now() - start).toBeLessThan(10_000);
});
