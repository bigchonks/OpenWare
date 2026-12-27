import type { JSX } from "solid-js";
import type { SpecBug } from "../api.ts";

const STATES = { met: "Met", open: "Open", fixed: "Fixed" };

/** A criterion or a bug: its title, whether it is done, and what has to happen. */
export function Scenario(props: {
	id: string;
	title: string;
	state: keyof typeof STATES;
	note?: string;
	children?: JSX.Element;
}) {
	return (
		<li class="scenario" classList={{ "scenario--done": props.state !== "open" }}>
			<h3>
				{props.title}
				<span class={`state state--${props.state}`}>{STATES[props.state]}</span>
			</h3>
			<p class="scenario__id">
				<code>{props.id}</code>
				{props.note}
			</p>
			{props.children}
		</li>
	);
}

export function Steps(props: { given: string; when: string; then: string }) {
	return (
		<dl class="steps">
			<dt>Given</dt>
			<dd>{props.given}</dd>
			<dt>When</dt>
			<dd>{props.when}</dd>
			<dt>Then</dt>
			<dd>{props.then}</dd>
		</dl>
	);
}

export function BugEntry(props: { bug: SpecBug }) {
	return (
		<Scenario
			id={props.bug.id}
			title={props.bug.summary}
			state={props.bug.fixed ? "fixed" : "open"}
			note={`, ${props.bug.severity} severity`}
		>
			<Steps given={props.bug.given} when={props.bug.when} then={props.bug.then} />
		</Scenario>
	);
}
