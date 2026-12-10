//! Realtime effects side panel and stacked effects' settings dialogs.

use super::{fields::settings_form, realtime::runs_live};
use crate::model::{effect::Effect, mixing::Live, project::Project, session::Request};
use crate::shared::{json::Json, json::Json::Number, text::translate};
use eframe::egui::{Id, Panel, Sense, Ui, UiBuilder, accesskit::Role};
use openware_native::text::t;
use openware_native::ui::{self, Choice};

/// Open settings dialog: track, stack slot, effect, values.
#[derive(Clone)]
struct Editing(usize, usize, &'static Effect, Json);

/// Id of the settings Modal and its data.
fn editing_id() -> Id {
    Id::unique("realtime settings")
}

/// Whether a settings dialog is open.
pub fn editing_realtime(ui: &Ui) -> bool {
    ui.data(|data| data.get_temp::<Editing>(editing_id()).is_some())
}

/// Side panel, region Realtime effects: name, Enable effects, groups, Add effect, Close, dialog.
pub fn realtime_panel(ui: &mut Ui, project: &Project, effects: &[&'static Effect]) -> Vec<Request> {
    let mut requests = Vec::new();
    let index = project.view.effects_panel;
    let Some((index, track)) = index.and_then(|at| Some((at, project.tracks.get(at)?))) else {
        return requests;
    };
    let ask = |(command, more): Asked| {
        let members = [("track", place(index))].into_iter().chain(more);
        (command, Json::object(members))
    };
    Panel::right("realtime effects").show(ui, |ui| {
        ui::region(ui, &t("Realtime effects"), |ui| {
            ui.heading(&track.name);
            let stack = &track.realtime;
            if ui::toggle_button(ui, &t("Enable effects"), !stack.off).clicked() {
                requests.push(ask(("realtime.enable-all", vec![])));
            }
            for (at, live) in stack.effects.iter().enumerate() {
                requests.extend(effect_group(ui, live, (index, at)).map(ask));
            }
            let place = (index, stack.effects.len());
            let mut added = None;
            ui::menu(ui, &t("Add effect"), |ui| {
                added = add_menu(ui, effects, place)
            });
            requests.extend(added.map(ask));
            if ui::button(ui, &t("Close")).clicked() {
                requests.push(ask(("track.effects", vec![])));
            }
        });
    });
    requests.extend(settings_dialog(ui, project));
    requests
}

/// A control's command and args, minus the track.
type Asked = (&'static str, Vec<(&'static str, Json)>);

/// A track or slot index arg.
fn place(at: usize) -> Json {
    Number(at as f64)
}

/// Group of `live`, slot `at` of track `index`: Enabled, Settings, Remove; drops move groups here.
fn effect_group(ui: &mut Ui, live: &Live, (index, at): (usize, usize)) -> Option<Asked> {
    let (group, name) = (
        UiBuilder::new().accessibility_role(Role::Group),
        translate(live.effect.name),
    );
    let shown = ui.scope_builder(
        group.sense(Sense::drag()).accessibility_label(&name),
        |ui| {
            ui.label(&name);
            ui.horizontal(|ui| {
                let toggled = ui::toggle_button(ui, &t("Enabled"), live.enabled).clicked();
                if ui::button(ui, &t("Settings")).clicked() {
                    let editing = Editing(index, at, live.effect, live.settings.clone());
                    ui.data_mut(|data| data.insert_temp(editing_id(), editing));
                }
                let removed = ui::button(ui, &t("Remove")).clicked();
                let command = toggled.then_some("realtime.enabled");
                let command = command.or(removed.then_some("realtime.remove"));
                command.map(|command| (command, vec![("effect", place(at))]))
            })
            .inner
        },
    );
    shown.response.dnd_set_drag_payload(at);
    let dropped = shown.response.dnd_release_payload::<usize>();
    let moved = dropped.map(|from| vec![("effect", place(*from)), ("to", place(at))]);
    shown.inner.or(moved.map(|args| ("realtime.move", args)))
}

/// Add effect menu: live effects grouped as in Effect; adds the pick at `place`, opening it.
fn add_menu(ui: &mut Ui, effects: &[&'static Effect], place: (usize, usize)) -> Option<Asked> {
    let live: Vec<&'static Effect> = effects.iter().copied().filter(|e| runs_live(e)).collect();
    let mut groups: Vec<&str> = live.iter().map(|effect| effect.group).collect();
    groups.sort_unstable();
    groups.dedup();
    let mut chosen = None;
    for group in groups {
        ui::submenu(ui, &translate(group), |ui| {
            for effect in live.iter().filter(|effect| effect.group == group) {
                if ui::menu_item(ui, &translate(effect.name), None).clicked() {
                    let editing = Editing(place.0, place.1, effect, effect.defaults());
                    ui.data_mut(|data| data.insert_temp(editing_id(), editing));
                    chosen = Some(("realtime.add", vec![("name", effect.name.into())]));
                }
            }
        });
    }
    chosen
}

/// Effect-named settings dialog: setting rows, Apply and Cancel; Apply's request.
fn settings_dialog(ui: &Ui, project: &Project) -> Option<Request> {
    let id = editing_id();
    let Editing(index, at, effect, mut settings) = ui.data(|data| data.get_temp(id))?;
    let title = translate(effect.name);
    let shown = ui::dialog(ui.ctx(), &title, |ui| {
        settings_form(ui, effect, project, &mut settings);
        ui::dialog_buttons(ui, &t("Apply"), true)
    });
    let apply = shown.inner == Some(Choice::Apply);
    ui.data_mut(|data| {
        if shown.inner.is_some() || shown.dismissed {
            data.remove::<Editing>(id);
        } else {
            data.insert_temp(id, Editing(index, at, effect, settings.clone()));
        }
    });
    let kept = effect.kept(&settings);
    let args = Json::object([
        ("track", place(index)),
        ("effect", place(at)),
        ("settings", kept),
    ]);
    apply.then_some(("realtime.settings", args))
}
