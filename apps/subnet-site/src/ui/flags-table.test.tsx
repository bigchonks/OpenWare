import { render } from "solid-js/web";
import { afterEach, expect, it } from "vitest";
import type { Flag } from "../api.ts";
import { FlagsTable } from "./flags-table.tsx";

let dispose = () => {};
afterEach(() => {
	dispose();
	document.body.replaceChildren();
});

function shown(flags: Flag[]): string {
	const host = document.createElement("div");
	document.body.append(host);
	dispose = render(() => <FlagsTable flags={flags} />, host);
	return host.textContent ?? "";
}

const claim = {
	round: 7,
	submission_id: "7-press-hot",
	project: "press",
	hotkey: "hot",
	claim: 0.99,
	measured: 0.5,
};

it("shows what a flagged miner claimed and scored, and how near the blacklist it is", () => {
	const text = shown([{ coldkey: "5Cold", blacklisted: false, share: 0.75, claims: [claim] }]);
	expect(text).toContain("75.0%");
	expect(text).toMatch(/Round 7, .+: claimed 0\.99, scored 0\.5/);
});

it("says when a miner is blacklisted", () => {
	expect(shown([{ coldkey: "5Cold", blacklisted: true, share: 1, claims: [] }])).toContain(
		"Blacklisted",
	);
});

it("shows nothing while nobody is flagged", () => {
	expect(shown([])).toBe("");
});
