import type { Openware, OtherPerson } from "@openware/tool-sdk";
import { mergeStates } from "@openware/tool-sdk/merge";
import { createSignal } from "solid-js";
import { sharedDocument } from "../../model/document.ts";
import { attempt } from "../../shared/attempt.ts";

/** The notes before and after one change of this person. */
interface Step {
	before: string;
	after: string;
}

/** Where a person is while they write in the notes. */
const NOTES = "notes";

/** Notes that several people write at once. Undo takes back this person's changes alone. */
export function createNotesState(openware: Openware) {
	const document = sharedDocument(openware);
	const [steps, setSteps] = createSignal<Step[]>([]);
	const [error, setError] = createSignal<string | null>(null);
	const [others, setOthers] = createSignal<readonly OtherPerson[]>([]);
	openware.session.onPeople(setOthers);
	const notes = () => document.now().notes ?? "";
	return {
		notes,
		error,
		/** The other people who are in the notes now. */
		writers: () => others().filter(({ place }) => place === NOTES),
		/** Tells the others whether this person is in the notes. */
		enter: (isIn: boolean) => openware.session.showPlace(isIn ? NOTES : null),
		canUndo: () => steps().length > 0,
		load: () => attempt(async () => void (await document.load()), setError),
		write: (after: string) =>
			attempt(async () => {
				const before = notes();
				if (after === before) return;
				setSteps((made) => [...made, { before, after }]);
				await document.change({ notes: after });
			}, setError),
		/** Takes back the last change, and leaves what others wrote since. */
		undo: () =>
			attempt(async () => {
				const step = steps().at(-1);
				if (step === undefined) return;
				setSteps((made) => made.slice(0, -1));
				const without = mergeStates(step.after, step.before, notes());
				await document.change({ notes: String(without) });
			}, setError),
	};
}
