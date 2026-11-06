import { themeFor } from "@suite/tool-sdk";
import { For, Show } from "solid-js";
import { type ThemePreference, themeState } from "../../services/theme.ts";

type Mode = "light" | "dark";

const OPTIONS: { value: ThemePreference; label: string }[] = [
	{ value: "system", label: "System" },
	{ value: "light", label: "Light" },
	{ value: "dark", label: "Dark" },
];

const PREVIEW_TOKENS = [
	"bg",
	"surface",
	"border",
	"text",
	"text-muted",
	"accent-fill",
	"surface-hover",
] as const;

/** A preview draws with the theme it shows, whatever the page's own theme is. */
function previewColours(mode: Mode): Record<string, string> {
	const tokens = themeFor(mode).tokens;
	return Object.fromEntries(
		PREVIEW_TOKENS.map((name) => [`--preview-${name}`, tokens[name] ?? ""]),
	);
}

function Preview(props: { mode: Mode; half?: boolean }) {
	return (
		<span
			class={props.half === true ? "theme-preview theme-preview--half" : "theme-preview"}
			style={previewColours(props.mode)}
		>
			<span class="theme-preview__bar">
				<span class="theme-preview__mark" />
				<span class="theme-preview__line theme-preview__line--nav" />
			</span>
			<span class="theme-preview__body">
				<span class="theme-preview__line theme-preview__line--title" />
				<span class="theme-preview__cards">
					<span class="theme-preview__card">
						<span class="theme-preview__tile" />
						<span class="theme-preview__line" />
						<span class="theme-preview__line theme-preview__line--muted" />
					</span>
					<span class="theme-preview__card">
						<span class="theme-preview__tile theme-preview__tile--quiet" />
						<span class="theme-preview__line" />
						<span class="theme-preview__line theme-preview__line--muted" />
					</span>
				</span>
			</span>
		</span>
	);
}

/**
 * The colour theme as radio cards with previews. It changes the same setting as the Theme select in
 * the page header, which stays the only control whose label mentions the theme.
 */
export function ThemeOptions() {
	return (
		<fieldset class="theme-options">
			<legend class="theme-options__legend">Colour theme</legend>
			<div class="theme-options__list">
				<For each={OPTIONS}>
					{(option) => (
						<label class="theme-option">
							<span class="theme-option__preview" aria-hidden="true">
								<Show
									when={option.value === "system"}
									fallback={<Preview mode={option.value === "light" ? "light" : "dark"} />}
								>
									<Preview mode="light" />
									<Preview mode="dark" half />
								</Show>
							</span>
							<span class="theme-option__footer">
								<input
									type="radio"
									name="colour-theme"
									value={option.value}
									checked={themeState.preference() === option.value}
									onChange={() => themeState.setPreference(option.value)}
								/>
								{option.label}
							</span>
						</label>
					)}
				</For>
			</div>
		</fieldset>
	);
}
