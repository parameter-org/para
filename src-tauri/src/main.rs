// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod protocol;
mod settings;
mod study;
mod wire;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(commands::Open::default())
        .register_uri_scheme_protocol("course", |context, request| {
            protocol::respond(context.app_handle(), &request)
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_examples,
            commands::open_example,
            commands::open_course,
            commands::reopen_course,
            commands::close_course,
            commands::course_snapshot,
            commands::current_step,
            commands::submit_answer,
            commands::course_build,
            commands::record_lesson,
            commands::smoke_enabled,
            commands::smoke_report,
            commands::smoke_conformance_course,
            study::queue_view,
            study::plan_list,
            study::use_plan,
            study::topic_action,
            study::save_plan,
            study::plans_folder,
            study::study_stats,
        ])
        .run(tauri::generate_context!())
        .expect("error while running parameter");
}
