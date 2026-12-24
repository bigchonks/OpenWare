import { createEffect, createMemo, For, Match, on, Show, Switch } from "solid-js";
import { conversation } from "../../services/assistant/conversation.ts";
import type { Part, Turn } from "../../services/assistant/transcript.ts";
import { inOpenwareApp } from "../../services/desktop-window.ts";
import { askProgram } from "../../services/window-program.ts";
import { AlertIcon, CheckIcon, FileIcon } from "../icons.tsx";
import { type Block, blocksOf, type Span } from "./answer-text.ts";

function Spans(props: { spans: Span[] }) {
	return (
		<For each={props.spans}>
			{(span) => (
				<Switch fallback={span.text}>
					<Match when={span.style === "bold"}>
						<strong>{span.text}</strong>
					</Match>
					<Match when={span.style === "code"}>
						<code>{span.text}</code>
					</Match>
				</Switch>
			)}
		</For>
	);
}

function AnswerBlock(props: { block: Block }) {
	const items = (list: Extract<Block, { kind: "list" }>) => (
		<For each={list.items}>
			{(item) => (
				<li>
					<Spans spans={item} />
				</li>
			)}
		</For>
	);
	return (
		<Switch>
			<Match when={props.block.kind === "paragraph" && props.block}>
				{(paragraph) => (
					<p>
						<For each={paragraph().lines}>
							{(line, index) => (
								<>
									<Show when={index() > 0}>
										<br />
									</Show>
									<Spans spans={line} />
								</>
							)}
						</For>
					</p>
				)}
			</Match>
			<Match when={props.block.kind === "list" && props.block}>
				{(list) => (list().ordered ? <ol>{items(list())}</ol> : <ul>{items(list())}</ul>)}
			</Match>
		</Switch>
	);
}

function Action(props: { part: Extract<Part, { kind: "action" }> }) {
	return (
		<p class="assistant-action" data-state={props.part.state}>
			<Switch>
				<Match when={props.part.state === "working"}>
					<span class="spinner" aria-hidden="true" />
				</Match>
				<Match when={props.part.state === "done"}>
					<CheckIcon size={14} />
				</Match>
				<Match when={props.part.state === "failed"}>
					<AlertIcon size={14} />
				</Match>
			</Switch>
			{props.part.label}
			<Show when={props.part.state === "failed"}>
				<span class="visually-hidden"> (did not work)</span>
			</Show>
		</p>
	);
}

function Question(props: { part: Extract<Part, { kind: "question" }> }) {
	let allow: HTMLButtonElement | undefined;
	// The person has to answer before anything goes on, so the choice is brought to them.
	createEffect(() => {
		if (props.part.answer !== "waiting") return;
		allow?.focus({ preventScroll: true });
		// The window of the app it works in may cover this one.
		if (inOpenwareApp() && !document.hasFocus()) askProgram("POST", "/attention").catch(() => {});
	});
	const answer = (allowed: boolean) => conversation.answer(props.part.id, allowed);
	return (
		<fieldset class="assistant-question">
			<legend>{props.part.text}</legend>
			<Show
				when={props.part.answer === "waiting"}
				fallback={
					<p class="assistant-question__answer">
						{props.part.answer === "allowed" ? "You allowed this." : "You did not allow this."}
					</p>
				}
			>
				<button
					ref={allow}
					type="button"
					class="button button--small button--primary"
					onClick={() => answer(true)}
				>
					Allow
				</button>
				<button
					type="button"
					class="button button--small button--secondary"
					onClick={() => answer(false)}
				>
					Don't allow
				</button>
			</Show>
		</fieldset>
	);
}

function PartView(props: { part: Part }) {
	const blocks = createMemo(() => (props.part.kind === "text" ? blocksOf(props.part.text) : []));
	return (
		<Switch>
			<Match when={props.part.kind === "text"}>
				<div class="assistant-answer">
					<For each={blocks()}>{(block) => <AnswerBlock block={block} />}</For>
				</div>
			</Match>
			<Match when={props.part.kind === "action" && props.part}>
				{(part) => <Action part={part()} />}
			</Match>
			<Match when={props.part.kind === "question" && props.part}>
				{(part) => <Question part={part()} />}
			</Match>
		</Switch>
	);
}

/** Between the request and the first word, or between two steps, there is nothing else to see. */
const quiet = (turn: Turn): boolean => {
	const last = turn.parts.at(-1);
	return turn.state === "working" && (last === undefined || last.kind !== "text") && !busy(last);
};
const busy = (part: Part | undefined): boolean =>
	(part?.kind === "action" && part.state === "working") ||
	(part?.kind === "question" && part.answer === "waiting");

function TurnView(props: { turn: Turn }) {
	return (
		<li class="assistant-turn">
			<div class="assistant-request">
				<p>{props.turn.request}</p>
				<For each={props.turn.files}>
					{(name) => (
						<span class="assistant-file">
							<FileIcon size={14} />
							{name}
						</span>
					)}
				</For>
			</div>
			<For each={props.turn.parts}>{(part) => <PartView part={part} />}</For>
			<Show when={quiet(props.turn)}>
				<p class="assistant-action" data-state="working">
					<span class="spinner" aria-hidden="true" />
					Thinking
				</p>
			</Show>
			<Show when={props.turn.state === "stopped"}>
				<p class="assistant-note">You stopped this.</p>
			</Show>
			<Show when={props.turn.state === "failed"}>
				<div class="assistant-problem" role="alert">
					<p>{props.turn.problem}.</p>
					<Show when={!props.turn.final}>
						<button
							type="button"
							class="button button--small button--secondary"
							onClick={() => conversation.retry()}
						>
							Try again
						</button>
					</Show>
				</div>
			</Show>
		</li>
	);
}

/** The conversation, kept scrolled to its end while the person has not scrolled up. */
export function TranscriptView() {
	let list: HTMLOListElement | undefined;
	let following = true;
	const NEAR = 48;
	const atEnd = () => {
		if (list === undefined) return true;
		return list.scrollHeight - list.scrollTop - list.clientHeight < NEAR;
	};
	const newest = () => {
		const turn = conversation.turns.at(-1);
		const part = turn?.parts.at(-1);
		return `${turn?.id} ${turn?.state} ${turn?.parts.length} ${part?.kind === "text" ? part.text.length : ""}`;
	};
	createEffect(
		on(
			() => conversation.turns.length,
			() => {
				following = true;
			},
		),
	);
	createEffect(
		on(newest, () => {
			if (following && list !== undefined) list.scrollTop = list.scrollHeight;
		}),
	);
	return (
		<ol
			ref={list}
			class="assistant-transcript"
			aria-label="Conversation"
			aria-live="polite"
			aria-busy={conversation.working()}
			onScroll={() => {
				following = atEnd();
			}}
		>
			<For each={conversation.turns}>{(turn) => <TurnView turn={turn} />}</For>
		</ol>
	);
}
