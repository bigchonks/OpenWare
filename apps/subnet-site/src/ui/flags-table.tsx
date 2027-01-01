import { Show } from "solid-js";
import type { Flag } from "../api.ts";
import { formatNumber, formatPercent } from "../format.ts";
import { appName } from "../names.ts";
import { Hotkey } from "./hotkey.tsx";
import { Keyed } from "./keyed.tsx";
import { ValueBar } from "./value-bar.tsx";

/** The miners whose submissions keep scoring less than they claim, and the claims behind it. */
export function FlagsTable(props: { flags: Flag[] }) {
	return (
		<Show when={props.flags.length > 0}>
			<div class="table-scroll">
				<table class="compact">
					<caption>Miners who claim more than they score</caption>
					<thead>
						<tr>
							<th scope="col">Coldkey</th>
							<th scope="col">Towards the blacklist</th>
							<th scope="col">Claimed and scored</th>
						</tr>
					</thead>
					<tbody>
						<Keyed each={props.flags} key={(flag) => flag.coldkey}>
							{(flag) => (
								<tr>
									<th scope="row">
										<Hotkey hotkey={flag().coldkey} />
									</th>
									<td>
										<Show when={!flag().blacklisted} fallback="Blacklisted">
											<ValueBar value={flag().share} label={formatPercent(flag().share)} />
										</Show>
									</td>
									<td>
										<ul class="flag-claims">
											<Keyed
												each={flag().claims}
												key={(claim) => claim.submission_id + claim.round}
											>
												{(claim) => (
													<li>
														Round {claim().round}, {appName(claim().project, undefined)}: claimed{" "}
														{formatNumber(claim().claim, 2)}, scored{" "}
														{formatNumber(claim().measured, 2)}
													</li>
												)}
											</Keyed>
										</ul>
									</td>
								</tr>
							)}
						</Keyed>
					</tbody>
				</table>
			</div>
		</Show>
	);
}
