import { For, Show } from "solid-js";
import { CAPABILITY_TEXT } from "../capabilities.ts";
import type { ShellTool } from "../releases.ts";
import { Link } from "./link.tsx";

export function ToolAbout(props: { tool: ShellTool }) {
	return (
		<article class="page" aria-labelledby="about-heading">
			<h1 id="about-heading">{props.tool.name}</h1>
			<Show when={props.tool.description !== ""}>
				<p class="lead">{props.tool.description}</p>
			</Show>
			<p>
				<Link href={`/t/${props.tool.id}`} class="button button--primary">
					Open {props.tool.name}
				</Link>
			</p>
			<h2>What this tool can do</h2>
			<Show
				when={props.tool.capabilities.length > 0}
				fallback={<p>Nothing outside its own page.</p>}
			>
				<ul class="plain-list">
					<For each={props.tool.capabilities}>
						{(capability) => <li>{CAPABILITY_TEXT[capability]}</li>}
					</For>
				</ul>
			</Show>
			<p class="muted">Files you open stay in your browser unless the list above says otherwise.</p>
			<h2>Version</h2>
			<dl class="facts">
				<dt>Build</dt>
				<dd>
					<code>{props.tool.build.slice(0, 12)}</code>
				</dd>
				<dt>Source commit</dt>
				<dd>
					<code>{props.tool.commit.slice(0, 12)}</code>
				</dd>
			</dl>
		</article>
	);
}
