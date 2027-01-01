// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { guideLink, guidePage, headingId } from "./guides.ts";
import { findGuide, GUIDES, type Guide } from "./src/guide-list.ts";

const ROOT = resolve(import.meta.dirname, "../..");
const REPOSITORY = "https://git.example/openware";
const miner = findGuide("miner") as Guide;
const made = (guide: Guide) =>
	guidePage(readFileSync(resolve(ROOT, guide.path), "utf8"), guide, REPOSITORY);
const pages = new Map(GUIDES.map((guide) => [guide.id, made(guide)]));

describe("a guide's links", () => {
	it("lead to guides on the site, and to other files in the repository", () => {
		expect(guideLink("rewards.md#what-costs-you-weight", miner, REPOSITORY)).toBe(
			"#/guides/rewards/what-costs-you-weight",
		);
		expect(guideLink("../../README.md", miner, REPOSITORY)).toBe("#/guides/openware");
		expect(guideLink("#3-register", miner, REPOSITORY)).toBe("#/guides/miner/3-register");
		expect(guideLink("../harness.md#speed", miner, REPOSITORY)).toBe(
			`${REPOSITORY}/blob/main/docs/harness.md#speed`,
		);
		expect(guideLink("https://nodejs.org", miner, REPOSITORY)).toBe("https://nodejs.org");
		expect(guideLink("../harness.md", miner, "")).toBeNull();
	});
});

describe("a guide's page", () => {
	it("has the text without its title, comments and live HTML", () => {
		const page = guidePage(
			"# Title\n\n## 1. Set `up` & go\n\n<!-- test: x -->\n```sh\ngit clone <url>\n```\n\n<b>bold</b>\n",
			miner,
			REPOSITORY,
		);
		expect(page.headings).toEqual([{ id: "1-set-up--go", text: "1. Set up & go", depth: 2 }]);
		expect(page.html).not.toContain("Title");
		expect(page.html).not.toContain("test: x");
		expect(page.html).toContain("git clone &lt;url&gt;");
		expect(page.html).toContain("&lt;b&gt;bold");
	});

	it("names headings as GitHub does", () => {
		expect(headingId("3. Register")).toBe("3-register");
		expect(headingId("Speed, and what it costs")).toBe("speed-and-what-it-costs");
	});
});

describe.each(GUIDES)("$title", (guide) => {
	const html = pages.get(guide.id)?.html ?? "";
	const links = [...html.matchAll(/href="([^"]+)"/g)].map(([, href]) => href ?? "");

	it("links only to sections and files that exist", () => {
		const broken = links.filter((href) => {
			const inside = /^#\/guides\/([a-z-]+)(?:\/(.+))?$/.exec(href);
			if (inside) {
				const page = pages.get(inside[1] as Guide["id"]);
				return inside[2] !== undefined && !page?.html.includes(`id="${inside[2]}"`);
			}
			const file = href.split(`${REPOSITORY}/blob/main/`)[1]?.split("#")[0];
			return file !== undefined && !existsSync(resolve(ROOT, file));
		});
		expect(broken).toEqual([]);
	});

	it("has its text and no id twice", () => {
		const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id);
		expect(ids.length).toBeGreaterThan(1);
		expect(new Set(ids).size).toBe(ids.length);
	});
});
