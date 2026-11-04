import type { Download, FrameLocator, Page } from "@playwright/test";
import { expect, type FilePayload, fixtureFile, test } from "@suite/e2e";

const FILES = ["alpha.pdf", "beta.pdf", "gamma.pdf"].map((name) =>
	fixtureFile("pdf-toolkit", name),
);

interface PdfObject {
	dict: string;
	stream: Buffer | null;
}

async function inflate(data: Buffer): Promise<Buffer> {
	const stream = new Blob([new Uint8Array(data)])
		.stream()
		.pipeThrough(new DecompressionStream("deflate"));
	return Buffer.from(await new Response(stream).arrayBuffer());
}

async function streamData(dict: string, raw: Buffer): Promise<Buffer> {
	return dict.includes("/FlateDecode") ? inflate(raw) : raw;
}

function readStream(text: string, dict: string, start: number): Buffer {
	const length = Number(/\/Length (\d+)/.exec(dict)?.[1] ?? 0);
	return Buffer.from(text.slice(start, start + length), "latin1");
}

async function unpackObjectStream(dict: string, data: Buffer, objects: Map<number, PdfObject>) {
	const text = data.toString("latin1");
	const count = Number(/\/N (\d+)/.exec(dict)?.[1] ?? 0);
	const first = Number(/\/First (\d+)/.exec(dict)?.[1] ?? 0);
	const header = text.slice(0, first).trim().split(/\s+/).map(Number);
	for (let index = 0; index < count; index++) {
		const start = first + (header[index * 2 + 1] ?? 0);
		const next = index + 1 < count ? first + (header[index * 2 + 3] ?? 0) : text.length;
		objects.set(header[index * 2] ?? -1, { dict: text.slice(start, next), stream: null });
	}
}

async function readObjects(pdf: Buffer): Promise<Map<number, PdfObject>> {
	const text = pdf.toString("latin1");
	const objects = new Map<number, PdfObject>();
	for (const match of text.matchAll(/(\d+) 0 obj\s*([\s\S]*?)(stream\r?\n|endobj)/g)) {
		const dict = match[2] ?? "";
		const isStream = match[3]?.startsWith("stream") === true;
		const start = (match.index ?? 0) + match[0].length;
		const stream = isStream ? await streamData(dict, readStream(text, dict, start)) : null;
		objects.set(Number(match[1]), { dict, stream });
		if (stream !== null && dict.includes("/ObjStm"))
			await unpackObjectStream(dict, stream, objects);
	}
	return objects;
}

function refs(value: string): number[] {
	return [...value.matchAll(/(\d+) 0 R/g)].map((match) => Number(match[1]));
}

function leafPages(objects: Map<number, PdfObject>, id: number): PdfObject[] {
	const node = objects.get(id);
	if (node === undefined) return [];
	const kids = /\/Kids\s*\[([^\]]*)\]/.exec(node.dict);
	if (kids === null) return [node];
	return refs(kids[1] ?? "").flatMap((kid) => leafPages(objects, kid));
}

function pageText(objects: Map<number, PdfObject>, page: PdfObject): string {
	const contents = /\/Contents\s*(\[[^\]]*\]|\d+ 0 R)/.exec(page.dict)?.[1] ?? "";
	const streams = refs(contents).map((id) => objects.get(id)?.stream?.toString("latin1") ?? "");
	return (
		streams
			.join("\n")
			.match(/\(([^)]*)\)\s*Tj/g)
			?.map((shown) => shown.replace(/^\(|\)\s*Tj$/g, ""))
			.join(" ") ?? ""
	);
}

async function downloadedPageTexts(download: Download): Promise<string[]> {
	const chunks: Buffer[] = [];
	for await (const chunk of await download.createReadStream()) chunks.push(Buffer.from(chunk));
	const objects = await readObjects(Buffer.concat(chunks));
	const catalog = [...objects.values()].find((object) => /\/Type\s*\/Catalog/.test(object.dict));
	const root = Number(/\/Pages (\d+) 0 R/.exec(catalog?.dict ?? "")?.[1] ?? -1);
	return leafPages(objects, root).map((page) => pageText(objects, page));
}

async function addFiles(page: Page, tool: FrameLocator, files: FilePayload[]): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Add PDFs" }).click();
	await (await chooser).setFiles(files);
	await expect(
		tool.getByRole("list", { name: "Files to merge" }).getByRole("listitem"),
	).toHaveCount(files.length);
}

async function mergeAndRead(page: Page, tool: FrameLocator): Promise<string[]> {
	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "Merge" }).click();
	return downloadedPageTexts(await download);
}

test("merges in the order set with the move buttons", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	await addFiles(page, tool, FILES);

	await tool.getByRole("button", { name: "Move gamma.pdf up" }).click();
	await tool.getByRole("button", { name: "Move gamma.pdf up" }).click();
	const items = tool.getByRole("list", { name: "Files to merge" }).getByRole("listitem");
	await expect(items).toHaveText(["gamma.pdf, 1 page", "alpha.pdf, 3 pages", "beta.pdf, 2 pages"]);
	await expect(tool.getByRole("button", { name: "Move gamma.pdf up" })).toBeDisabled();

	expect(await mergeAndRead(page, tool)).toEqual([
		"Gamma page 1",
		"Alpha page 1",
		"Alpha page 2",
		"Alpha page 3",
		"Beta page 1",
		"Beta page 2",
	]);
});

test("leaves a removed file out of the merge", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	await addFiles(page, tool, FILES);

	await tool.getByRole("button", { name: "Remove beta.pdf" }).click();
	const items = tool.getByRole("list", { name: "Files to merge" }).getByRole("listitem");
	await expect(items).toHaveText(["alpha.pdf, 3 pages", "gamma.pdf, 1 page"]);

	const pages = await mergeAndRead(page, tool);
	expect(pages).toHaveLength(4);
	expect(pages.filter((text) => text.includes("Beta"))).toEqual([]);
	expect(pages).toEqual(["Alpha page 1", "Alpha page 2", "Alpha page 3", "Gamma page 1"]);
});
