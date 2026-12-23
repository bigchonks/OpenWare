//! Export tags and the Edit Metadata Tags dialog (audio.metadata).

use crate::model::tags::{STANDARD, Tags};
use crate::model::{project::Project, session::Request};
use crate::shared::chosen_files::picked_file;
use crate::shared::json::Json;
use crate::shared::text::translate;
use eframe::egui::{Context, Id, Response, Ui};
use openware_native::files::{self, Ask};
use openware_native::text::t;
use openware_native::ui::{self, Choice};

const DIALOG: &str = "Edit Metadata Tags";

/// The dialogs Load and Save open, by the names they are kept under.
const LOAD: &str = "metadata.load";
const SAVE: &str = "metadata.save";

/// A filled tag: STANDARD ids (None if custom), name, value.
type Tag<'a> = (Option<&'a [&'a str; 5]>, &'a str, &'a str);

/// Sets the tags in `args`, keeping the others.
pub(super) fn edit_metadata(project: &mut Project, args: &Json) -> Result<Json, String> {
    let before = project.tags.clone();
    project.tags.set(args);
    project.modified |= project.tags != before;
    Ok(Json::Null)
}

/// Adds the filled tags: WAV LIST INFO (standard only), FLAC Vorbis comments, MP3 ID3v2.4.
pub(super) fn tagged(file: Vec<u8>, format: &str, tags: &Tags) -> Vec<u8> {
    let tags: Vec<Tag> = tags.filled().collect();
    match format {
        _ if tags.is_empty() => file,
        "wav" => with_info(file, &tags),
        "flac" => with_comments(file, &tags),
        "mp3" => [id3(&tags), file].concat(),
        _ => file,
    }
}

fn with_info(mut file: Vec<u8>, tags: &[Tag]) -> Vec<u8> {
    let mut info = b"INFO".to_vec();
    for (ids, _, value) in tags {
        let Some(ids) = ids else { continue };
        let text = [value.as_bytes(), b"\0"].concat();
        info.extend([ids[2].as_bytes(), &(text.len() as u32).to_le_bytes(), &text].concat());
        info.resize(info.len().next_multiple_of(2), 0);
    }
    file.extend([b"LIST", &(info.len() as u32).to_le_bytes()[..], &info].concat());
    let size = file.len() as u32 - 8;
    file[4..8].copy_from_slice(&size.to_le_bytes());
    file
}

/// Appends a Vorbis comment block as the last block.
fn with_comments(mut file: Vec<u8>, tags: &[Tag]) -> Vec<u8> {
    let field = |text: &str| [&(text.len() as u32).to_le_bytes()[..], text.as_bytes()].concat();
    let comment =
        |(ids, name, value): &Tag| field(&format!("{}={value}", ids.map_or(*name, |ids| ids[3])));
    let comments: Vec<u8> = tags.iter().flat_map(comment).collect();
    let count = (tags.len() as u32).to_le_bytes().to_vec();
    let block = [field("audio-editor-native"), count, comments].concat();
    // Block header: last-block flag, type, length.
    let mut at = 4;
    while let Some(&[flags, high, middle, low]) = file.get(at..at + 4) {
        let next = at + 4 + u32::from_be_bytes([0, high, middle, low]) as usize;
        if flags & 0x80 != 0 {
            file[at] = flags & 0x7F;
            let header = (0x8400_0000_u32 | block.len() as u32).to_be_bytes();
            file.splice(next..next, header.into_iter().chain(block));
            break;
        }
        at = next;
    }
    file
}

/// An ID3v2.4 tag of UTF-8 frames: COMM for Comments, TXXX for custom tags.
fn id3(tags: &[Tag]) -> Vec<u8> {
    let synchsafe = |size: usize| [21, 14, 7, 0].map(|shift| ((size >> shift) & 0x7F) as u8);
    let frame = |(ids, name, value): &Tag| {
        let (id, text) = match ids.map(|ids| ids[4]) {
            Some("COMM") => ("COMM", format!("\x03eng\0{value}")),
            Some(id) => (id, format!("\x03{value}")),
            None => ("TXXX", format!("\x03{name}\0{value}")),
        };
        let size = synchsafe(text.len());
        [id.as_bytes(), &size, b"\0\0", text.as_bytes()].concat()
    };
    let frames = tags.iter().map(frame).collect::<Vec<_>>().concat();
    [b"ID3\x04\0\0".as_slice(), &synchsafe(frames.len()), &frames].concat()
}

/// Dialog rows (name, value; empty until filled from the project), focused row.
#[derive(Clone, Default)]
struct Editing {
    rows: Vec<(String, String)>,
    focused: usize,
}

/// Opens the dialog (Edit > Metadata Editor, Export Audio's Edit Metadata).
pub fn start_editing_tags(context: &Context) {
    context.data_mut(|data| data.insert_temp(Id::unique(DIALOG), Editing::default()));
}

pub fn editing_tags(ui: &Ui) -> bool {
    ui.data(|data| data.get_temp::<Editing>(Id::unique(DIALOG)).is_some())
}

/// The open dialog; edit.metadata on OK.
pub fn metadata_dialog(ui: &Ui, project: &Project) -> Option<Request> {
    let id = Id::unique(DIALOG);
    let mut editing = ui.data(|data| data.get_temp::<Editing>(id))?;
    if editing.rows.is_empty() {
        editing.rows = project.tags.0.clone();
    }
    let shown = ui::dialog(ui.ctx(), &translate(DIALOG), |ui| {
        editing.table(ui);
        editing.buttons(ui)
    });
    if shown.inner.is_none() && !shown.dismissed {
        ui.data_mut(|data| data.insert_temp(id, editing));
        return None;
    }
    ui.data_mut(|data| data.remove::<Editing>(id));
    [LOAD, SAVE].into_iter().for_each(files::give_up);
    (shown.inner == Some(Choice::Apply)).then(|| ("edit.metadata", Tags(editing.rows).to_json()))
}

impl Editing {
    /// A row per tag; custom tags have a Tag textbox.
    fn table(&mut self, ui: &mut Ui) {
        let mut focused = None;
        let headers = [t("Tag"), t("Value")];
        ui::table(ui, DIALOG, &headers.each_ref().map(String::as_str), |ui| {
            for (index, (name, value)) in self.rows.iter_mut().enumerate() {
                let (tag, label) = tag_cell(ui, index, name);
                if ui::text_field(ui, &label, value).has_focus() || tag.has_focus() {
                    focused = Some(index);
                }
                ui.end_row();
            }
        });
        self.focused = focused.unwrap_or(self.focused);
    }

    /// The rows' and templates' buttons, then Cancel and OK; the one of those pressed.
    fn buttons(&mut self, ui: &mut Ui) -> Option<Choice> {
        ui.horizontal(|ui| self.edit_rows(ui));
        ui.horizontal(|ui| self.templates(ui));
        ui::dialog_buttons(ui, &t("OK"), true)
    }

    /// Add, Remove (focused custom row) and Clear (values).
    fn edit_rows(&mut self, ui: &mut Ui) {
        if ui::button(ui, &t("Add")).clicked() {
            self.rows.push(Default::default());
            self.focused = self.rows.len() - 1;
        }
        let custom = (STANDARD.len()..self.rows.len()).contains(&self.focused);
        let remove = ui.add_enabled_ui(custom, |ui| ui::button(ui, &t("Remove")));
        if remove.inner.clicked() {
            self.rows.remove(self.focused);
        }
        if ui::button(ui, &t("Clear")).clicked() {
            self.rows.iter_mut().for_each(|(_, value)| value.clear());
        }
    }

    /// Load, Save and Set Default (for new projects).
    fn templates(&mut self, ui: &mut Ui) {
        let [load, save, default] =
            [t("Load"), t("Save"), t("Set Default")].map(|name| ui::button(ui, &name));
        let ask = Ask::default().kind(t("Metadata templates"), &["json"]);
        if load.clicked() {
            files::ask(LOAD, files::open(&ask));
        }
        if let Some(path) = picked_file(LOAD) {
            let text = files::read_text(path).unwrap_or_default();
            let mut tags = Tags(self.rows.clone());
            tags.set(&Json::parse(&text).unwrap_or(Json::Null));
            self.rows = tags.0;
        }
        let tags = Tags(self.rows.clone());
        if save.clicked() {
            files::ask(SAVE, files::save(&ask.named("tags.json")));
        }
        if let Some(path) = picked_file(SAVE) {
            let _ = files::write(path, tags.to_json().to_string().as_bytes());
        }
        if default.clicked() {
            tags.keep_as_default();
        }
    }
}

/// The first cell of row `index`: a standard tag's name, or a custom tag's Tag textbox; with the
/// name of the row's Value textbox, which for a standard tag is the tag's name.
fn tag_cell(ui: &mut Ui, index: usize, name: &mut String) -> (Response, String) {
    if index < STANDARD.len() {
        let shown = translate(name);
        return (ui.label(shown.as_str()), shown);
    }
    (ui::text_field(ui, &t("Tag"), name), t("Value"))
}
