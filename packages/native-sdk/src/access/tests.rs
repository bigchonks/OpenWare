use super::described;
use crate::ui;
use egui::{Context, RawInput};
use serde_json::Value;

/// What the page is told of an interface that has settled.
fn told(mut show: impl FnMut(&mut egui::Ui)) -> Value {
    let context = Context::default();
    ui::install(&context);
    context.enable_accesskit();
    let mut update = None;
    for _ in 0..3 {
        let mut output = context.run_ui(RawInput::default(), |ui| show(ui));
        update = output.platform_output.accesskit_update.or(update);
        output.textures_delta.clear();
    }
    described(&update.unwrap())
}

fn find<'a>(value: &'a Value, role: &str, name: &str) -> Option<&'a Value> {
    let inside = value.get("controls").or_else(|| value.get("children"));
    if value.get("role").is_some_and(|found| found == role)
        && value.get("name").is_some_and(|found| found == name)
    {
        return Some(value);
    }
    inside?
        .as_array()?
        .iter()
        .find_map(|child| find(child, role, name))
}

#[test]
fn a_page_is_told_each_control_by_role_and_name_inside_what_holds_it() {
    let (mut trim, mut rate) = (true, 44_100.0);
    let told = told(|ui| {
        ui::toolbar(ui, "Transport", |ui| {
            ui::button(ui, "Play");
        });
        ui::checkbox(ui, "Trim blank space", &mut trim);
        ui::form(ui, "Export", |form| {
            form.number(ui::Number::new(
                "Sample rate",
                &mut rate,
                8000.0..=192_000.0,
            ));
        });
    });
    let toolbar = find(&told, "toolbar", "Transport").unwrap();
    let play = find(toolbar, "button", "Play").unwrap();
    assert!(
        play["box"][2].as_f64().unwrap() > 0.0,
        "a control says where it is"
    );
    assert_eq!(
        find(&told, "checkbox", "Trim blank space").unwrap()["checked"],
        true
    );
    let number = find(&told, "spinbutton", "Sample rate").unwrap();
    assert_eq!(
        (&number["now"], &number["least"]),
        (&44_100.0.into(), &8000.0.into())
    );
}
