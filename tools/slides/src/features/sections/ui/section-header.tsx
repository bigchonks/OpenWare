import { ChevronDown, ChevronRight } from "lucide-solid";
import { createUniqueId, Show } from "solid-js";
import { sections } from "../../../model/document.ts";
import type { Section } from "../../../model/sections.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { view } from "../../../model/view.ts";
import { t } from "../../../text.ts";
import { isCollapsed } from "../state.ts";
import "./section-header.css";

/** Selects a section's slides, the last of which becomes the current one. */
function selectSlides(session: Session, { slides }: Section): void {
	const [first, last] = [slides[0], slides.at(-1)];
	if (first === undefined) return;
	runCommand(session, "slide.select", { slide: first });
	if (last !== first) runCommand(session, "slide.select", { slide: last, mode: "range" });
}

/** The header before a section's slides, with its name, and its number of slides in the Slide Sorter and while it is collapsed. */
function Header(props: { session: Session; section: Section; position: number }) {
	const countId = createUniqueId();
	const collapsed = () => isCollapsed(props.section);
	const count = () => props.section.slides.length;
	const showsCount = () => collapsed() || view() === "slide-sorter";
	const collapse = (on: boolean) =>
		runCommand(props.session, "section.collapse", { section: props.position, on });
	const onClick = (event: MouseEvent & { target: Element }) => {
		if (event.target.closest(".section-header__arrow") !== null) collapse(!collapsed());
		else selectSlides(props.session, props.section);
	};
	const onKeyDown = (event: KeyboardEvent) => {
		const actions: Readonly<Record<string, () => void>> = {
			Enter: () => selectSlides(props.session, props.section),
			" ": () => selectSlides(props.session, props.section),
			ArrowLeft: () => collapse(true),
			ArrowRight: () => collapse(false),
		};
		const action = event.ctrlKey || event.metaKey ? undefined : actions[event.key];
		if (action === undefined) return;
		event.preventDefault();
		action();
	};
	// The arrow is no button of its own, as a list of slides may hold none: Left and Right Arrow do what it does.
	return (
		<fieldset
			class="section-header"
			aria-label={props.section.name}
			aria-describedby={showsCount() ? countId : undefined}
			tabindex="0"
			draggable={true}
			// The slides that do not show still count for the numbers of those after them.
			style={{ "counter-increment": `slide ${collapsed() ? count() : 0}` }}
			onClick={onClick}
			onKeyDown={onKeyDown}
		>
			<span class="section-header__arrow" aria-hidden="true">
				<Show when={collapsed()} fallback={<ChevronDown size={16} strokeWidth={1.5} />}>
					<ChevronRight size={16} strokeWidth={1.5} />
				</Show>
			</span>
			<span class="section-header__name" title={props.section.name}>
				{props.section.name}
			</span>
			<Show when={showsCount()}>
				<span id={countId} class="section-header__count">
					{t("section.count", { count: count() })}
				</span>
			</Show>
		</fieldset>
	);
}

/** The header of the section with the id `id`, which stays while the section changes. */
export function SectionHeader(props: { session: Session; id: string }) {
	const place = () => sections().findIndex((section) => section.id === props.id);
	return (
		<Show when={sections()[place()]}>
			{(section) => <Header session={props.session} section={section()} position={place() + 1} />}
		</Show>
	);
}
