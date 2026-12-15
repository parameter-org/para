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
            commands::library_open,
            commands::library_add,
            commands::library_add_example,
            commands::library_remove,
            commands::library_snapshots,
            study::current_step,
            study::submit_answer,
            study::record_lesson,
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
            study::course_study,
            study::set_topic_choice,
            study::set_topic_order,
            study::set_milestones,
            study::topic_history,
            study::set_course_settings,
            study::load_milestones,
            study::save_milestone,
            settings::app_settings,
            settings::set_retention,
        ])
        .run(tauri::generate_context!())
        .expect("error while running parameter");
}
