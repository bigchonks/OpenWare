//! The menu a right-click on a track's audio opens: the Clip menu's items of the clip under the
//! pointer, or Paste outside every clip, then Send Selected Audio To and Send Selected Tracks To.

use crate::features::{clips, send_to};
use crate::model::project::{Clip, Project};
use crate::model::session::Request;
use eframe::egui::{Id, Popup, Rect, Response, Ui};

/// Where a right-click landed: the track, the clip under the pointer if one is, and whether the
/// click was inside the selected time on a selected track.
#[derive(Clone, Copy)]
struct Clicked {
    track: usize,
    clip: Option<usize>,
    selected: bool,
}

fn clicked_id() -> Id {
    Id::unique("audio menu click")
}

/// What lies at `time` on the track at `track`.
fn at(project: &Project, track: usize, time: f64) -> Clicked {
    let on = &project.tracks[track];
    let rate = on.rate();
    let inside = |clip: &Clip| clip.start <= time && time < clip.end(rate);
    let selection = &project.selection;
    let timed = selection.start <= time && time < selection.end;
    Clicked {
        track,
        clip: on.clips.iter().position(inside),
        selected: on.selected && timed,
    }
}

/// The menu's items for the click `clicked`; the commands the item chosen asks for.
fn items(ui: &mut Ui, project: &Project, clicked: Clicked) -> Vec<Request> {
    let clip = clicked.clip.and_then(|at| {
        let clip = project.tracks.get(clicked.track)?.clips.get(at)?;
        Some((clip.name.as_str(), [clicked.track, at]))
    });
    let mut requests = match clip {
        Some(clip) => clips::clip_items(ui, clip, clicked.selected),
        None => Vec::from_iter(clips::paste_item(ui)),
    };
    if send_to::SENDS {
        ui.separator();
    }
    requests.extend(send_to::selection_items(ui, project));
    requests
}

/// The menu of each audio track's audio, given the rect and pointer response of each track's
/// content, top first. A right-click opens it and leaves the selection as it is.
pub fn show(ui: &Ui, lanes: &[(Rect, Response)], project: &Project) -> Vec<Request> {
    let mut requests = Vec::new();
    for (track, (rect, response)) in lanes.iter().enumerate() {
        if !project.tracks[track].holds_audio() {
            continue;
        }
        if let Some(pointer) = response.interact_pointer_pos()
            && response.secondary_clicked()
        {
            let time = project.view.time(f64::from(pointer.x - rect.left()));
            ui.data_mut(|data| data.insert_temp(clicked_id(), at(project, track, time)));
        }
        let clicked = ui.data(|data| data.get_temp::<Clicked>(clicked_id()));
        let Some(clicked) = clicked.filter(|clicked| clicked.track == track) else {
            continue;
        };
        let menu = Popup::context_menu(response).show(|ui| items(ui, project, clicked));
        requests.extend(menu.map(|shown| shown.inner).unwrap_or_default());
    }
    requests
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::project::Track;

    #[test]
    fn a_click_is_on_a_clip_and_inside_the_selection_only_where_both_are() {
        let mut project = Project::default();
        project
            .tracks
            .push(Track::new("tone", 100, vec![vec![0.5; 100]]));
        (project.selection.start, project.selection.end) = (0.25, 0.75);
        project.tracks[0].selected = true;

        let inside = at(&project, 0, 0.5);
        assert_eq!((inside.clip, inside.selected), (Some(0), true));
        let beside = at(&project, 0, 0.9);
        assert_eq!((beside.clip, beside.selected), (Some(0), false));
        let past = at(&project, 0, 1.5);
        assert_eq!((past.clip, past.selected), (None, false));

        project.tracks[0].selected = false;
        assert!(!at(&project, 0, 0.5).selected);
    }
}
