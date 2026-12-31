import type { JsonValue } from "@openware/tool-sdk";
import type { HeadlessPlatform } from "@openware/tool-sdk/headless";
import {
	documentPackage,
	placeNow,
	type SharedPresentation,
	showShared,
} from "../../model/document.ts";
import { past } from "../../model/history.ts";
import { placeIn } from "../../model/keep-place.ts";
import { withPartsInUse } from "../../model/parts-in-use.ts";

/** What the session makes of its state, which others change too. */
export interface SessionStates {
	/** The state that the session would be saved with now. */
	state(): Promise<JsonValue>;
	/** Whether the presentation is still as a state that `state` gave. */
	isNow(state: JsonValue): boolean;
	/** The presentation that a changed state holds. `taken` is called once it is shown. */
	read(
		state: JsonValue,
		current: JsonValue,
	): Promise<SharedPresentation & { readonly taken: () => void }>;
	/** Called once what others changed is shown. */
	shown(): void;
}

/** The calls being answered. What others change waits for them, as each reads the presentation, may wait for a font or a picture, and then changes what it read. */
const turns = new Set<Promise<unknown>>();

/** Stops following what others change, or undefined while nothing is followed. */
let stop: (() => void) | undefined;

/** Does what a call asks while nothing that others change comes between. */
export async function takeTurn<Result>(action: () => Promise<Result>): Promise<Result> {
	const turn = action();
	turns.add(turn);
	try {
		return await turn;
	} finally {
		turns.delete(turn);
	}
}

/** Resolves once no call is being answered. */
async function turnsTaken(): Promise<void> {
	while (turns.size > 0) await Promise.allSettled(turns);
}

/** Shows what others changed, with the person where they were. Throws, and changes nothing, when it cannot be shown. */
function show(shared: SharedPresentation): void {
	const now = documentPackage();
	if (now === null) return;
	// What this person took out, such as a picture, is in what their steps began with.
	const before = past().map((step) => step.before.pack);
	const pack = withPartsInUse(shared.pack, [now, ...before.toReversed()]);
	showShared({ ...shared, pack }, placeIn(placeNow(), now, pack));
}

/** Has the presentation follow what others change in the session that `platform` keeps. */
export function followOthers({ session }: HeadlessPlatform, states: SessionStates): void {
	leaveOthers();
	stop = session.follow({
		async current() {
			await turnsTaken();
			return await states.state();
		},
		async apply(state, current) {
			const shared = await states.read(state, current);
			await turnsTaken();
			if (!states.isNow(current)) return false;
			show(shared);
			shared.taken();
			states.shown();
			return true;
		},
	});
}

/** Follows nobody from now on, as a session without a platform does. */
export function leaveOthers(): void {
	stop?.();
	stop = undefined;
	turns.clear();
}
