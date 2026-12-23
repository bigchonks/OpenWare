//! The Timeline ruler and the track area, the workspace: a group per track with its control panel,
//! vertical scale, clips, selection and waveform, lined up with the Timeline.

use super::lane::{Lane, title_height};
use super::{audio_menu, menus::Opens, pen::Pen, timeline};
use crate::features::send_to;
use crate::features::zoom;
use crate::features::{clip_pitch_speed, cut_lines, note_tracks, spectral_selection};
use crate::features::{clips, edit, mixing, playback, selection, spectrogram, tracks, waveform};
use crate::model::project::{Project, Scale, Track};
use crate::model::session::Request;
use crate::model::spectrogram::TrackView;
use crate::shared::json::Json;
use crate::shared::part::{rows, sensing_part, sensing_region};
use eframe::egui::{Align2, CentralPanel, Frame, Id, Rect, Response, ScrollArea, Sense};
use eframe::egui::{EventFilter, Ui, UiBuilder, accesskit::Role, pos2, vec2};
use openware_native::text::{t, t_with};
use openware_native::{icons, ui};

/// The widths of a track's control panel, room for its buttons in a row, and of it with the
/// vertical scale beside it.
const PANEL_WIDTH: f32 = 200.0;

/// The colour of the track area behind the tracks.
const AREA_FILL: &str = "surface-sunken";

/// The space between a control panel's edge and its controls.
const PANEL_PADDING: &str = "space-2";
const LEFT_WIDTH: f32 = 240.0;

/// The Timeline and the track area, adding the commands their controls ask for to `requests`;
/// then what the empty track area's Import audio, or the menu below the tracks, opens.
pub fn show(ui: &mut Ui, project: &mut Project, requests: &mut Vec<Request>) -> Option<Opens> {
    requests.extend(timeline::show(ui, project, LEFT_WIDTH));
    requests.extend(playback::scrub_ruler_strip(ui, project, LEFT_WIDTH));
    let frame = Frame::new().fill(ui::color(ui, AREA_FILL));
    let area = CentralPanel::default().frame(frame).show(ui, |ui| {
        let rect = ui.max_rect();
        project.view.width = f64::from((rect.width() - LEFT_WIDTH).max(1.0));
        let height = f64::from(rect.height());
        if project.view.height != height {
            project.view.height = height;
            project.auto_fit();
        }
        let timeline = rect.with_min_x(rect.left() + LEFT_WIDTH);
        requests.extend(zoom::wheel(ui, timeline, &mut project.view));
        let name = t("Track area");
        let mut area = sensing_region(ui, rect, &name, Sense::focusable_noninteractive());
        keep_arrow_keys(&area);
        if project.tracks.is_empty() {
            return empty_project(&mut area);
        }
        let area_id = area.unique_id();
        let shown = ScrollArea::vertical().show(&mut area, |ui| {
            let (mut lanes, mut names, mut rows) = (Vec::new(), Vec::new(), Vec::new());
            let mut groups = Vec::new();
            for index in 0..project.tracks.len() {
                let group = track_group(ui, project, index);
                lanes.push(group.lane);
                names.push(group.name);
                rows.push(group.rect);
                groups.push((group.id, group.rect));
                requests.extend(group.requests);
            }
            let focus = project.focused();
            requests.extend(tracks::track_focus(ui, area_id, &groups, focus));
            requests.extend(pointer(ui, &lanes, project));
            requests.extend(audio_menu::show(ui, &lanes, project));
            requests.extend(clips::double_click(&lanes, project));
            let top = |(rect, _): &(Rect, Response)| rect.with_min_y(rect.top() - title_height());
            let content: Vec<Rect> = lanes.iter().map(top).collect();
            requests.extend(clips::clip_drags(ui, project, &content, title_height()));
            requests.extend(tracks::drag_track(ui, &names, &rows));
            tracks::empty_area(ui)
        });
        match shown.inner? {
            Some(command) => requests.push((command, Json::Null)),
            None => return Some(Opens::ExportAudio),
        }
        None
    });
    area.inner
}

/// The empty track area: what it holds and its Import audio button; what the button opens.
fn empty_project(area: &mut Ui) -> Option<Opens> {
    let shown = area.vertical_centered(|ui| {
        ui::empty_state(
            ui,
            icons::AUDIO_LINES,
            &t("No tracks"),
            &t("Import audio to begin."),
        );
        ui::primary_button(ui, &t("Import audio")).clicked()
    });
    shown.inner.then_some(Opens::ImportAudio)
}

/// What the pointer asks for on `lanes` with the chosen tool, else a selection.
fn pointer(ui: &Ui, lanes: &[(Rect, Response)], project: &Project) -> Option<Request> {
    if let Some(used) = tracks::speed_drag(ui, lanes, project) {
        return used;
    }
    let used = match project.view.tool {
        "envelope" => clips::envelope_drag(ui, lanes, project, true),
        "draw" => waveform::draw_pointer(ui, lanes, project).map(Some),
        "multi" => clips::envelope_drag(ui, lanes, project, false)
            .or_else(|| clips::track_shift(ui, lanes, project)),
        _ => None,
    };
    used.unwrap_or_else(|| selection::track_pointer(ui, lanes, &project.view))
}

/// While the track area has the keyboard focus, the arrow keys move the cursor in it instead of
/// moving the focus to another control.
fn keep_arrow_keys(area: &Ui) {
    let id = area.unique_id();
    let filter = EventFilter {
        horizontal_arrows: true,
        vertical_arrows: true,
        ..EventFilter::default()
    };
    area.memory_mut(|memory| memory.set_focus_lock_filter(id, filter));
}

/// What a track's group gives the track area.
struct Group {
    /// The rect and pointer response of the track's audio along the timeline.
    lane: (Rect, Response),
    /// The response of the track's name button.
    name: Response,
    /// The group's rect.
    rect: Rect,
    /// The group's id, with which it holds the keyboard focus.
    id: Id,
    /// The commands its controls ask for.
    requests: Vec<Request>,
}

/// The group of the track at `index`: its control panel, then for an audio track its vertical
/// scale, clips, selection and waveform, or for a label track its selection and labels, with the
/// focus outline while the track has the focus.
fn track_group(ui: &mut Ui, project: &Project, index: usize) -> Group {
    let (track, view) = (&project.tracks[index], &project.view);
    let size = vec2(ui.available_width(), track.shown_height() as f32);
    let rect = ui.allocate_exact_size(size, Sense::hover()).0;
    let focusable = Sense::focusable_noninteractive();
    let mut group = sensing_part(ui, rect, (Role::Group, &track.name), focusable);
    let (panel, rest) = rect.split_left_right_at_x(rect.left() + PANEL_WIDTH);
    let (scale, content) = rest.split_left_right_at_x(rect.left() + LEFT_WIDTH);
    let pen = Pen::new(&group);
    pen.fill(panel, "surface");
    pen.line([rect.left_bottom(), rect.right_bottom()], "border");
    if edit::marked(project, index) && !track.collapsed {
        let mark = panel.left_bottom() + vec2(8.0, -6.0);
        pen.text(mark, Align2::LEFT_BOTTOM, &t("Sync-Lock"), "text-muted");
    }
    let (mut requests, name) = control_panel(&mut group, panel, project, index);
    let lane = Lane {
        rect: content,
        view,
    };
    let (lane, more) = match track.labels {
        Some(_) => {
            lane.marks(&group, project, track.selected);
            tracks::label_lane(&mut group, content, project, index)
        }
        None if track.notes.is_some() => {
            lane.marks(&group, project, track.selected);
            let keys_and_notes = [scale, content];
            let lane = note_tracks::note_lane(&mut group, keys_and_notes, project, index);
            (lane, vec![])
        }
        None if track.speed.is_some() => {
            lane.marks(&group, project, track.selected);
            (
                tracks::time_lane(&mut group, [scale, content], project, index),
                vec![],
            )
        }
        None => audio_parts(&mut group, scale, &lane, (project, index)),
    };
    requests.extend(more);
    if project.focused() == Some(index) {
        pen.outline(rect, "focus");
    }
    Group {
        lane,
        name,
        rect,
        id: group.unique_id(),
        requests,
    }
}

/// The control panel `panel` of the track at `index` of `project`: its Delete track, Collapse
/// and Track menu buttons and its name in a row, then an expanded audio track's mix controls; then
/// the commands they ask for and the response of the name button.
fn control_panel(
    ui: &mut Ui,
    panel: Rect,
    project: &Project,
    index: usize,
) -> (Vec<Request>, Response) {
    let track = &project.tracks[index];
    let clicks = tracks::panel_clicks(ui, panel, index);
    let inside = UiBuilder::new().max_rect(panel.shrink(ui::size(PANEL_PADDING)));
    let mut controls = ui.new_child(inside);
    // A long name runs under the panel's edge rather than over the vertical scale.
    controls.set_clip_rect(panel.intersect(ui.clip_rect()));
    let row = controls.horizontal(|ui| {
        let mut requests = Vec::from_iter(tracks::delete_button(ui, index));
        requests.extend(zoom::collapse_button(ui, track, index));
        let mut view_items = |ui: &mut Ui| match track.notes {
            Some(_) => note_tracks::octave_items(ui, index),
            None => audio_items(ui, project, index),
        };
        let menu = (&project.tracks[..], index);
        requests.extend(tracks::track_menu(ui, &clicks, menu, &mut view_items));
        let (select, name) = selection::name_button(ui, track, index);
        requests.extend(select);
        (requests, name)
    });
    let (mut requests, name) = row.inner;
    let audio = track.holds_audio();
    if audio && !track.collapsed {
        requests.extend(mixing::mix_controls(&mut controls, track, index));
    }
    (requests, name)
}

/// What an audio track's Track menu adds below its moves: Send Track To, then the track's views;
/// the command the item chosen asks for.
fn audio_items(ui: &mut Ui, project: &Project, index: usize) -> Option<Request> {
    let sent = send_to::track_item(ui, project, index);
    if send_to::SENDS {
        ui.separator();
    }
    sent.or(spectrogram::view_items(ui, &project.tracks[index], index))
}

/// The parts of the group of the audio track at `index` of `project`: its clips along `lane`,
/// then as its view shows it, its waveform, its spectrogram or both, each with its vertical scale
/// in the column `scale`, and the selection and the play head; then the rect and pointer
/// response of its audio, and the commands they ask for.
fn audio_parts(
    ui: &mut Ui,
    scale: Rect,
    lane: &Lane,
    (project, index): (&Project, usize),
) -> ((Rect, Response), Vec<Request>) {
    let track = &project.tracks[index];
    let mut requests = Vec::new();
    for (at, clip) in track.clips.iter().enumerate() {
        let title = lane.clip(ui, clip, track.rate());
        let more = |bar: &mut Ui| clip_pitch_speed::change_buttons(bar, clip, [index, at]);
        let bar = |title| clips::title_bar(ui, (title, &clip.name), [index, at], more);
        requests.extend(title.map(bar).unwrap_or_default());
    }
    let audio = lane.audio();
    let [wave, picture] = view_parts(ui, audio, track, index);
    let parts = Parts {
        lane,
        scale,
        project,
        index,
    };
    let drawn = [
        wave.map(|rect| parts.waveform(ui, rect)),
        picture.map(|rect| parts.spectrogram(ui, rect)),
    ];
    let mut responses = Vec::new();
    for (response, request) in drawn.into_iter().flatten() {
        responses.push(response);
        requests.extend(request);
    }
    if track.view == TrackView::Multi {
        spectrogram::multi_view_divider(ui, audio, index);
    }
    let markers = cut_lines::cut_line_markers(ui, audio, (track, index), &project.view);
    requests.extend(markers);
    lane.play_head(ui, &project.transport);
    let response = responses.into_iter().reduce(|one, other| one.union(other));
    let hover = || ui.interact(audio, ui.scope_id().with("audio"), Sense::hover());
    let response = response.unwrap_or_else(hover);
    ((audio, response), requests)
}

/// Where the audio of the track `track` at `index` shows, `audio`, holds its waveform and its
/// spectrogram: all of it for the one its view shows, or each a part in Multi-view.
fn view_parts(ui: &Ui, audio: Rect, track: &Track, index: usize) -> [Option<Rect>; 2] {
    match track.view {
        TrackView::Waveform => [Some(audio), None],
        TrackView::Spectrogram => [None, Some(audio)],
        TrackView::Multi => spectrogram::multi_view_parts(ui, audio, index).map(Some),
    }
}

/// Where the parts of an audio track's group go: the track at `index` of `project`, along
/// `lane`, with its vertical scales in the column `scale`.
struct Parts<'a> {
    lane: &'a Lane<'a>,
    scale: Rect,
    project: &'a Project,
    index: usize,
}

impl Parts<'_> {
    fn track(&self) -> &Track {
        &self.project.tracks[self.index]
    }

    /// The part of the vertical scale's column beside `part`.
    fn beside(&self, part: Rect) -> Rect {
        self.scale.with_min_y(part.top()).with_max_y(part.bottom())
    }

    /// The track's waveform over `rect`, over the selection, with its vertical scale beside it;
    /// then the pointer's response there and the command the scale asks for.
    fn waveform(&self, ui: &mut Ui, rect: Rect) -> (Response, Option<Request>) {
        let track = self.track();
        let drawn = (track.channels, self.project.drawn_scale(track));
        let scale = vertical_scale(ui, self.beside(rect), drawn);
        let request = waveform::scale_requests(&scale, track.scale, self.index);
        if track.selected {
            self.lane
                .selection(ui, &self.project.selection, rect, false);
        }
        let response = self.lane.waveform(ui, (self.project, self.index), rect);
        (response, request)
    }

    /// The track's spectrogram over `rect`, under a veil of the selection cut to the selected
    /// frequencies, with its vertical scale in Hz beside it; then the pointer's response there and
    /// the command the scale or a drag selecting frequencies asks for.
    fn spectrogram(&self, ui: &mut Ui, rect: Rect) -> (Response, Option<Request>) {
        let (track, index) = (self.track(), self.index);
        let request = spectrogram::frequency_scale(ui, self.beside(rect), track, index);
        let response = spectrogram::spectrogram_region(ui, rect, self.project, index);
        let selection = &self.project.selection;
        let dragged = spectral_selection::band_drag(ui, &response, (rect, track), &selection.band);
        if track.selected {
            for band in spectral_selection::band_rows(rect, track, &selection.band) {
                self.lane.selection(ui, selection, band, true);
            }
        }
        (response, request.or(dragged))
    }
}

/// The vertical scale beside the waveform, `scale` in a row for each of its `channels`, named
/// after the values at its ends, with the value at the bottom of a row where it has room. Returns
/// its response.
fn vertical_scale(ui: &mut Ui, rect: Rect, (channels, scale): (usize, Scale)) -> Response {
    let [bottom, top] = scale.reads();
    let ends: [(&str, &dyn std::fmt::Display); 2] = [("bottom", &bottom), ("top", &top)];
    let name = t_with("Vertical scale, {bottom} to {top}", &ends);
    let scale = sensing_region(ui, rect, &name, Sense::click());
    let (pen, x) = (Pen::new(&scale), rect.right() - 4.0);
    for row in rows(rect, channels) {
        let (high, low) = (pos2(x, row.top()), pos2(x, row.bottom()));
        pen.text(high, Align2::RIGHT_TOP, &top, "text-muted");
        if row.height() >= 2.5 * pen.line_height() {
            pen.text(low, Align2::RIGHT_BOTTOM, &bottom, "text-muted");
        }
    }
    scale.response()
}
