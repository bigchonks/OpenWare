import type { Openware } from "@openware/tool-sdk";
import { createSignal } from "solid-js";
import { namedChoices } from "../../../shared/named-choices.ts";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { t } from "../../../text.ts";
import { chooseSound, SOUND_CHOICES, type SoundChoice, type TypedTiming } from "../state.ts";

/** What the list of sounds holds besides those it offers by name: the sound of a file, and the choice of another file. */
type ListedSound = SoundChoice | "file" | "other";

/** What the list shows, with the name of a file's sound where that is the one chosen. */
function listedSounds(fileSound: string | undefined): { value: ListedSound; label: string }[] {
	return [
		...namedChoices(SOUND_CHOICES, (sound) => t(`sound.${sound}`)),
		...(fileSound === undefined ? [] : [{ value: "file" as const, label: fileSound }]),
		{ value: "other", label: t("timing.other-sound") },
	];
}

/** The list of sounds. Other Sound asks for a file, and leaves the sound as it is when none is chosen. */
export function SoundField(props: {
	openware: Openware;
	sound: string;
	onChange: (sound: Pick<TypedTiming, "sound" | "files">) => void;
}) {
	const [isAsking, setAsking] = createSignal(false);
	const offered = () => SOUND_CHOICES.find((each) => each === props.sound);
	const askForFile = async () => {
		setAsking(true);
		const file = await chooseSound(props.openware);
		if (file !== undefined) props.onChange({ files: [file] });
		setAsking(false);
	};
	const choose = (sound: ListedSound) => {
		if (sound === "other") void askForFile();
		else if (sound !== "file") props.onChange({ sound });
	};
	return (
		<ChoiceField
			label={t("timing.sound")}
			value={isAsking() ? "other" : (offered() ?? "file")}
			choices={listedSounds(offered() === undefined ? props.sound : undefined)}
			onChange={choose}
		/>
	);
}
