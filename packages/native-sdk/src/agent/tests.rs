use super::cli::Io;
use super::serve;
use serde_json::{Value, json};
use std::cell::RefCell;

const CATALOG: &str = r#"{
    "project": "example",
    "about": "The example tool edits one list of numbers.",
    "commands": [
        {"id": "edit.gain", "feature": "example.edit", "summary": "Multiplies every number. Rejects a gain of 0",
         "args": [{"name": "gain", "about": "what to multiply by", "type": "number", "default": 1, "min": -8, "max": 8}],
         "result": "the new numbers"},
        {"id": "file.import", "feature": "example.files", "summary": "Adds the numbers of files",
         "args": [{"name": "files", "about": "the files to add", "type": "files"}]},
        {"id": "view.zoom-in", "feature": "example.view", "summary": "Zooms in"}
    ],
    "save": [{"name": "format", "about": "txt, the default, or json", "type": "string"}]
}"#;

/// A stand-in for a tool: it notes each request and answers as a headless session would. It
/// implements two of the catalog's three commands.
fn tool(requests: &RefCell<Vec<Value>>) -> impl FnMut(&str) -> String + '_ {
    move |line| {
        let request: Value = serde_json::from_str(line).unwrap();
        requests.borrow_mut().push(request.clone());
        let ok = |result: Value| json!({"id": request["id"], "ok": true, "result": result});
        let answer = match request["op"].as_str().unwrap() {
            "commands" => ok(json!(["edit.gain", "file.import"])),
            "state" => ok(json!({"numbers": [1, 2], "tracks": [{"name": "first"}]})),
            "save" => ok(json!("numbers.txt")),
            "run" if request["args"]["gain"] == 0 => {
                json!({"id": request["id"], "ok": false, "error": "A gain of 0 leaves nothing."})
            }
            "run" if request["command"] == "edit.gain" => ok(json!([2, 4])),
            _ => ok(Value::Null),
        };
        answer.to_string()
    }
}

/// What a mode wrote for `args` and `input`: its exit code, its output and its errors.
fn served(
    args: &[&str],
    input: &str,
    requests: &RefCell<Vec<Value>>,
) -> (Option<u8>, String, String) {
    let args: Vec<String> = args.iter().map(|arg| (*arg).to_owned()).collect();
    let (mut output, mut errors) = (Vec::new(), Vec::new());
    let mut io = Io {
        input: &mut input.as_bytes(),
        output: &mut output,
        errors: &mut errors,
    };
    let code = serve("example", CATALOG, &args, &mut tool(requests), &mut io);
    let text = |bytes: Vec<u8>| String::from_utf8(bytes).unwrap();
    (code, text(output), text(errors))
}

fn none() -> RefCell<Vec<Value>> {
    RefCell::new(Vec::new())
}

#[test]
fn arguments_that_name_no_mode_are_left_to_the_window() {
    assert_eq!(served(&[], "", &none()).0, None);
    assert_eq!(served(&["song.wav", "voice.wav"], "", &none()).0, None);
}

#[test]
fn commands_lists_what_the_build_implements_and_takes_words_to_search_for() {
    let (code, all, _) = served(&["commands"], "", &none());
    assert_eq!(code, Some(0));
    assert_eq!(
        all,
        "edit.gain  Multiplies every number\nfile.import  Adds the numbers of files\n"
    );
    let (_, found, _) = served(&["commands", "FILES", "adds"], "", &none());
    assert_eq!(found, "file.import  Adds the numbers of files\n");
}

#[test]
fn describe_gives_a_commands_arguments_with_what_the_spec_says_of_them() {
    let (code, text, _) = served(&["describe", "edit.gain"], "", &none());
    assert_eq!(code, Some(0));
    assert!(
        text.contains("  Multiplies every number. Rejects a gain of 0"),
        "{text}"
    );
    assert!(
        text.contains("    gain (number; default 1; -8 to 8): what to multiply by"),
        "{text}"
    );
    assert!(text.contains("  Result: the new numbers"), "{text}");
    let (code, _, errors) = served(&["describe", "edit.nothing"], "", &none());
    assert_eq!(
        (code, errors.trim()),
        (
            Some(1),
            "edit.nothing is not a command; `commands` lists them"
        )
    );
}

#[test]
fn run_opens_runs_each_command_prints_the_results_and_saves() {
    let requests = none();
    let args = [
        "run",
        "--open",
        "a.txt",
        "--save",
        "out.txt",
        "--option",
        "format=json",
        "view.zoom-in",
        "edit.gain",
        "gain=2",
        "note=loud",
    ];
    let (code, output, _) = served(&args, "", &requests);
    assert_eq!((code, output.as_str()), (Some(0), "[2,4]\n"));
    let asked = requests.borrow();
    let ops: Vec<_> = asked
        .iter()
        .map(|request| request["op"].as_str().unwrap())
        .collect();
    assert_eq!(ops, ["open", "run", "run", "save"]);
    let here = std::env::current_dir().unwrap();
    assert_eq!(
        asked[0]["files"],
        json!([{"name": "a.txt", "path": here.join("a.txt")}])
    );
    assert_eq!(
        (&asked[1]["command"], &asked[1]["args"]),
        (&json!("view.zoom-in"), &json!({}))
    );
    assert_eq!(asked[2]["args"], json!({"gain": 2, "note": "loud"}));
    assert_eq!(asked[3]["path"], json!(here.join("out.txt")));
    assert_eq!(asked[3]["options"], json!({"format": "json"}));
    let (code, _, errors) = served(&["run", "gain=2"], "", &none());
    assert_eq!(
        (code, errors.trim()),
        (Some(1), "gain=2 comes before any command")
    );
}

#[test]
fn a_problem_goes_to_the_errors_with_exit_code_one() {
    let (code, output, errors) = served(&["run", "edit.gain", "gain=0"], "", &none());
    assert_eq!(
        (code, output.as_str(), errors.trim()),
        (Some(1), "", "A gain of 0 leaves nothing.")
    );
}

#[test]
fn batch_answers_each_step_with_a_line_and_stops_at_a_problem() {
    let steps = json!([
        {"run": "file.import", "args": {"files": ["a.txt"]}},
        {"state": ["tracks", 0, "name"]},
        {"run": "edit.gain", "args": {"gain": 0}},
        {"save": "never.txt"},
    ]);
    let requests = none();
    let (code, output, _) = served(&["batch"], &steps.to_string(), &requests);
    let lines: Vec<Value> = output
        .lines()
        .map(|line| serde_json::from_str(line).unwrap())
        .collect();
    assert_eq!(code, Some(1));
    assert_eq!(
        lines,
        [
            json!({"ok": true, "result": null}),
            json!({"ok": true, "result": "first"}),
            json!({"ok": false, "problem": "A gain of 0 leaves nothing."}),
        ]
    );
    assert!(
        requests
            .borrow()
            .iter()
            .all(|request| request["op"] != "save")
    );
    assert_eq!(requests.borrow()[0]["args"]["files"][0]["name"], "a.txt");
}

/// The answers of an MCP server to `messages`, one to a line.
fn mcp(messages: &[Value], requests: &RefCell<Vec<Value>>) -> Vec<Value> {
    let input: String = messages
        .iter()
        .map(|message| format!("{message}\n"))
        .collect();
    let (code, output, _) = served(&["mcp"], &input, requests);
    assert_eq!(code, Some(0));
    output
        .lines()
        .map(|line| serde_json::from_str(line).unwrap())
        .collect()
}

fn call(id: u64, name: &str, arguments: Value) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "method": "tools/call", "params": {"name": name, "arguments": arguments}})
}

#[test]
fn the_mcp_server_introduces_itself_and_lists_its_six_tools() {
    let answers = mcp(
        &[
            json!({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": {"name": "test", "version": "1"}}}),
            json!({"jsonrpc": "2.0", "method": "notifications/initialized"}),
            json!({"jsonrpc": "2.0", "id": 2, "method": "tools/list"}),
            json!({"jsonrpc": "2.0", "id": 3, "method": "resources/list"}),
        ],
        &none(),
    );
    assert_eq!(answers.len(), 3, "a notification gets no answer");
    assert_eq!(answers[0]["result"]["protocolVersion"], "2025-03-26");
    assert_eq!(answers[0]["result"]["serverInfo"]["name"], "example");
    assert!(
        answers[0]["result"]["instructions"]
            .as_str()
            .unwrap()
            .starts_with("The example tool edits")
    );
    let names: Vec<_> = answers[1]["result"]["tools"]
        .as_array()
        .unwrap()
        .iter()
        .map(|tool| tool["name"].as_str().unwrap())
        .collect();
    assert_eq!(
        names,
        ["commands", "describe", "open", "run", "state", "save"]
    );
    assert!(
        answers[1]["result"]["tools"][5]["description"]
            .as_str()
            .unwrap()
            .contains("format (string): txt, the default, or json")
    );
    assert_eq!(answers[2]["error"]["code"], -32601);
}

#[test]
fn a_tool_call_returns_text_and_a_problem_is_an_error_the_agent_can_read() {
    let answers = mcp(
        &[
            call(
                1,
                "run",
                json!({"command": "edit.gain", "args": {"gain": 2}}),
            ),
            call(
                2,
                "run",
                json!({"command": "edit.gain", "args": {"gain": 0}}),
            ),
            call(3, "state", json!({"path": ["numbers"]})),
            call(4, "describe", json!({"commands": ["edit.gain"]})),
            call(5, "commands", json!({"search": "zoom"})),
        ],
        &none(),
    );
    let text = |index: usize| {
        answers[index]["result"]["content"][0]["text"]
            .as_str()
            .unwrap()
            .to_owned()
    };
    assert_eq!(
        (
            text(0).replace(['\n', ' '], ""),
            &answers[0]["result"]["isError"]
        ),
        ("[2,4]".to_owned(), &json!(false))
    );
    assert_eq!(answers[1]["result"]["isError"], true);
    let problem = "A gain of 0 leaves nothing.\nThe command:\nedit.gain\n  Multiplies";
    assert!(text(1).starts_with(problem), "{}", text(1));
    assert_eq!(text(2).replace(['\n', ' '], ""), "[1,2]");
    assert!(text(3).starts_with("edit.gain\n  Multiplies every number"));
    assert_eq!(
        text(4),
        "There are none.",
        "a command the build does not implement is not listed"
    );
}

#[test]
fn an_agent_is_told_what_would_have_worked() {
    let both = json!({"commands": ["edit.gain", "list.import"]});
    let run = json!({"command": "edit.gain", "args": {"by": 2}});
    let answers = mcp(
        &[
            call(1, "describe", both),
            call(2, "describe", json!({"commands": ["list.sort"]})),
            call(3, "commands", json!({"search": "gain volume"})),
            call(4, "run", run),
            call(5, "state", json!({"path": ["name"]})),
            call(6, "state", json!({"path": ["numbers", 9]})),
        ],
        &none(),
    );
    let said = |index: usize| {
        let result = &answers[index]["result"];
        let text = result["content"][0]["text"].as_str().unwrap().to_owned();
        (text, result["isError"] == true)
    };
    let (text, wrong) = said(0);
    let near = "list.import is not a command. The closest:\nfile.import  Adds the numbers of files";
    assert!(
        text.starts_with("edit.gain\n") && text.ends_with(near),
        "{text}"
    );
    assert!(!wrong);
    assert_eq!(said(1), ("list.sort is not a command".to_owned(), true));
    assert_eq!(
        said(2).0,
        "None has all of these words. The closest:\nedit.gain  Multiplies every number"
    );
    assert!(said(3).0.contains("edit.gain lists no argument by"));
    let (text, wrong) = said(4);
    assert!(text.ends_with(". There are: numbers, tracks"), "{text}");
    assert!(wrong);
    assert!(said(5).0.ends_with("There is a list of 2, counted from 0"));
}

#[test]
fn a_list_that_is_too_long_has_the_ids_by_area() {
    let command = |id: String| json!({"id": id, "summary": "Does it"});
    let mut commands: Vec<Value> = (0..600)
        .map(|index| command(format!("text.type-{index}")))
        .collect();
    commands.push(command("file.print".to_owned()));
    let catalog = super::catalog::Catalog::parse(&json!({"commands": commands}).to_string());
    let list = catalog.listed(&[], "", 8000);
    assert_eq!(list.lines().count(), 3);
    assert!(list.contains("\ntext. type-0, type-1, "));
    assert!(list.ends_with("\nfile. print"));
}

#[test]
fn the_mcp_server_keeps_files_inside_its_folders() {
    let requests = none();
    let answers = mcp(
        &[
            call(1, "open", json!({"files": ["/etc/hostname"]})),
            call(2, "save", json!({"path": "../outside.txt"})),
            call(3, "save", json!({"path": "inside.txt"})),
        ],
        &requests,
    );
    for refused in &answers[..2] {
        assert_eq!(refused["result"]["isError"], true);
        let text = refused["result"]["content"][0]["text"].as_str().unwrap();
        assert!(
            text.contains("is outside the folders this server may use"),
            "{text}"
        );
    }
    assert_eq!(answers[2]["result"]["isError"], false);
    let ops: Vec<_> = requests
        .borrow()
        .iter()
        .map(|request| request["op"].clone())
        .collect();
    assert_eq!(
        ops,
        [json!("save")],
        "a refused file never reaches the tool"
    );
}

/// A folder of its own for one test's window.
fn window_folder(name: &str) -> std::path::PathBuf {
    let folder = std::env::temp_dir().join(format!("openware-agent-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&folder);
    folder
}

/// Asks the window in `folder` one thing from another thread, as an agent's process does, while
/// `window` draws its frames here, and returns the answer.
fn asked_of_window(
    window: &mut super::live::Live,
    folder: &std::path::Path,
    request: &'static str,
    requests: &RefCell<Vec<Value>>,
) -> Option<Value> {
    let context = egui::Context::default();
    let folder = folder.to_owned();
    let agent = std::thread::spawn(move || {
        // The window starts listening in its first frame.
        let connected = (0..100).find_map(|_| {
            std::thread::sleep(std::time::Duration::from_millis(20));
            super::live::connect_at(&folder)
        });
        connected.map(|mut remote| remote.ask(request))
    });
    let mut answer = tool(requests);
    while !agent.is_finished() {
        window.pump(&context, &mut answer);
        std::thread::sleep(std::time::Duration::from_millis(5));
    }
    agent
        .join()
        .unwrap()
        .map(|line| serde_json::from_str(&line).unwrap())
}

const GAIN: &str = r#"{"id": 7, "op": "run", "command": "edit.gain", "args": {"gain": 2}}"#;

#[test]
fn an_open_window_answers_an_agent_in_its_own_session_and_notes_what_was_asked() {
    let folder = window_folder("answers");
    super::live::switch(&folder, true);
    let mut window = super::live::Live::at(folder.clone());
    let requests = none();
    let answer = asked_of_window(&mut window, &folder, GAIN, &requests).expect("a connection");
    assert_eq!(answer, json!({"id": 7, "ok": true, "result": [2, 4]}));
    assert_eq!(requests.borrow().len(), 1, "the window's session ran it");
    let log = std::fs::read_to_string(folder.join("agent.log")).unwrap();
    assert!(log.contains(r#""command":"edit.gain""#), "{log}");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(folder.join("agent.token"))
            .unwrap()
            .permissions()
            .mode();
        assert_eq!(mode & 0o077, 0, "only its owner reads the token");
    }
    let _ = std::fs::remove_dir_all(&folder);
}

#[test]
fn a_window_lets_nobody_in_without_its_token_or_once_the_person_switches_agents_off() {
    let folder = window_folder("refuses");
    let mut window = super::live::Live::at(folder.clone());
    let requests = none();
    assert!(
        asked_of_window(&mut window, &folder, GAIN, &requests).is_none(),
        "agents are off until the person switches them on"
    );
    super::live::switch(&folder, true);
    window.look_again();
    assert!(asked_of_window(&mut window, &folder, GAIN, &requests).is_some());

    // A program that does not hold the window's token proves nothing to it.
    let token = std::fs::read_to_string(folder.join("agent.token")).unwrap();
    std::fs::write(folder.join("agent.token"), "0".repeat(64)).unwrap();
    assert!(super::live::connect_at(&folder).is_none());
    std::fs::write(folder.join("agent.token"), token).unwrap();

    super::live::switch(&folder, false);
    window.look_again();
    window.pump(&egui::Context::default(), &mut tool(&requests));
    assert!(
        !folder.join("agent.json").exists(),
        "nothing says where to connect any more"
    );
    assert!(super::live::connect_at(&folder).is_none());
    assert_eq!(requests.borrow().len(), 1);
    let _ = std::fs::remove_dir_all(&folder);
}

#[test]
fn a_picture_is_a_png_file_in_base64() {
    use super::picture::{base64, png};
    assert_eq!(
        [base64(b"M"), base64(b"Ma"), base64(b"Man")],
        ["TQ==", "TWE=", "TWFu"]
    );
    let file = png([2, 1], &[255, 0, 0, 255, 0, 0, 255, 255]);
    assert_eq!(file[..8], [0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a]);
    assert_eq!(file[12..16], *b"IHDR");
    assert_eq!(
        file[16..24],
        [0, 0, 0, 2, 0, 0, 0, 1],
        "two pixels wide and one high"
    );
    assert_eq!(
        file[file.len() - 8..],
        [b'I', b'E', b'N', b'D', 0xae, 0x42, 0x60, 0x82]
    );
    let mut pixels = Vec::new();
    let packed = &file[41..file.len() - 16];
    std::io::Read::read_to_end(&mut flate2::read::ZlibDecoder::new(packed), &mut pixels).unwrap();
    assert_eq!(
        pixels,
        [0, 255, 0, 0, 255, 0, 0, 255, 255],
        "a row is its filter, then its pixels"
    );
}

#[test]
fn a_session_of_its_own_has_no_window_to_picture() {
    let answers = mcp(&[call(1, "screenshot", json!({}))], &none());
    assert_eq!(answers[0]["result"]["isError"], true);
    let listed = mcp(
        &[json!({"jsonrpc": "2.0", "id": 1, "method": "tools/list"})],
        &none(),
    );
    assert_eq!(listed[0]["result"]["tools"].as_array().unwrap().len(), 6);
}
