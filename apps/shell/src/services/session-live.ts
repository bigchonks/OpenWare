import type { JsonValue } from "@openware/tool-sdk";
import { ApiError } from "./api.ts";
import { type LiveEnd, LiveSession, type LiveStatus } from "./live-session.ts";
import type { Entry, SaveStatus } from "./session-entry.ts";
import { SHELL } from "./source.ts";
import { toastState } from "./toasts.ts";
import type { WorkSessionsApi } from "./work-sessions.ts";

/** How long a page that leaves a live room waits for its last changes to arrive. */
export const LEAVE_MS = 3_000;

const LIVE_STATUS: Record<LiveStatus["state"], SaveStatus> = {
	saving: "saving",
	saved: "saved",
	failed: "failed",
};

/** Works on a session's document in its live room from now on, with whoever else has it open. */
export function goLive(remote: WorkSessionsApi, entry: Entry): void {
	const base: JsonValue | undefined =
		entry.viewed === undefined ? entry.saver.saved() : entry.current();
	if (entry.live !== undefined || base === undefined) return;
	clearTimeout(entry.timer);
	// The app has it, and saves it again once it hears from the room.
	entry.pending = undefined;
	const { id } = entry;
	const shared = entry.viewed?.shared;
	entry.live = new LiveSession({
		connect: () => remote.connect(id, shared),
		base,
		sendFiles: (state) => entry.saver.sendAll(state),
		allowed: () =>
			remote.read(id, shared).then(
				() => true,
				(error: unknown) => !(error instanceof ApiError && [401, 404].includes(error.status)),
			),
		tell: (change) => entry.tell(change),
		place: entry.place,
		onPlaces: (people) => entry.tellPeople(people),
		onTitle: (title) => entry.setTitle(title),
		onPeople: (people) => entry.setPeople(people),
		onRole: (role) => entry.setCanEdit(role === "edit"),
		onFiles: (files) => entry.saver.learn(files),
		onStatus: (status) => {
			if (status.state === "failed") entry.setProblem(status.problem);
			entry.setStatus(entry.canEdit() ? LIVE_STATUS[status.state] : "view");
		},
		onEnd: (why) => endLive(entry, why),
	});
}

/** Goes on alone after the room closed to this page. */
function endLive(entry: Entry, why: LiveEnd): void {
	leaveSignedOut(entry);
	if (entry.viewed === undefined) return;
	const reason = {
		gone: "was deleted by its owner",
		"no-access": "is no longer shared with you",
		full: "has too many people in it, so you see it as it was when you opened it",
	}[why];
	toastState.show(SHELL, `${entry.title()} ${reason}.`, "error");
}

export function stopLive(entry: Entry): void {
	const { live } = entry;
	if (live === undefined) return;
	entry.live = undefined;
	entry.setPeople([]);
	entry.tellPeople([]);
	live.close();
	if (entry.viewed === undefined) void entry.saver.wentOn(live.shared());
}

/** Leaves the room as nobody is signed in any more. Another person's document stays on screen. */
export function leaveSignedOut(entry: Entry): void {
	stopLive(entry);
	if (entry.viewed === undefined) return;
	entry.setCanEdit(false);
	entry.setStatus("view");
}
