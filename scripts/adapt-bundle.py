import base64
import hashlib
import json
import re
import shutil
import stat
import sys
from pathlib import Path, PurePosixPath
from zipfile import ZipFile


REQUIRED = {
    ".node_version.txt", "README", "ferretdb", "main.js", "node",
    "node-runtime", "programs", "server", "star.json",
}


def unpack(source, output):
    with ZipFile(source) as archive:
        for member in archive.infolist():
            path = PurePosixPath(member.filename)
            if len(path.parts) < 2 or path.parts[0] != "bundle" or path.parts[1] not in REQUIRED:
                continue
            if ".." in path.parts:
                raise ValueError(f"Unexpected release path: {path}")
            target = output.joinpath(*path.parts)
            mode = member.external_attr >> 16
            if member.is_dir():
                target.mkdir(parents=True, exist_ok=True)
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                if stat.S_ISLNK(mode):
                    target.symlink_to(archive.read(member).decode())
                else:
                    with archive.open(member) as src, target.open("wb") as dst:
                        shutil.copyfileobj(src, dst)
                    target.chmod((mode & 0o777) or 0o644)


def replace_once(text, original, replacement):
    if text.count(original) != 1:
        raise ValueError(f"Expected one upstream match for {original!r}")
    return text.replace(original, replacement, 1)


def add_desktop_module(bundle):
    boilerplate = bundle / "programs/server/packages/boilerplate-generator.js"
    text = boilerplate.read_text()
    web_head = "        '</head>',\n        '<body>'"
    with_module = "        '<script type=\"module\" src=\"/dopame-bridge.js\"></script>',\n" + web_head
    boilerplate.chmod(boilerplate.stat().st_mode | stat.S_IWUSR)
    boilerplate.write_text(replace_once(text, web_head, with_module))


def adapt_client(bundle):
    client = bundle / "programs/web.browser"
    manifest_path = client / "program.json"
    manifest = json.loads(manifest_path.read_text())
    entry, = [item for item in manifest["manifest"] if item["type"] == "js"]
    original = client / entry["path"]
    text = original.read_text()
    for handler in (".js-delete-selected-boards", ".js-archive-board", ".js-archive-selected-boards"):
        name = f'"click {handler}"(e){{'
        text = replace_once(text, name, "async " + name)
    drop = '"drop .js-open-archived-board"(e){if(CW(e)||C$(e))'
    text = replace_once(text, drop, "async " + drop)
    archive_call = 'confirm(nV.K.__("archive-board-confirm"))'
    if text.count(archive_call) != 3:
        raise ValueError("Expected three archive board confirmations")
    text = text.replace(archive_call, '(await globalThis.dopameConfirm(nV.K.__("archive-board-confirm")))')
    text = replace_once(
        text, 'confirm(nV.K.__("delete-board-confirm-popup"))',
        '(await globalThis.dopameConfirm(nV.K.__("delete-board-confirm-popup")))',
    )
    text = replace_once(
        text, 'confirm(nV.K.__("delete-all-notifications-confirm"))',
        '(yield globalThis.dopameConfirm(nV.K.__("delete-all-notifications-confirm")))',
    )
    # Reuse WeKan's actual filter state. Query parameters are only read on
    # initial board entry, so changing the URL on the same board is insufficient.
    filter_registration = 'ae.providers.register({id:"wekan.date-recency"'
    expose_filter = (
        'globalThis.dopameApplyLabelFilter=(labelId)=>{ae.reset();ae.labelIds.add(labelId)};'
    )
    text = replace_once(text, filter_registration, expose_filter + filter_registration)

    # The upstream Gantt styles are embedded twice in the common client JS.
    # Keep its font fallback offline even before a board or chart is opened.
    pattern = r'@font-face\{font-family:Inter;[^{}]*src:url\(https://fonts\.gstatic\.com/s/inter/v20/[^)]+\)[^{}]*\}'
    text, removed = re.subn(pattern, "", text)
    if removed != 12:
        raise ValueError(f"Expected 12 remote Inter font declarations, got {removed}")
    content = text.encode()
    hashed = hashlib.sha1(content).hexdigest()
    app_name = hashed + ".js"
    (client / app_name).write_bytes(content)
    original.unlink()
    entry.update(
        path=app_name, url=entry["url"].replace(original.name, app_name, 1),
        size=len(content), hash=hashed,
        sri=base64.b64encode(hashlib.sha512(content).digest()).decode(),
    )
    manifest_path.chmod(manifest_path.stat().st_mode | stat.S_IWUSR)
    manifest_path.write_text(json.dumps(manifest, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    destination = Path(sys.argv[2])
    unpack(Path(sys.argv[1]), destination)
    add_desktop_module(destination / "bundle")
    adapt_client(destination / "bundle")
