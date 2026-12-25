import { createStore, produce, reconcile, type SetStoreFunction } from "solid-js/store";

export type Part =
	| { kind: "text"; text: string }
	| { kind: "question"; id: number; text: string; answer: "waiting" | "allowed" | "declined" };

/** One request of the person, and what the assistant wrote and did for it, in order. */
export interface Turn {
	id: number;
	request: string;
	files: string[];
	parts: Part[];
	/** What the assistant is doing, in words, while it writes nothing. Empty while it writes. */
	doing: string;
	state: "working" | "done" | "stopped" | "failed";
	/** Why it failed, in words for the person. */
	problem: string;
	/** Trying again cannot help, as the month's credits are used. */
	final: boolean;
}

export const THINKING = "Thinking";

/** Ends what a stopped turn was in the middle of. */
export function settle(turn: Turn): void {
	if (turn.state === "working") turn.state = "stopped";
	for (const part of turn.parts) {
		if (part.kind === "question" && part.answer === "waiting") part.answer = "declined";
	}
}

/** What the person sees of a conversation. Every change but `start` is to the last turn. */
export class Transcript {
	readonly turns: Turn[];
	private readonly set: SetStoreFunction<Turn[]>;
	private readonly waiting = new Map<number, (allowed: boolean) => void>();
	private numbers: number;

	constructor(kept: Turn[]) {
		const [turns, set] = createStore<Turn[]>(kept);
		this.turns = turns;
		this.set = set;
		this.numbers = Math.max(0, ...kept.map((turn) => turn.id));
	}

	change(alter: (turn: Turn) => void): void {
		if (this.turns.length > 0) this.set(this.turns.length - 1, produce(alter));
	}

	start(request: string, files: string[]): void {
		this.numbers += 1;
		const turn = {
			id: this.numbers,
			request,
			files,
			parts: [],
			doing: THINKING,
			problem: "",
			final: false,
		};
		this.set(this.turns.length, { ...turn, state: "working" });
	}

	write(text: string): void {
		this.change((turn) => {
			const part = turn.parts.at(-1);
			const goesOn = turn.doing === "";
			turn.doing = "";
			if (goesOn && part?.kind === "text") part.text += text;
			else turn.parts.push({ kind: "text", text });
		});
	}

	/** Says what is being done, in place of what was said before. */
	act(doing: string): void {
		this.change((turn) => {
			turn.doing = doing;
		});
	}

	/** Puts a question to the person and waits for the answer. */
	ask(text: string, signal: AbortSignal): Promise<boolean> {
		this.numbers += 1;
		const id = this.numbers;
		this.change((turn) => turn.parts.push({ kind: "question", id, text, answer: "waiting" }));
		return new Promise((resolve, reject) => {
			signal.addEventListener("abort", () => reject(signal.reason), { once: true });
			this.waiting.set(id, resolve);
		});
	}

	answer(id: number, allowed: boolean): void {
		this.change((turn) => {
			const part = turn.parts.find((entry) => entry.kind === "question" && entry.id === id);
			if (part?.kind === "question") part.answer = allowed ? "allowed" : "declined";
		});
		this.waiting.get(id)?.(allowed);
		this.waiting.delete(id);
	}

	clear(): void {
		this.waiting.clear();
		this.set(reconcile([]));
	}
}
