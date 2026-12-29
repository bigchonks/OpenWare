import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, Index, type JSX, onCleanup, Show } from "solid-js";
import type { CommentThread } from "../../../model/comments.ts";
import type { TextLook } from "../../../model/text-look.ts";
import { focusDocument } from "../../../shared/focus-document.ts";
import { segmentStyle } from "../../../shared/segment-style.ts";
import { commentParagraphs } from "../state.ts";
import "./comment-text.css";

/** A place in a comment's text. */
interface Spot {
	readonly paragraph: number;
	readonly offset: number;
}

/** How far a value is outside a stretch. */
function distance(value: number, from: number, to: number): number {
	return Math.max(from - value, value - to, 0);
}

/** How far a character is from a point of the window, and the offset at its edge that is nearer to it. */
interface NearCharacter {
	readonly down: number;
	readonly across: number;
	readonly offset: number;
}

/** The characters of a part of a paragraph, which starts at the offset it names. */
function charactersNear(part: HTMLElement, x: number, y: number): NearCharacter[] {
	const text = part.firstChild;
	if (text === null) return [];
	const start = Number(part.dataset.start);
	const range = document.createRange();
	return Array.from({ length: text.textContent?.length ?? 0 }, (_, at) => {
		range.setStart(text, at);
		range.setEnd(text, at + 1);
		const { left, right, top, bottom } = range.getBoundingClientRect();
		const edge = x > (left + right) / 2 ? 1 : 0;
		return {
			down: distance(y, top, bottom),
			across: distance(x, left, right),
			offset: start + at + edge,
		};
	});
}

/** The offset in a paragraph nearest to a point of the window. */
function offsetUnder(paragraph: HTMLElement, x: number, y: number): number {
	const parts = [...paragraph.querySelectorAll<HTMLElement>("[data-start]")];
	const [nearest] = parts
		.flatMap((part) => charactersNear(part, x, y))
		.sort((one, other) => one.down - other.down || one.across - other.across);
	return nearest?.offset ?? 0;
}

function spotUnder(root: HTMLElement, { clientX: x, clientY: y }: MouseEvent): Spot {
	const paragraphs = [...root.querySelectorAll<HTMLElement>("[data-paragraph]")];
	const [nearest] = paragraphs
		.map((paragraph) => {
			const { top, bottom } = paragraph.getBoundingClientRect();
			return { paragraph, away: distance(y, top, bottom) };
		})
		.sort((one, other) => one.away - other.away);
	if (nearest === undefined) return { paragraph: 1, offset: 0 };
	const { paragraph } = nearest;
	return { paragraph: Number(paragraph.dataset.paragraph), offset: offsetUnder(paragraph, x, y) };
}

function lookStyle(look: TextLook): JSX.CSSProperties {
	const { bold, italic } = look;
	const style = segmentStyle(look, { family: "", bold, italic }, []);
	return {
		"font-weight": bold ? "bold" : "normal",
		"font-style": italic ? "italic" : "normal",
		"text-decoration": style["text-decoration"],
	};
}

/** The cursor in a comment's text, which an input method opens its list beside. */
function Cursor() {
	return <span class="comment-text__cursor" data-cursor="" aria-hidden="true" />;
}

/** Has the pointer put the document's cursor in the text of the comment with a number, and select there. */
function pointerIn(session: HeadlessSession, comment: () => number) {
	let dragging = new AbortController();
	const stop = () => dragging.abort();
	const where = () => ({ in: { comment: comment() } });
	const startDragging = (root: HTMLElement, { paragraph, offset: start }: Spot) => {
		dragging = new AbortController();
		const { signal } = dragging;
		const onMove = (event: MouseEvent) => {
			const { paragraph: to, offset: end } = spotUnder(root, event);
			void session.run("text.select", { ...where(), paragraph, start, to, end });
		};
		document.addEventListener("pointermove", onMove, { signal });
		document.addEventListener("mouseup", stop, { signal });
	};
	const press = (event: MouseEvent & { currentTarget: HTMLElement }) => {
		if (event.button !== 0) return;
		event.preventDefault();
		event.stopPropagation();
		stop();
		focusDocument();
		const spot = spotUnder(event.currentTarget, event);
		if (event.detail > 1) {
			const unit = event.detail === 2 ? "word" : "paragraph";
			void session.run("select.unit", { ...where(), ...spot, unit });
			return;
		}
		void session.run("text.place", { ...where(), ...spot });
		startDragging(event.currentTarget, spot);
	};
	return { press, stop };
}

/** The text of a thread's first comment, where a click puts the document's cursor and dragging selects. */
export function CommentText(props: { session: HeadlessSession; thread: CommentThread }) {
	const paragraphs = createMemo(() => commentParagraphs(props.thread));
	const pointer = pointerIn(props.session, () => props.thread.number);
	onCleanup(pointer.stop);
	return (
		<div class="comment-text" role="none" onMouseDown={pointer.press}>
			<Index each={paragraphs()}>
				{(paragraph) => (
					<p data-paragraph={paragraph().number}>
						<Index each={paragraph().parts}>
							{(part) => (
								<>
									<Show when={part().start === paragraph().cursor}>
										<Cursor />
									</Show>
									<span
										data-start={part().start}
										classList={{ "comment-text__selected": part().isSelected }}
										style={lookStyle(part().look)}
									>
										{part().text.replaceAll("\v", "\n")}
									</span>
								</>
							)}
						</Index>
						<Show when={paragraph().cursor === paragraph().length}>
							<Cursor />
						</Show>
					</p>
				)}
			</Index>
		</div>
	);
}
