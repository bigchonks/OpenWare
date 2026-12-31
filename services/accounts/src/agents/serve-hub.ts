import { AGENT_FILE_LIMIT } from "@openware/platform/agent-messages";
import { FILE_HEADERS, HttpError, readLimited } from "../http.ts";
import type { Hub } from "./hub.ts";

// What the accounts service asks an account's hub, each a request to the object that runs it.

/** How long a page without a WebSocket waits for something to do, and is missed after. */
const POLL_MS = 25_000;
const MISSED_MS = 45_000;

/** A page that asks again and again, as a desktop window's program passes no WebSocket on. */
class Polled {
	readonly id: string;
	private queue: string[] = [];
	private over = false;
	private wake: (() => void) | undefined;
	private missed: ReturnType<typeof setTimeout> | undefined;
	private readonly left: () => void;

	constructor(id: string, left: () => void) {
		this.id = id;
		this.left = left;
	}

	send(message: string): void {
		this.queue.push(message);
		this.wake?.();
	}

	close(): void {
		this.over = true;
		this.wake?.();
	}

	/** What waits for the page, as soon as there is something. */
	async next(): Promise<{ messages: string[]; over: boolean }> {
		clearTimeout(this.missed);
		this.wake?.();
		if (this.queue.length === 0 && !this.over)
			await new Promise<void>((resolve) => {
				const timer = setTimeout(resolve, POLL_MS);
				this.wake = () => {
					clearTimeout(timer);
					resolve();
				};
			});
		this.wake = undefined;
		const messages = this.queue.splice(0);
		if (this.over) this.left();
		else this.missed = setTimeout(this.left, MISSED_MS);
		return { messages, over: this.over };
	}
}

const polled = new WeakMap<Hub, Map<string, Polled>>();

async function poll(hub: Hub, id: string, messages: string[]) {
	const pages = polled.get(hub) ?? new Map<string, Polled>();
	polled.set(hub, pages);
	let page = pages.get(id);
	if (page === undefined) {
		page = new Polled(id, () => {
			pages.delete(id);
			hub.leave(id);
		});
		pages.set(id, page);
		await hub.join(page);
	}
	for (const message of messages) hub.hear(id, message);
	return page.next();
}

const tooLarge = () => new HttpError(413, "TOO_LARGE", "A file can be at most 25 MB");

/** Takes a file's contents, or gives them, at an address that holds the file's secret. */
async function file(hub: Hub, request: Request, params: URLSearchParams): Promise<Response> {
	const found = await hub.files.find(params.get("id") ?? "", params.get("key") ?? "");
	if (found === undefined) return new Response("This address no longer works", { status: 404 });
	if (request.method === "PUT") {
		await hub.files.write(found, await readLimited(request, AGENT_FILE_LIMIT, tooLarge));
		return new Response(`Openware has ${found.name}\n`);
	}
	return fileResponse(hub, found);
}

async function fileResponse(
	hub: Hub,
	found: { id: string; name: string; key: string; expires: number },
) {
	return new Response(await hub.files.read(found), {
		headers: { ...FILE_HEADERS, "X-File-Name": encodeURIComponent(found.name) },
	});
}

type Body = Record<string, unknown>;
type Answer = (hub: Hub, body: Body) => Promise<unknown>;

const words = (body: Body, ...names: string[]) =>
	Object.fromEntries(names.map((name) => [name, String(body[name] ?? "")]));

const ANSWERS: Record<string, Answer> = {
	approve: async (hub, body) => ({
		code: await hub.approve(words(body, "name", "client", "redirect", "challenge") as never),
	}),
	redeem: async (hub, body) => ({
		token: await hub.redeem(words(body, "code", "verifier", "client", "redirect") as never),
	}),
	connections: (hub) => hub.connections(),
	disconnect: (hub, body) => hub.disconnect(String(body.id)),
	pause: (hub, body) => hub.pause(body.on === true),
	gone: (hub) => hub.gone(),
	/** The AI app a token is of, or null. */
	app: async (hub, body) => ({ app: (await hub.appOf(String(body.token))) ?? null }),
	call: async (hub, body) => {
		const app = await hub.appOf(String(body.token));
		if (app === undefined) return { answer: null };
		const args = (body.args ?? {}) as Body;
		return { answer: await hub.call(app, String(body.tool), args) };
	},
	expect: async (hub, body) => ({ file: await hub.files.expect(String(body.name)) }),
	poll: (hub, body) => poll(hub, String(body.page), (body.messages ?? []) as string[]),
};

export async function serveHub(hub: Hub, request: Request): Promise<Response> {
	const { pathname, searchParams } = new URL(request.url);
	const what = pathname.slice(1);
	try {
		if (what === "file") return await file(hub, request, searchParams);
		if (what === "named") {
			const found = await hub.files.named(searchParams.get("name") ?? "");
			return found === undefined ? new Response(null, { status: 404 }) : fileResponse(hub, found);
		}
		const answer = ANSWERS[what];
		if (answer === undefined) return new Response("Unknown", { status: 404 });
		return Response.json((await answer(hub, (await request.json()) as Body)) ?? null);
	} catch (error) {
		if (error instanceof HttpError) return new Response(error.message, { status: error.status });
		throw error;
	}
}
