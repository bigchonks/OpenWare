import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { begunPackage } from "../../model/begun-package.ts";
import { openPackage } from "../../model/document.ts";
import { cleanText } from "../../model/edit-inline.ts";
import { markdownBlocks } from "../../model/markdown-document.ts";
import { newDocumentPackage, withBody } from "../../model/new-document.ts";
import { openDocument } from "../../model/open-document.ts";
import type { OfficePackage } from "../../model/package.ts";
import { plainBlocks } from "../../model/plain-text.ts";
import { decodeText } from "./logic/decode-text.ts";

/** What makes a document of each type of text file. */
const READERS = {
	txt: (text: string) => withBody(newDocumentPackage(), plainBlocks(text)),
	md: markdownPackage,
} as const;

/** The type that a file's name says it has, where that is a text file's. */
function textFormat({ name }: HeadlessFile): keyof typeof READERS | undefined {
	const extension = name.split(".").at(-1)?.toLowerCase();
	return extension === "txt" || extension === "md" ? extension : undefined;
}

function markdownPackage(text: string): OfficePackage {
	const { pack, blocks } = markdownBlocks(openDocument(newDocumentPackage()), text);
	return withBody(pack, blocks);
}

/** Whether a file is a text file that Press opens. */
export function isTextFile(file: HeadlessFile): boolean {
	return textFormat(file) !== undefined;
}

/** Opens a plain text or Markdown file in place of the document. */
export function openTextFile(file: HeadlessFile): void {
	const format = textFormat(file) ?? "txt";
	const text = cleanText(decodeText(file.bytes));
	const pack = begunPackage(READERS[format](text));
	openPackage(file.name, format, pack, file.bytes.length);
}
