// @vitest-environment node
// jsdom has a TextEncoder of another realm, whose bytes are no Uint8Array of the tests.

import { createFakePlatform, type FakePlatform } from "@openware/tool-sdk/testing";
import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";

const CAPABILITIES = ["session.state", "storage.scratch"] as const;

type Options = NonNullable<Parameters<typeof createFakePlatform>[0]>;

function device(options: Options = {}): FakePlatform {
	return createFakePlatform({ capabilities: [...CAPABILITIES], ...options });
}

/** The head of a PNG picture and its end: all that Press reads of one. */
function png(name: string, width: number) {
	const bytes = new Uint8Array(45);
	bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
	bytes.set([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 8);
	const view = new DataView(bytes.buffer);
	view.setUint32(16, width);
	view.setUint32(20, 40);
	bytes.set([0x49, 0x45, 0x4e, 0x44], 37);
	return { name, bytes };
}

const PHOTO = png("photo.png", 40);
const LOGO = png("logo.png", 80);

test("A command that changes nothing saves nothing", async () => {
	const { openware, sessionSaves } = device();
	const session = await createSession(openware);
	expect(sessionSaves).toEqual([]);
	await session.run("text.type", { text: "Plan" });
	await session.run("select.all");
	expect(sessionSaves.map(({ title }) => title)).toEqual(["Document1"]);
});

test("Changes stay tracked, and saving clears that they are unsaved", async () => {
	const { openware } = device();
	const session = await createSession(openware);
	await session.run("tracking.track-changes", { on: true });
	await session.run("text.type", { text: "Plan" });
	const unsaved = await createSession(openware);
	expect(unsaved.state().pressed).toContain("Track Changes");
	await expect(unsaved.run("file.new")).rejects.toThrow("Document1");
	await unsaved.save({ name: "plan" });
	const saved = await createSession(openware);
	expect(saved.state().document.name).toBe("plan.docx");
	await saved.run("file.new");
});

test("Pictures that a device lacks are named once each, and the first device still finds them", async () => {
	const own = device();
	const session = await createSession(own.openware);
	await session.run("insert.pictures", { files: [PHOTO, LOGO, PHOTO] });
	const other = device({ sessionState: own.sessionState });
	const elsewhere = await createSession(other.openware);
	expect(elsewhere.state().problem).toBe(
		"photo.png is not on this device. logo.png is not on this device.",
	);
	await elsewhere.save({ format: "pdf" });
	await elsewhere.run("text.type", { text: "Plan" });
	const back = device({ sessionState: other.sessionState });
	for (const [path, data] of own.scratch) back.scratch.set(path, data);
	expect((await createSession(back.openware)).state().problem).toBeNull();
});

test("A picture that there is no room for is told of, and the change stays", async () => {
	const { openware, sessionSaves } = device({ scratchQuota: 10 });
	const session = await createSession(openware);
	await session.run("insert.pictures", { files: [PHOTO] });
	expect(session.state().problem).toContain("photo.png could not be kept");
	expect(session.state().objects).toHaveLength(1);
	expect(sessionSaves).toHaveLength(1);
});

test("A session that cannot be read stays as it is, beside a new document", async () => {
	const broken = [{ later: true }, { ...{ name: "a.docx", format: null }, parts: {} }];
	const noDocument = { name: "a.docx", format: null, hasUnsavedChanges: false, parts: {} };
	for (const sessionState of [...broken, noDocument]) {
		const { openware, sessionSaves } = device({ sessionState });
		const session = await createSession(openware);
		expect(session.state().problem).toContain("cannot reopen");
		expect(session.state().document.name).toBe("Document1");
		await session.run("text.type", { text: "Plan" });
		expect(sessionSaves).toEqual([]);
	}
});
