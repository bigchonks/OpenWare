interface Deletion {
	readonly unit: "character" | "word";
	readonly direction: "forward" | "back";
}

const DELETIONS: Readonly<Record<string, Deletion>> = {
	deleteContentBackward: { unit: "character", direction: "back" },
	deleteContentForward: { unit: "character", direction: "forward" },
	deleteWordBackward: { unit: "word", direction: "back" },
	deleteWordForward: { unit: "word", direction: "forward" },
};

/** What Backspace or Delete, alone or with Ctrl, deletes, for the inputType of the InputEvent it causes; undefined for any other. */
export function keyDeletion(inputType: string): Deletion | undefined {
	return DELETIONS[inputType];
}
