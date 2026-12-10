//! Preferences: the settings kept between sessions, page by page as the Preferences dialog shows
//! them, and their values now. Each setting's key is its label in camelCase without the unit.

use crate::model::field::{Choices, Field, checked, number};
use crate::model::settings;
use crate::shared::json::Json;

/// The setting the values are kept under among the settings of the tool.
const KEPT: &str = "preferences";

/// A page of the Preferences dialog: the name of its tab and its settings, in order. The Audio
/// Settings page also shows Audio Setup's devices and the project rate, which the project and
/// the devices keep, and each folder of the Directories page has a Browse button.
pub struct Page {
    pub name: &'static str,
    pub fields: &'static [Field],
}

/// The sample rates offered, in Hz.
pub const RATES: Choices = &[
    ("8000 Hz", "8000"),
    ("11025 Hz", "11025"),
    ("16000 Hz", "16000"),
    ("22050 Hz", "22050"),
    ("32000 Hz", "32000"),
    ("44100 Hz", "44100"),
    ("48000 Hz", "48000"),
    ("88200 Hz", "88200"),
    ("96000 Hz", "96000"),
    ("176400 Hz", "176400"),
    ("192000 Hz", "192000"),
    ("352800 Hz", "352800"),
    ("384000 Hz", "384000"),
];

/// Project sample rate on the Audio Settings page, which sets the rate of the open project.
pub const PROJECT_RATE: Field = Field::choice("projectSampleRate", "Project sample rate", RATES);

const AUDIO_SETTINGS: [Field; 4] = [
    Field::choice("defaultSampleRate", "Default sample rate", RATES).at(5.0),
    Field::choice(
        "defaultSampleFormat",
        "Default sample format",
        &[
            ("16-bit PCM", "pcm16"),
            ("24-bit PCM", "pcm24"),
            ("32-bit float", "float32"),
        ],
    )
    .at(2.0),
    Field::number("bufferLength", "Buffer length (ms)", (5.0, 1000.0))
        .at(100.0)
        .plain()
        .whole(),
    Field::number(
        "latencyCompensation",
        "Latency compensation (ms)",
        (-1000.0, 1000.0),
    )
    .at(-130.0)
    .plain()
    .whole(),
];

const PLAYBACK: [Field; 7] = [
    seconds("effectsPreviewLength", "Effects preview length (s)", 6.0),
    seconds("cutPreviewBefore", "Cut preview before (s)", 2.0),
    seconds("cutPreviewAfter", "Cut preview after (s)", 1.0),
    seconds("shortSeekPeriod", "Short seek period (s)", 1.0),
    seconds("longSeekPeriod", "Long seek period (s)", 15.0),
    Field::switch("microFades", "Micro-fades"),
    Field::switch("alwaysScrubUnpinned", "Always scrub unpinned").at(1.0),
];

/// Hear other tracks while recording, on the Recording page: recording sends the other tracks to
/// the playback device.
pub const HEAR_OTHER_TRACKS: &str = "hearOtherTracksWhileRecording";
/// Audible input monitoring, on the Recording page: recording sends what it takes in to the
/// playback device.
pub const INPUT_MONITORING: &str = "audibleInputMonitoring";
/// Record on a new track, on the Recording page: Record behaves as Record New Track.
pub const RECORD_ON_NEW_TRACK: &str = "recordOnANewTrack";
/// Detect dropouts, on the Recording page: input the device drops becomes silence marked by a
/// label.
pub const DETECT_DROPOUTS: &str = "detectDropouts";
/// Sound activated recording, on the Recording page: recording pauses while the input is quieter
/// than the Sound activation level.
pub const SOUND_ACTIVATED: &str = "soundActivatedRecording";
/// Sound activation level, on the Recording page and in the Sound Activated Record dialog.
pub const ACTIVATION_LEVEL: Field = Field::number(
    "soundActivationLevel",
    "Sound activation level (dB)",
    (-60.0, 0.0),
)
.at(-50.0)
.whole();
/// Custom Track Name, on the Recording page: recorded tracks are named with the With text in
/// place of the Default audio track name.
pub const CUSTOM_TRACK_NAME: &str = "customTrackName";
/// With, the name Custom Track Name gives recorded tracks.
pub const CUSTOM_NAME: &str = "with";
/// Track Number, System Date and System Time, which follow a recorded track's name.
pub const NAME_PARTS: [&str; 3] = ["trackNumber", "systemDate", "systemTime"];
/// Pre-roll, on the Recording page: how long Punch and Roll Record plays before the cursor.
pub const PRE_ROLL: Field = seconds("preRoll", "Pre-roll (seconds)", 5.0);
/// Crossfade, on the Recording page: how long Punch and Roll Record fades from the audio after
/// the cursor into the recording, in milliseconds.
pub const CROSSFADE: Field = Field::number("crossfade", "Crossfade (milliseconds)", (0.0, 1000.0))
    .at(10.0)
    .plain()
    .whole();

const RECORDING: [Field; 13] = [
    Field::switch(HEAR_OTHER_TRACKS, "Hear other tracks while recording").at(1.0),
    Field::switch(INPUT_MONITORING, "Audible input monitoring"),
    Field::switch(RECORD_ON_NEW_TRACK, "Record on a new track"),
    Field::switch(DETECT_DROPOUTS, "Detect dropouts").at(1.0),
    Field::switch(SOUND_ACTIVATED, "Sound activated recording"),
    ACTIVATION_LEVEL,
    Field::switch(CUSTOM_TRACK_NAME, "Custom Track Name"),
    Field::text(CUSTOM_NAME, "With", "Recorded_Audio"),
    Field::switch(NAME_PARTS[0], "Track Number"),
    Field::switch(NAME_PARTS[1], "System Date"),
    Field::switch(NAME_PARTS[2], "System Time"),
    PRE_ROLL,
    CROSSFADE,
];

/// The system interfaces note tracks can play through: ALSA on Linux, the multimedia system on
/// Windows.
#[cfg(target_os = "linux")]
const MIDI_HOSTS: Choices = &[("ALSA", "alsa")];
#[cfg(not(target_os = "linux"))]
const MIDI_HOSTS: Choices = &[("MME", "mme")];

/// The MIDI outputs offered for note tracks to play through.
const MIDI_OUTPUTS: Choices = &[("No MIDI output", "none")];

/// MIDI Devices: where note tracks play, and how much later than the audio their synthesizer
/// sounds.
const MIDI_DEVICES: [Field; 3] = [
    Field::choice("host", "Host", MIDI_HOSTS),
    Field::choice("playbackDevice", "Playback device", MIDI_OUTPUTS),
    Field::number("midiSynthLatency", "MIDI Synth Latency (ms)", (0.0, 1000.0))
        .at(5.0)
        .plain(),
];

/// The sample rate converters, from the fastest to the best.
const CONVERTERS: Choices = &[
    ("Low Quality (Fastest)", "low"),
    ("Medium Quality", "medium"),
    ("High Quality", "high"),
    ("Best Quality (Slowest)", "best"),
];

/// The kinds of dither added when samples lose bits.
const DITHERS: Choices = &[
    ("None", "none"),
    ("Rectangle", "rectangle"),
    ("Triangle", "triangle"),
    ("Shaped", "shaped"),
];

const QUALITY: [Field; 4] = [
    Field::choice(
        "realTimeSampleRateConverter",
        "Real-time sample rate converter",
        CONVERTERS,
    )
    .at(1.0),
    Field::choice("realTimeDither", "Real-time dither", DITHERS),
    Field::choice(
        "highQualitySampleRateConverter",
        "High-quality sample rate converter",
        CONVERTERS,
    )
    .at(3.0),
    Field::choice("highQualityDither", "High-quality dither", DITHERS),
];

const INTERFACE: [Field; 3] = [
    Field::choice(
        "meterDbRange",
        "Meter dB range",
        &[
            ("-36 dB", "-36"),
            ("-48 dB", "-48"),
            ("-60 dB", "-60"),
            ("-72 dB", "-72"),
            ("-84 dB", "-84"),
            ("-96 dB", "-96"),
            ("-120 dB", "-120"),
        ],
    )
    .at(2.0),
    Field::switch("showExtraMenus", "Show extra menus"),
    Field::switch(
        "retainLabelsIfSelectionSnapsToALabel",
        "Retain labels if selection snaps to a label",
    ),
];

/// The zoom levels Zoom Toggle switches between: each preset's name and its value.
pub const ZOOM_PRESETS: Choices = &[
    ("Zoom Default", "default"),
    ("Minutes", "minutes"),
    ("Seconds", "seconds"),
    ("5ths of Seconds", "fifths"),
    ("10ths of Seconds", "tenths"),
    ("20ths of Seconds", "twentieths"),
    ("50ths of Seconds", "fiftieths"),
    ("100ths of Seconds", "hundredths"),
    ("500ths of Seconds", "five-hundredths"),
    ("MilliSeconds", "milliseconds"),
    ("Samples", "samples"),
    ("4 Pixels per Sample", "four-pixels-per-sample"),
];

const TRACKS: [Field; 9] = [
    Field::switch("autoFitTrackHeight", "Auto-fit track height"),
    Field::switch(
        "halfWaveDisplayWhenCollapsed",
        "Half-wave display when collapsed",
    ),
    Field::switch("autoScrollIfHeadUnpinned", "Auto-scroll if head unpinned").at(1.0),
    Field::choice(
        "defaultViewMode",
        "Default view mode",
        &[("Waveform", "waveform")],
    ),
    Field::choice(
        "defaultWaveformScale",
        "Default waveform scale",
        &[
            ("Linear (amp)", "linear-amp"),
            ("Logarithmic (dB)", "logarithmic-db"),
            ("Linear (dB)", "linear-db"),
        ],
    ),
    Field::choice(
        "displaySamples",
        "Display samples",
        &[("Stem plot", "stem-plot"), ("Connect dots", "connect-dots")],
    ),
    Field::text("defaultAudioTrackName", "Default audio track name", "Audio"),
    Field::choice("zoomTogglePreset1", "Zoom Toggle preset 1", ZOOM_PRESETS),
    Field::choice("zoomTogglePreset2", "Zoom Toggle preset 2", ZOOM_PRESETS).at(11.0),
];

/// Select all audio if selection required, on the Tracks Behaviors page.
pub const SELECT_ALL_IF_REQUIRED: &str = "selectAllAudioIfSelectionRequired";
/// Enable cut lines, on the Tracks Behaviors page.
pub const CUT_LINES: &str = "enableCutLines";
/// Editing a clip can move other clips, on the Tracks Behaviors page.
pub const MOVE_OTHER_CLIPS: &str = "editingAClipCanMoveOtherClips";
/// Always paste audio as new clips, on the Tracks Behaviors page.
pub const PASTE_NEW_CLIPS: &str = "alwaysPasteAudioAsNewClips";
/// Move track focus cycles, on the Tracks Behaviors page.
pub const FOCUS_CYCLES: &str = "moveTrackFocusCycles";
/// Type to create a label, on the Tracks Behaviors page.
pub const TYPE_TO_LABEL: &str = "typeToCreateALabel";
/// Use dialog for the name of a new label, on the Tracks Behaviors page.
pub const NAME_LABELS_IN_DIALOG: &str = "useDialogForTheNameOfANewLabel";
/// Solo button, on the Tracks Behaviors page: Multi-track or Simple.
pub const SOLO_BUTTON: &str = "soloButton";

const TRACKS_BEHAVIORS: [Field; 8] = [
    Field::switch(
        SELECT_ALL_IF_REQUIRED,
        "Select all audio if selection required",
    ),
    Field::switch(CUT_LINES, "Enable cut lines"),
    Field::switch(MOVE_OTHER_CLIPS, "Editing a clip can move other clips"),
    Field::switch(PASTE_NEW_CLIPS, "Always paste audio as new clips"),
    Field::switch(FOCUS_CYCLES, "Move track focus cycles"),
    Field::switch(TYPE_TO_LABEL, "Type to create a label"),
    Field::switch(
        NAME_LABELS_IN_DIALOG,
        "Use dialog for the name of a new label",
    ),
    Field::choice(
        SOLO_BUTTON,
        "Solo button",
        &[("Multi-track", "multi-track"), ("Simple", "simple")],
    ),
];

const IMPORT_EXPORT: [Field; 1] = [Field::choice(
    "exportedLabelStyle",
    "Exported label style",
    &[
        ("Standard", "standard"),
        ("Extended (with frequency ranges)", "extended"),
    ],
)];

/// The default folders, empty until one is chosen.
const DIRECTORIES: [Field; 6] = [
    Field::text("openFolder", "Open folder", ""),
    Field::text("saveFolder", "Save folder", ""),
    Field::text("importFolder", "Import folder", ""),
    Field::text("exportFolder", "Export folder", ""),
    Field::text("macroOutputFolder", "Macro output folder", ""),
    Field::text("temporaryFilesFolder", "Temporary files folder", ""),
];

const EFFECTS: [Field; 1] = [Field::choice(
    "effectMenuOrganization",
    "Effect menu organization",
    &[
        ("Group by category", "group-by-category"),
        ("Sort by effect name", "sort-by-effect-name"),
        ("Group by type", "group-by-type"),
    ],
)];

/// The pages of the Preferences dialog, in the order of their tabs. The Shortcuts page shows the
/// keyboard shortcuts in place of settings.
pub const PAGES: [Page; 12] = [
    page("Audio Settings", &AUDIO_SETTINGS),
    page("Playback", &PLAYBACK),
    page("Recording", &RECORDING),
    page("MIDI Devices", &MIDI_DEVICES),
    page("Quality", &QUALITY),
    page("Interface", &INTERFACE),
    page("Tracks", &TRACKS),
    page("Tracks Behaviors", &TRACKS_BEHAVIORS),
    page("Import / Export", &IMPORT_EXPORT),
    page("Directories", &DIRECTORIES),
    page("Effects", &EFFECTS),
    page("Shortcuts", &[]),
];

const fn page(name: &'static str, fields: &'static [Field]) -> Page {
    Page { name, fields }
}

impl Page {
    /// Whether the page shows Audio Setup's devices and the project rate before its settings.
    pub fn shows_devices(&self) -> bool {
        self.name == PAGES[0].name
    }

    /// Whether each of the page's settings is a folder with a Browse button.
    pub fn browses(&self) -> bool {
        self.name == "Directories"
    }

    /// Whether the page shows the switch that lets AI agents use the open window, which
    /// openware_native::agent keeps rather than the settings.
    pub fn shows_agents_switch(&self) -> bool {
        self.name == "Interface"
    }
}

/// A spinbutton of seconds from 0 to 600, without a slider, starting at `default`.
const fn seconds(arg: &'static str, label: &'static str, default: f64) -> Field {
    Field::number(arg, label, (0.0, 600.0)).at(default).plain()
}

/// The setting whose key is `key`, on any page.
fn field(key: &str) -> Option<&'static Field> {
    let mut fields = PAGES.iter().flat_map(|page| page.fields);
    fields.find(|field| field.arg == key)
}

/// The value of each setting.
#[derive(Clone, Debug, PartialEq)]
pub struct Preferences {
    /// Each setting's value by its key, in the order of the pages.
    values: Json,
}

impl Default for Preferences {
    /// The settings as the last session kept them, the factory ones where it kept none.
    fn default() -> Self {
        let mut preferences = Preferences::factory();
        let kept = settings::load(KEPT).and_then(|text| Json::parse(&text).ok());
        let Some(Json::Object(kept)) = kept else {
            return preferences;
        };
        for (key, value) in &kept {
            preferences.take(key, value);
        }
        preferences
    }
}

impl Preferences {
    /// The settings as they are on first use.
    pub fn factory() -> Preferences {
        let fields = PAGES.iter().flat_map(|page| page.fields);
        let values = fields.map(|field| (field.arg, field.default_value()));
        Preferences {
            values: Json::object(values),
        }
    }

    /// Every setting's value by its key, as state().preferences gives them.
    pub fn values(&self) -> &Json {
        &self.values
    }

    /// The value of the spinbutton or numeric combobox `key`.
    pub fn number(&self, key: &str) -> f64 {
        number(&self.values, key)
    }

    /// Whether the checkbox `key` is checked.
    pub fn checked(&self, key: &str) -> bool {
        checked(&self.values, key)
    }

    /// The text of the textbox `key`, or the value of the combobox `key`.
    pub fn text(&self, key: &str) -> &str {
        let value = self.values.get(key).and_then(Json::as_str);
        value.unwrap_or_default()
    }

    /// The half width, in samples, of the resampling filter of the sample rate converter `key`
    /// names: the real-time one or the high-quality one.
    pub fn taps(&self, key: &str) -> f64 {
        match self.text(key) {
            "low" => 4.0,
            "medium" => 8.0,
            "high" => 16.0,
            _ => 32.0,
        }
    }

    /// The folder of the Directories page `key` names, such as openFolder, unless it is empty.
    pub fn folder(&self, key: &str) -> Option<&str> {
        Some(self.text(key)).filter(|folder| !folder.is_empty())
    }

    /// The Short seek period, or the Long one when `long` is true, in seconds.
    pub fn seek_period(&self, long: bool) -> f64 {
        self.number(if long {
            "longSeekPeriod"
        } else {
            "shortSeekPeriod"
        })
    }

    /// Changes the settings `changes` names, as OK in Preferences does, and keeps them for later
    /// sessions. It rejects, changing none, when one is not a setting or its value does not fit.
    pub fn change(&mut self, changes: &Json) -> Result<(), String> {
        let mut changed = self.clone();
        let Json::Object(changes) = changes else {
            return Err("Preferences takes an object of settings.".to_string());
        };
        for (key, value) in changes {
            if !changed.take(key, value) {
                return Err(format!("{value} is not a value of the setting {key}."));
            }
        }
        *self = changed;
        settings::save(KEPT, &self.values.to_string());
        Ok(())
    }

    /// Sets the setting `key` to `value`, fitted to its range; false when there is no such
    /// setting or the value does not fit it.
    fn take(&mut self, key: &str, value: &Json) -> bool {
        let accepted = field(key).and_then(|field| field.accepts(value));
        let Json::Object(members) = &mut self.values else {
            return false;
        };
        let member = members.iter_mut().find(|(name, _)| name == key);
        let (Some((_, kept)), Some(accepted)) = (member, accepted) else {
            return false;
        };
        *kept = accepted;
        true
    }
}
