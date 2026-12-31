import { Zip, ZipPassThrough } from "fflate";
import { type AccountsContext, limited, type Route, signedIn } from "./context.ts";
import { creditsOf } from "./credits.ts";
import { confirmPassword, notify } from "./email-auth.ts";
import { streamOf } from "./file-cipher.ts";
import type { FolderRecord } from "./folder-store.ts";
import { HttpError, json, readJson, sessionCookie, stringField } from "./http.ts";
import { emails, normalizeEmail } from "./mail.ts";
import type { User } from "./store.ts";
import { fileName, sessionFileName, workSessionName } from "./user-files.ts";

/** Files asked for ahead of the one being sent, as a Worker keeps few connections open at once. */
const AHEAD = 4;
/** The longest name in the download, so that it can be unpacked on any computer. */
const NAME_LENGTH = 150;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

interface Entry {
	path: string;
	modifiedAt: number;
	/** The name the contents are stored under. */
	stored: string;
}

/** Names inside one folder of the download: safe on every system, and no two the same. */
class Names {
	private readonly taken = new Set<string>();

	add(name: string, extension = ""): string {
		const safe =
			// biome-ignore lint/suspicious/noControlCharactersInRegex: they are what is taken out.
			name.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, "_").replace(/^[. ]+|[. ]+$/g, "") ||
			"Untitled";
		const whole = `${RESERVED.test(safe) ? "_" : ""}${safe}${extension}`;
		const dot = whole.lastIndexOf(".");
		const end = dot > 0 && whole.length - dot <= 16 ? whole.slice(dot) : "";
		const start = [...whole.slice(0, whole.length - end.length)].slice(0, NAME_LENGTH).join("");
		for (let copy = 1; ; copy++) {
			const candidate = `${start}${copy === 1 ? "" : ` (${copy})`}${end}`;
			if (this.taken.has(candidate.toLowerCase())) continue;
			this.taken.add(candidate.toLowerCase());
			return candidate;
		}
	}
}

/** What the account is, beside its files. */
async function details(context: AccountsContext, user: User) {
	return {
		name: user.displayName,
		email: user.email,
		google: await context.store.identityEmail(user.id, "google"),
		plan: user.plan,
		created: user.createdAt.toISOString(),
		credits: await creditsOf(context, user),
		signedInApps: await context.store.appSessions(user.id),
		sharedByYou: await context.store.sharing.byUser(user.id),
		sharedWithYou: (await context.store.sharing.withAddress(user.email)).map(
			({ title, tool, owner }) => ({ title, tool, owner }),
		),
	};
}

/** One folder of the download: where it is, and the names in it. */
class Place {
	private readonly names = new Names();
	private readonly path: string;

	constructor(path: string) {
		this.path = path;
	}

	add(name: string): string {
		return `${this.path}/${this.names.add(name)}`;
	}
}

/** Where the download has each of the person's folders. */
function folderPaths(folders: FolderRecord[]): (id: string | null) => Place {
	const top = new Place("Files");
	const places = new Map<string, Place>();
	const placeOf = (id: string | null): Place => {
		const folder = folders.find((candidate) => candidate.id === id);
		if (folder === undefined) return top;
		const known = places.get(folder.id);
		if (known !== undefined) return known;
		const place = new Place(placeOf(folder.parent).add(folder.name));
		places.set(folder.id, place);
		return place;
	};
	return placeOf;
}

/** Each document's state, and the files in it in a folder beside it. */
async function sessionEntries(context: AccountsContext, user: User): Promise<Entry[]> {
	const names = new Names();
	const entries: Entry[] = [];
	const files = await context.store.sessions.allFiles(user.id);
	for (const { id, title, tool, modifiedAt } of await context.store.sessions.all(user.id)) {
		const path = `Sessions/${names.add(`${title} (${tool})`, ".json")}`;
		entries.push({ path, modifiedAt, stored: workSessionName(user.id, id) });
		const place = new Place(`${path.slice(0, -".json".length)} files`);
		for (const file of files.get(id) ?? []) {
			const name = file.path.slice(file.path.lastIndexOf("/") + 1);
			entries.push({
				path: place.add(name),
				modifiedAt,
				stored: sessionFileName(user.id, file.id),
			});
		}
	}
	return entries;
}

async function entriesOf(context: AccountsContext, user: User): Promise<Entry[]> {
	const folders = folderPaths(await context.store.folders.all(user.id));
	return [
		...(await context.store.files(user.id)).map((file) => ({
			path: folders(file.folder).add(file.name),
			modifiedAt: file.modifiedAt,
			stored: fileName(user.id, file.id),
		})),
		...(await sessionEntries(context, user)),
	];
}

/** Each entry with its contents, or null in their place when they could not be opened. */
async function* contentsOf(context: AccountsContext, entries: Entry[]) {
	const asked: { entry: Entry; contents: Promise<ReadableStream<Uint8Array> | null> }[] = [];
	const ask = (entry: Entry) => ({
		entry,
		contents: context.files.get(entry.stored).catch((error: unknown) => {
			console.error(`${entry.stored} is not in the download:`, error);
			return null;
		}),
	});
	const waiting = entries.values();
	try {
		for (;;) {
			while (asked.length < AHEAD) {
				const { done, value } = waiting.next();
				if (done) break;
				asked.push(ask(value));
			}
			const next = asked.shift();
			if (next === undefined) return;
			yield { entry: next.entry, contents: await next.contents };
		}
	} finally {
		for (const { contents } of asked) await (await contents)?.cancel().catch(() => {});
	}
}

async function* zipped(
	context: AccountsContext,
	about: unknown,
	entries: Entry[],
): AsyncGenerator<Uint8Array> {
	const made: Uint8Array[] = [];
	const archive = new Zip((error, chunk) => {
		if (error !== null) throw error;
		made.push(chunk);
	});
	const start = (path: string, modifiedAt: number) => {
		const file = new ZipPassThrough(path);
		file.mtime = modifiedAt;
		archive.add(file);
		return file;
	};
	const text = (path: string, contents: string) =>
		start(path, Date.now()).push(new TextEncoder().encode(contents), true);

	text("Account.json", `${JSON.stringify(about, null, "\t")}\n`);
	const missing: string[] = [];
	for await (const { entry, contents } of contentsOf(context, entries)) {
		if (contents === null) {
			missing.push(entry.path);
			continue;
		}
		const file = start(entry.path, entry.modifiedAt);
		for await (const chunk of contents) {
			file.push(chunk);
			yield* made.splice(0);
		}
		file.push(new Uint8Array(0), true);
	}
	if (missing.length > 0)
		text(
			"Missing files.txt",
			`These could not be opened just now. Download your data again to get them.\n\n${missing.join("\n")}\n`,
		);
	archive.end();
	yield* made.splice(0);
}

/** Everything the account holds as one ZIP file, made while it is sent. */
async function download(context: AccountsContext, request: Request): Promise<Response> {
	const user = await signedIn(context, request);
	await limited(context, `download:${user.id}`);
	// All that comes from the database is read first: its connection ends with this answer.
	const about = await details(context, user);
	const entries = await entriesOf(context, user);
	const day = new Date().toISOString().slice(0, 10);
	return new Response(streamOf(zipped(context, about, entries)), {
		headers: {
			"Content-Type": "application/zip",
			"Content-Disposition": `attachment; filename="openware-${day}.zip"`,
			"X-Content-Type-Options": "nosniff",
			"Cache-Control": "private, no-store",
		},
	});
}

/**
 * Deletes the account and everything it holds. An account with a password gives it; any other, which
 * signs in with Google alone, gives its address.
 */
async function remove(context: AccountsContext, request: Request): Promise<Response> {
	const user = await signedIn(context, request);
	const body = await readJson(request);
	if (user.hasPassword) await confirmPassword(context, user, body, "password");
	else if (normalizeEmail(stringField(body, "email", 254)) !== user.email)
		throw new HttpError(400, "VERIFICATION_FAILED", "That is not the address of this account");
	await context.store.deleteAccount(user.id, () => context.files.deleteAccount(user.id));
	await context.hubs?.ask(user.id, "gone");
	await notify(context, emails.accountDeleted(user.email));
	return json(204, null, {
		"Set-Cookie": sessionCookie(null, 0, context.config.secureCookies),
	});
}

export const DATA_ROUTES: Record<string, Route> = {
	"GET /api/account/data": download,
	"DELETE /api/account": remove,
};
