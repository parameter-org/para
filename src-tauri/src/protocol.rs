//! The `course` scheme: how the page loads the open course.
//!
//! Every file of the open course has an address, `course://localhost/<path>`.
//! A lesson, a prompt, a snippet, a component, a stylesheet, and a data file
//! are served as JavaScript modules, built when the course was opened. An image, a sound, or a video
//! is served as itself, in ranges when the page asks for a range, which is
//! how a player seeks. The page loads all of them the way it loads anything:
//! `import()` for a module, `src` for media.

use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

use http_range::HttpRange;
use parameter_course::{FileKind, course_path, kind_of};
use percent_encoding::percent_decode_str;
use tauri::http::{Request, Response, StatusCode, header};
use tauri::{AppHandle, Manager};

use crate::commands::{AppModules, Open};

const SCRIPT: &str = "text/javascript; charset=utf-8";

pub fn respond(app: &AppHandle, request: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    let path = percent_decode_str(request.uri().path()).decode_utf8_lossy();
    let path = path.trim_start_matches('/');
    let found = if let Some(module) = path.strip_prefix("@app/") {
        app_module(app, module)
    } else {
        course(app, path, request)
    };
    found.unwrap_or_else(|message| reply(StatusCode::NOT_FOUND, "text/plain; charset=utf-8", message.into_bytes()))
}

fn reply(status: StatusCode, content_type: &str, body: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, content_type)
        // A module is imported from the page, which is another origin.
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::CACHE_CONTROL, "no-store")
        .body(body)
        .unwrap_or_default()
}

/// A module the app provides, as a module a course can import by name. The
/// page keeps the real thing, and this hands it on.
fn app_module(app: &AppHandle, module: &str) -> Result<Response<Vec<u8>>, String> {
    let known = app.state::<AppModules>();
    let known = known.0.lock().map_err(|_| "the app modules are not available")?;
    let names = known
        .get(module)
        .ok_or_else(|| format!("`{module}` is not a module the app provides"))?;
    let names: Vec<&str> = names
        .iter()
        .map(String::as_str)
        .filter(|name| *name != "default" && is_identifier(name))
        .collect();
    let code = format!(
        "const provided = globalThis.__parameter_modules[{module:?}];\nexport default provided;\nexport const {{ {} }} = provided;\n",
        names.join(", ")
    );
    Ok(reply(StatusCode::OK, SCRIPT, code.into_bytes()))
}

fn is_identifier(name: &str) -> bool {
    let mut chars = name.chars();
    chars
        .next()
        .is_some_and(|c| c.is_ascii_alphabetic() || c == '_' || c == '$')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$')
}

fn course(app: &AppHandle, path: &str, request: &Request<Vec<u8>>) -> Result<Response<Vec<u8>>, String> {
    let open = app.state::<Open>();
    let open = open.0.lock().map_err(|_| "the open course is not available")?;
    let opened = open.as_ref().ok_or("no course is open")?;
    match kind_of(path) {
        Some(FileKind::Mdx | FileKind::Script | FileKind::Style | FileKind::Data) => {
            let code = opened
                .modules
                .get(path)
                .ok_or_else(|| format!("`{path}` was not built with the course"))?;
            Ok(reply(StatusCode::OK, SCRIPT, code.clone().into_bytes()))
        }
        Some(FileKind::Media(media_type)) => {
            if request.uri().query() == Some("module") {
                // What a script gets when it imports a picture: its address.
                let code = "export default import.meta.url.split(\"?\")[0];\n";
                return Ok(reply(StatusCode::OK, SCRIPT, code.as_bytes().to_vec()));
            }
            media(&opened.session.course().root, path, media_type, request)
        }
        None => Err(format!("`{path}` is not a kind of file a course can show")),
    }
}

/// The most of a file sent in answer to one range request. A player asks
/// for the next part when it wants it.
const CHUNK: u64 = 1024 * 1024;

/// An image, a sound, or a video. A request for a range reads only that
/// range from the file, so a long video is never held in memory whole.
fn media(root: &Path, path: &str, media_type: &str, request: &Request<Vec<u8>>) -> Result<Response<Vec<u8>>, String> {
    let on_disk = course_path(root, path).map_err(|error| error.to_string())?;
    let mut file = File::open(on_disk).map_err(|error| error.to_string())?;
    let total = file.metadata().map_err(|error| error.to_string())?.len();
    let wanted = request
        .headers()
        .get(header::RANGE)
        .and_then(|value| value.to_str().ok());
    let Some(wanted) = wanted else {
        let mut bytes = Vec::with_capacity(total as usize);
        file.read_to_end(&mut bytes).map_err(|error| error.to_string())?;
        let mut response = reply(StatusCode::OK, media_type, bytes);
        response
            .headers_mut()
            .insert(header::ACCEPT_RANGES, header::HeaderValue::from_static("bytes"));
        return Ok(response);
    };
    let content_range = |value: String| header::HeaderValue::from_str(&value).map_err(|_| "bad header".to_string());
    let Some(range) = HttpRange::parse(wanted, total)
        .ok()
        .and_then(|ranges| ranges.into_iter().next())
    else {
        let mut response = reply(StatusCode::RANGE_NOT_SATISFIABLE, media_type, Vec::new());
        response
            .headers_mut()
            .insert(header::CONTENT_RANGE, content_range(format!("bytes */{total}"))?);
        return Ok(response);
    };
    let length = range.length.min(CHUNK);
    let mut bytes = vec![0; length as usize];
    file.seek(SeekFrom::Start(range.start))
        .map_err(|error| error.to_string())?;
    file.read_exact(&mut bytes).map_err(|error| error.to_string())?;
    let mut response = reply(StatusCode::PARTIAL_CONTENT, media_type, bytes);
    let headers = response.headers_mut();
    headers.insert(header::ACCEPT_RANGES, header::HeaderValue::from_static("bytes"));
    let last = range.start + length - 1;
    headers.insert(
        header::CONTENT_RANGE,
        content_range(format!("bytes {}-{last}/{total}", range.start))?,
    );
    Ok(response)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ask(root: &Path, range: Option<&str>) -> Response<Vec<u8>> {
        let mut request = Request::builder().uri("course://localhost/clip.mp4");
        if let Some(range) = range {
            request = request.header(header::RANGE, range);
        }
        media(root, "clip.mp4", "video/mp4", &request.body(Vec::new()).unwrap()).unwrap()
    }

    #[test]
    fn a_range_request_gets_only_that_range() {
        let root = std::env::temp_dir().join(format!("parameter-media-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        let bytes: Vec<u8> = (0..=255).cycle().take(3 * CHUNK as usize).collect();
        std::fs::write(root.join("clip.mp4"), &bytes).unwrap();
        let total = bytes.len();

        let whole = ask(&root, None);
        assert_eq!(whole.status(), StatusCode::OK);
        assert_eq!(whole.body().len(), total);

        let part = ask(&root, Some("bytes=10-19"));
        assert_eq!(part.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(part.body().as_slice(), &bytes[10..20]);
        assert_eq!(part.headers()[header::CONTENT_RANGE], format!("bytes 10-19/{total}"));

        let tail = ask(&root, Some("bytes=-5"));
        assert_eq!(tail.body().as_slice(), &bytes[total - 5..]);

        // An open-ended range is answered a part at a time.
        let open = ask(&root, Some("bytes=100-"));
        assert_eq!(open.body().len(), CHUNK as usize);
        assert_eq!(
            open.headers()[header::CONTENT_RANGE],
            format!("bytes 100-{}/{total}", 100 + CHUNK - 1)
        );

        let past = ask(&root, Some(&format!("bytes={total}-")));
        assert_eq!(past.status(), StatusCode::RANGE_NOT_SATISFIABLE);
        let _ = std::fs::remove_dir_all(&root);
    }
}
