import { For, Show } from "solid-js";
import type { ArgText, CommandText, ControlText } from "../api.ts";

/** Where a control is: its menus, its dialog, or empty for one that is always on show. */
export function controlPlace(control: ControlText): string {
	if (control.menu !== undefined) return `${control.menu.join(" > ")} menu`;
	return control.dialog === undefined ? "" : `${control.dialog} dialog`;
}

/** A setting's default with its range or options, as one phrase; empty for a plain argument. */
export function argFacts(arg: ArgText): string {
	const facts = [];
	if (arg.default !== undefined) facts.push(`default ${arg.default}`);
	if (arg.min !== undefined && arg.max !== undefined) facts.push(`${arg.min} to ${arg.max}`);
	if (arg.options !== undefined) facts.push(`one of ${arg.options.join(", ")}`);
	return facts.join("; ");
}

export function ControlTable(props: { controls: ControlText[] }) {
	return (
		<div class="table-scroll">
			<table>
				<thead>
					<tr>
						<th scope="col">Control</th>
						<th scope="col">Where</th>
						<th scope="col">Notes</th>
					</tr>
				</thead>
				<tbody>
					<For each={props.controls}>
						{(control) => (
							<tr>
								<th scope="row">
									{control.name || "No name"}
									<div class="hint">{control.role}</div>
								</th>
								<td>{controlPlace(control)}</td>
								<td>
									{control.note}
									<Show when={control.command}>
										<div class="hint">
											Runs <code>{control.command}</code>
										</div>
									</Show>
									<Show when={control.opens}>
										<div class="hint">Opens the {control.opens} dialog</div>
									</Show>
								</td>
							</tr>
						)}
					</For>
				</tbody>
			</table>
		</div>
	);
}

function CommandArgs(props: { args: ArgText[] }) {
	return (
		<dl class="args">
			<For each={props.args}>
				{(arg) => (
					<>
						<dt>
							<code>{arg.name}</code>
						</dt>
						<dd>
							{arg.about}
							<Show when={argFacts(arg)}>{(facts) => <span class="hint"> ({facts()})</span>}</Show>
						</dd>
					</>
				)}
			</For>
		</dl>
	);
}

export function CommandList(props: { commands: CommandText[] }) {
	return (
		<ul class="commands">
			<For each={props.commands}>
				{(command) => (
					<li>
						<h3>
							<code>{command.id}</code>
							<For each={command.shortcut ?? []}>{(keys) => <kbd>{keys}</kbd>}</For>
						</h3>
						<p>{command.summary}</p>
						<Show when={command.args}>{(args) => <CommandArgs args={args()} />}</Show>
						<Show when={command.result}>
							<p>Gives {command.result}</p>
						</Show>
						<Show when={command.presets}>
							{(presets) => <p>Presets: {presets().join(", ")}</p>}
						</Show>
					</li>
				)}
			</For>
		</ul>
	);
}
