import { createHash } from "node:crypto";
import { strFromU8, unzipSync } from "fflate";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE_LIMIT } from "../src/limits.ts";
import { INVITATIONS_PER_DAY, PEOPLE_LIMIT } from "../src/sharing-store.ts";
import { Browser, ORIGIN, PASSWORD, type TestApi, testApi } from "./api.ts";

let api: TestApi;
let ada: Browser;
let grace: Browser;
let trip: string;

const CONTENTS = "beach picture";
const PICTURE = {
	path: "media/beach.png",
	hash: createHash("sha256").update(CONTENTS).digest("hex"),
	size: CONTENTS.length,
};

beforeAll(async () => {
	api = await testApi();
});
beforeEach(async () => {
	ada = new Browser(api);
	grace = new Browser(api);
	await Promise.all([ada.signUp("Ada"), grace.signUp("Grace")]);
	trip = await document("Trip", PICTURE);
});

async function document(title: string, ...files: (typeof PICTURE)[]): Promise<string> {
	const id = crypto.randomUUID();
	const body = { tool: "slides", title, state: { slides: 1 }, files };
	expect((await ada.request("PUT", `/api/work-sessions/${id}`, body)).status).toBe(201);
	for (const { hash, path } of files) {
		const address = `/api/session-files/${hash}?session=${id}&path=${path}`;
		await ada.request("PUT", address, new TextEncoder().encode(CONTENTS));
	}
	return id;
}
const share = (email: string, id = trip, role?: string) =>
	ada.request("POST", `/api/sharing/${id}`, { email, ...(role === undefined ? {} : { role }) });
const setLink = (link: unknown, id = trip) => ada.request("PUT", `/api/sharing/${id}`, { link });
const open = (who: Browser, link?: string, id = trip) =>
	who.request("GET", `/api/work-sessions/${id}`, undefined, linked(link));
const picture = (who: Browser, link?: string, id = trip, hash = PICTURE.hash) =>
	who.request("GET", `/api/session-files/${hash}?session=${id}`, undefined, linked(link));
const linked = (link?: string): Record<string, string> =>
	link === undefined ? {} : { "X-Share-Link": link };
const mails = (to: string) =>
	api.fixtures.mailbox(to).filter(({ subject }) => subject.includes("shared"));

describe("inviting people", () => {
	it("lets the address open the document with its files, and tells it once by email", async () => {
		expect((await open(grace)).status).toBe(404);
		const invited = await share(` ${grace.email.toUpperCase()} `);
		expect(await invited.json()).toEqual({
			people: [{ email: grace.email, role: "view" }],
			link: null,
			emailed: true,
		});
		await share(grace.email);

		const [mail, ...more] = mails(grace.email);
		expect(more).toEqual([]);
		expect(mail?.subject).toBe('Ada shared "Trip" with you');
		expect(mail?.text).toContain(`${ORIGIN}/t/slides?session=${trip}&shared=invite`);
		expect(mail?.text).toContain(ada.email);

		expect(await (await open(grace)).json()).toMatchObject({
			id: trip,
			title: "Trip",
			state: { slides: 1 },
			files: [PICTURE],
			owner: { name: "Ada", email: ada.email },
		});
		expect(await (await picture(grace)).text()).toBe(CONTENTS);
		expect(await grace.json("GET", "/api/shared")).toEqual([
			{
				id: trip,
				tool: "slides",
				title: "Trip",
				modifiedAt: expect.any(Number),
				owner: { name: "Ada", email: ada.email },
			},
		]);
	});

	it("waits for a person who has no account yet", async () => {
		const email = `${crypto.randomUUID()}@example.com`;
		await share(email);
		const alan = new Browser(api);
		expect((await open(alan)).status).toBe(401);
		await alan.signUpWithEmail(email, PASSWORD, "Alan");
		expect((await open(alan)).status).toBe(200);
	});

	it("gives nothing but reading that one document", async () => {
		await share(grace.email);
		const other = await document("Diary");
		const body = { tool: "slides", title: "Mine", state: 2 };
		const refused = await Promise.all([
			grace.request("PUT", `/api/work-sessions/${trip}`, body),
			grace.request("PATCH", `/api/work-sessions/${trip}`, { ...body, base: "", edits: [] }),
			grace.request("DELETE", `/api/work-sessions/${trip}`),
			grace.request("GET", `/api/sharing/${trip}`),
			grace.request("POST", `/api/sharing/${trip}`, { email: "eve@example.com" }),
			grace.request("PUT", `/api/sharing/${trip}`, { link: "view" }),
			grace.request("DELETE", `/api/sharing/${trip}`, { email: grace.email }),
			grace.request("GET", `/api/session-files/${PICTURE.hash}`),
			open(grace, undefined, other),
			picture(grace, undefined, other),
		]);
		for (const response of refused) expect(response.status).toBe(404);
		expect(await grace.json("GET", "/api/work-sessions")).toEqual([]);
		expect(await ada.json("GET", `/api/work-sessions/${trip}`)).toMatchObject({ title: "Trip" });
		expect(await ada.json("GET", `/api/sharing/${trip}`)).toEqual({
			people: [{ email: grace.email, role: "view" }],
			link: null,
		});
	});

	it("never gives a file of the owner's that the document does not have", async () => {
		await share(grace.email, await document("Diary"));
		const [diary] = await grace.json("GET", "/api/shared");
		expect((await picture(grace, undefined, diary.id)).status).toBe(404);
		expect((await picture(ada)).status).toBe(200);
	});

	it("ends when the owner takes the person off, or the person leaves", async () => {
		await share(grace.email);
		const left = await ada.request("DELETE", `/api/sharing/${trip}`, { email: grace.email });
		expect(await left.json()).toEqual({ people: [], link: null });
		expect([(await open(grace)).status, (await picture(grace)).status]).toEqual([404, 404]);
		await share(grace.email);
		expect((await grace.request("DELETE", `/api/shared/${trip}`)).status).toBe(204);
		expect((await grace.request("DELETE", `/api/shared/${trip}`)).status).toBe(404);
		expect((await open(grace)).status).toBe(404);
		expect(await grace.json("GET", "/api/shared")).toEqual([]);
	});

	it("refuses what is no address, the owner's own, and too many people", async () => {
		for (const email of ["nobody", ada.email, 3])
			expect((await share(email as string)).status).toBe(400);
		await api.sql`
			INSERT INTO session_invites (session_id, email)
			SELECT ${trip}, 'p' || n || '@example.com' FROM generate_series(1, ${PEOPLE_LIMIT}) AS n`;
		const refused = await share(grace.email);
		expect(refused.status).toBe(400);
		expect((await refused.json()).error.message).toContain(`${PEOPLE_LIMIT} people`);
	});

	it("sends a day's invitations and no more, also when people are taken off again", async () => {
		await share(grace.email);
		await ada.request("DELETE", `/api/sharing/${trip}`, { email: grace.email });
		await api.sql`UPDATE invitations_sent SET sent = ${INVITATIONS_PER_DAY - 1} WHERE sent = 1`;
		expect((await share(grace.email)).status).toBe(200);
		await ada.request("DELETE", `/api/sharing/${trip}`, { email: grace.email });
		const refused = await share(grace.email);
		expect(refused.status).toBe(429);
		expect(await ada.json("GET", `/api/sharing/${trip}`)).toMatchObject({ people: [] });
		await api.sql`UPDATE invitations_sent SET day = day - 1`;
		expect((await share(grace.email)).status).toBe(200);
	});

	it("keeps the invitation when the email cannot be sent, and says so", async () => {
		const silent = vi.spyOn(console, "error").mockImplementation(() => {});
		const { mail } = api.context;
		api.context.mail = async () => {
			throw new Error("no mail today");
		};
		expect(await (await share(grace.email)).json()).toMatchObject({ emailed: false });
		if (mail !== undefined) api.context.mail = mail;
		silent.mockRestore();
		expect((await open(grace)).status).toBe(200);
	});
});

describe("the link of a document", () => {
	const linkOf = async (id = trip): Promise<string> =>
		(await (await setLink("view", id)).json()).link.token;

	it("opens it for anyone, with the owner's name and no address", async () => {
		const visitor = new Browser(api);
		const link = await linkOf();
		expect(link).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(await linkOf()).toBe(link);
		const seen = await (await open(visitor, link)).json();
		expect(seen).toMatchObject({ state: { slides: 1 }, owner: { name: "Ada" } });
		expect(JSON.stringify(seen)).not.toContain(ada.email);
		expect(await (await picture(visitor, link)).text()).toBe(CONTENTS);
		expect((await open(grace, link)).status).toBe(200);
		expect(await grace.json("GET", "/api/shared")).toEqual([]);
	});

	it("opens only its own document, and nothing without it", async () => {
		const visitor = new Browser(api);
		const link = await linkOf();
		const other = await document("Diary");
		expect((await open(visitor)).status).toBe(401);
		expect((await open(visitor, "guess")).status).toBe(404);
		expect((await open(visitor, link, other)).status).toBe(404);
		expect((await picture(visitor, link, other)).status).toBe(404);
	});

	it("stops working once it is turned off, and a new one is another", async () => {
		const visitor = new Browser(api);
		const link = await linkOf();
		expect(await (await setLink(null)).json()).toEqual({ people: [], link: null });
		expect((await open(visitor, link)).status).toBe(404);
		expect(await linkOf()).not.toBe(link);
		expect((await open(visitor, link)).status).toBe(404);
		expect((await setLink(true)).status).toBe(400);
	});

	it("is the owner's own document for the owner", async () => {
		const seen = await (await open(ada, await linkOf())).json();
		expect(seen.owner).toBeUndefined();
		expect(seen.shared).toBe(true);
	});

	it("is counted for each address that opens it", async () => {
		const from = { "CF-Connecting-IP": "192.0.2.7", "X-Share-Link": await linkOf() };
		api.limits.refused.add("shared:192.0.2.7");
		const path = `/api/work-sessions/${trip}`;
		expect((await new Browser(api).request("GET", path, undefined, from)).status).toBe(429);
	});
});

describe("what is shared", () => {
	it("shows in the owner's list and goes with the document", async () => {
		const shared = async () =>
			(await ada.json("GET", "/api/work-sessions")).map((one: { shared: boolean }) => one.shared);
		expect(await shared()).toEqual([false]);
		await setLink("view");
		expect(await shared()).toEqual([true]);
		await share(grace.email);
		await setLink(null);
		expect(await shared()).toEqual([true]);
		await ada.request("DELETE", `/api/work-sessions/${trip}`);
		expect(await grace.json("GET", "/api/shared")).toEqual([]);
		expect(await api.sql`SELECT 1 FROM session_invites WHERE session_id = ${trip}`).toHaveLength(0);
	});

	it("is in both people's data, and leaves with either account", async () => {
		await share(grace.email);
		const about = async (who: Browser) => {
			const zip = await (await who.request("GET", "/api/account/data")).arrayBuffer();
			return JSON.parse(strFromU8(unzipSync(new Uint8Array(zip))["Account.json"] as Uint8Array));
		};
		expect((await about(ada)).sharedByYou).toEqual([
			{ title: "Trip", people: [{ email: grace.email, role: "view" }], link: null },
		]);
		expect((await about(grace)).sharedWithYou).toEqual([
			{ title: "Trip", tool: "slides", owner: { name: "Ada", email: ada.email } },
		]);
		await grace.request("DELETE", "/api/account", { password: PASSWORD });
		expect(await ada.json("GET", `/api/sharing/${trip}`)).toMatchObject({ people: [] });
	});
});

describe("people who can edit", () => {
	const editing = () => share(grace.email, trip, "edit");
	const roleOf = async (who: Browser, link?: string) => (await (await open(who, link)).json()).role;
	const add = (who: Browser, text: string) => {
		const hash = createHash("sha256").update(text).digest("hex");
		const address = `/api/session-files/${hash}?session=${trip}&path=media/new.png`;
		return who.request("PUT", address, new TextEncoder().encode(text));
	};

	it("are told so, and what they may do is changed without another email", async () => {
		await editing();
		expect(await roleOf(grace)).toBe("edit");
		expect(mails(grace.email)[0]?.text).toContain("work on it together");
		await share(grace.email, trip, "view");
		expect(await roleOf(grace)).toBe("view");
		expect(mails(grace.email)).toHaveLength(1);
		expect((await share(grace.email, trip, "own")).status).toBe(400);
		expect(await roleOf(ada)).toBe("edit");
	});

	it("by the link need an account, and an invitation can give more than the link", async () => {
		const { token } = (await (await setLink("edit")).json()).link;
		expect(await roleOf(new Browser(api), token)).toBe("view");
		expect(await roleOf(grace, token)).toBe("edit");
		expect((await (await setLink("view")).json()).link).toEqual({ token, role: "view" });
		expect(await roleOf(grace, token)).toBe("view");
		await editing();
		expect(await roleOf(grace, token)).toBe("edit");
	});

	it("add files to the owner's account, within its storage, and nobody else does", async () => {
		await share(grace.email);
		expect((await add(grace, "a new picture")).status).toBe(404);
		await editing();
		const before = (await ada.json("GET", "/api/me")).storage.used;
		expect((await add(grace, "a new picture")).status).toBe(200);
		expect((await ada.json("GET", "/api/me")).storage.used).toBe(before + 13);
		expect((await grace.json("GET", "/api/me")).storage.used).toBe(0);
		await api.sql`UPDATE users SET storage_used = ${STORAGE_LIMIT} WHERE email = ${ada.email}`;
		const refused = await add(grace, "one more picture");
		expect(refused.status).toBe(413);
		expect((await refused.json()).error.message).toContain("the document's owner");
	});
});

describe("live rooms", () => {
	const told: string[] = [];
	let busy = false;
	beforeEach(() => {
		told.length = 0;
		busy = false;
		api.context.rooms = {
			join: async (_request, id, guest) => {
				told.push(`join ${id === trip} ${guest.name} ${guest.role}`);
				return Response.json(guest);
			},
			busy: async () => busy,
			accessChanged: async () => void told.push("access"),
			gone: async () => void told.push("gone"),
		};
		return () => {
			delete api.context.rooms;
		};
	});
	const join = (who: Browser, query = "", headers: Record<string, string> = {}) =>
		who.request("GET", `/api/live/${trip}${query}`, undefined, {
			Upgrade: "websocket",
			Origin: ORIGIN,
			...headers,
		});

	it("let in who can open the document, as what they are", async () => {
		expect((await join(grace)).status).toBe(404);
		expect((await join(new Browser(api))).status).toBe(401);
		await share(grace.email, trip, "edit");
		const token = (await (await setLink("edit")).json()).link.token;
		const guests = [
			await join(ada),
			await join(grace),
			await join(new Browser(api), `?shared=${token}`),
		];
		const people = await Promise.all(guests.map((guest) => guest.json()));
		expect(people.map(({ name, role }) => `${name} ${role}`)).toEqual([
			"Ada edit",
			"Grace edit",
			"Guest view",
		]);
		expect(people[0].person).toBe("owner");
		expect(new Set(people.map(({ person }) => person)).size).toBe(3);
	});

	it("take no page of another site, and no plain request", async () => {
		expect((await join(ada, "", { Origin: "https://evil.example" })).status).toBe(403);
		expect((await join(ada, "", { Upgrade: "" })).status).toBe(404);
	});

	it("keep saves from outside away while people are in them", async () => {
		const save = () =>
			ada.request("PUT", `/api/work-sessions/${trip}`, { tool: "slides", title: "Trip", state: 2 });
		busy = true;
		expect((await save()).status).toBe(200);
		await share(grace.email);
		const refused = await save();
		expect([refused.status, (await refused.json()).error.code]).toEqual([409, "LIVE"]);
		busy = false;
		expect((await save()).status).toBe(200);
	});

	it("hear when what people may do changes, and when the document goes", async () => {
		await share(grace.email);
		await setLink("view");
		expect(told).toEqual([]);
		await share(grace.email, trip, "edit");
		await setLink("edit");
		await setLink(null);
		await ada.request("DELETE", `/api/sharing/${trip}`, { email: grace.email });
		expect(told).toEqual(["access", "access", "access", "access"]);
		await share(grace.email);
		await ada.request("DELETE", `/api/work-sessions/${trip}`);
		expect(told.at(-1)).toBe("gone");
	});
});
