import { readFile } from "node:fs/promises";
import { posix, resolve } from "node:path";
import { Marked, type Tokens } from "marked";
import type { Plugin } from "vite";
import { GUIDES, type Guide, type GuideHeading, type GuidePage } from "./src/guide-list.ts";

// Makes the site's guides from the repository's own Markdown files, when the site is built. The
// page imports `virtual:guide/<id>` for each guide of src/guide-list.ts.

const ROOT = resolve(import.meta.dirname, "../..");
const PREFIX = "virtual:guide/";

const escapeHtml = (text: string) =>
	text
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");

/** The id GitHub gives a heading, which the documents' own links name. */
export function headingId(text: string): string {
	return text
		.toLowerCase()
		.replace(/[^\p{L}\p{N}\s_-]/gu, "")
		.trim()
		.replace(/\s/gu, "-");
}

/**
 * Where a link of a document leads: a guide on this site, a file in the repository, or as written
 * when it is a whole address. Null for a file while the repository's address is not known.
 */
export function guideLink(href: string, from: Guide, repository: string): string | null {
	if (/^[a-z]+:/i.test(href)) return href;
	const [path = "", section = ""] = href.split("#");
	const file = path === "" ? from.path : posix.join(posix.dirname(from.path), path);
	const guide = GUIDES.find((other) => other.path === file);
	if (guide) return `#/guides/${guide.id}${section === "" ? "" : `/${section}`}`;
	if (repository === "") return null;
	return `${repository}/blob/main/${file}${section === "" ? "" : `#${section}`}`;
}

const plain = (html: string) =>
	html
		.replace(/<[^>]+>/g, "")
		.replaceAll("&lt;", "<")
		.replaceAll("&gt;", ">")
		.replaceAll("&quot;", '"')
		.replaceAll("&#39;", "'")
		.replaceAll("&amp;", "&");

/** The guide's page. Its title is left out, since the site shows it above the text. */
export function guidePage(markdown: string, guide: Guide, repository: string): GuidePage {
	const headings: GuideHeading[] = [];
	const marked = new Marked({
		renderer: {
			heading({ tokens, depth }: Tokens.Heading) {
				if (depth === 1) return "";
				const html = this.parser.parseInline(tokens);
				const text = plain(html);
				const id = headingId(text);
				if (depth <= 3) headings.push({ id, text, depth });
				return `<h${depth} id="${id}" tabindex="-1">${html}</h${depth}>\n`;
			},
			link({ href, tokens }: Tokens.Link) {
				const text = this.parser.parseInline(tokens);
				const to = guideLink(href, guide, repository);
				if (to === null) return text;
				const away = to.startsWith("#") ? "" : ' target="_blank" rel="noopener"';
				return `<a href="${escapeHtml(to)}"${away}>${text}</a>`;
			},
			code({ text, lang }: Tokens.Code) {
				if (lang === "mermaid")
					return `<figure class="guide-diagram" tabindex="0" data-diagram="${escapeHtml(text)}"></figure>\n`;
				return `<div class="guide-code"><button type="button">Copy</button><pre tabindex="0"><code>${escapeHtml(text)}</code></pre></div>\n`;
			},
			table(token: Tokens.Table) {
				const cell = (kind: string) => (each: Tokens.TableCell) =>
					`<${kind}>${this.parser.parseInline(each.tokens)}</${kind}>`;
				const head = token.header.map(cell("th")).join("");
				const rows = token.rows.map((row) => `<tr>${row.map(cell("td")).join("")}</tr>`).join("");
				return `<div class="guide-table" tabindex="0"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>\n`;
			},
			// The documents hold no HTML but the comments their tests read.
			html: ({ text }: Tokens.HTML | Tokens.Tag) =>
				text.trimStart().startsWith("<!--") ? "" : escapeHtml(text),
		},
	});
	return { html: marked.parse(markdown, { async: false }), headings };
}

/** Answers the page's imports of guides. A change to a document shows at once while developing. */
export function guides(): Plugin {
	let repository = "";
	return {
		name: "openware-guides",
		configResolved(config) {
			repository = String(config.env.VITE_REPOSITORY_URL ?? "").replace(/\/+$/, "");
		},
		resolveId: (id) => (id.startsWith(PREFIX) ? `\0${id}` : undefined),
		async load(id) {
			if (!id.startsWith(`\0${PREFIX}`)) return undefined;
			const guide = GUIDES.find((other) => other.id === id.slice(PREFIX.length + 1));
			if (!guide) throw new Error(`No guide ${id}`);
			const file = resolve(ROOT, guide.path);
			this.addWatchFile(file);
			const page = guidePage(await readFile(file, "utf8"), guide, repository);
			return `export default ${JSON.stringify(page)}`;
		},
	};
}
