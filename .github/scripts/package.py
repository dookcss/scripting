"""Validate scripting-repo.json and build reproducible .scripting archives."""
from __future__ import annotations

import json
import re
import sys
import unicodedata
from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
TAG_RE = re.compile(r"^[a-z0-9-]{1,24}$")
SEMVER_RE = re.compile(r"^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$")
MAX_SCRIPT_BYTES = 20 * 1024 * 1024
MARKER = "<!-- dookcss/scripting:release.yml:v1 -->"


def unique_pairs(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("Duplicate JSON key")
    return result


def load_manifest(root: Path) -> list[dict]:
    manifest_path = root / "scripting-repo.json"
    manifest = json.loads(manifest_path.read_bytes(), object_pairs_hook=unique_pairs)
    if not isinstance(manifest, dict) or manifest.get("schemaVersion") != 1:
        raise ValueError("scripting-repo.json: schemaVersion must be 1")
    scripts = manifest.get("scripts")
    if not isinstance(scripts, list) or not scripts:
        raise ValueError("scripting-repo.json: scripts must be a non-empty array")

    seen_slugs: set[str] = set()
    seen_paths: set[str] = set()
    entries: list[dict] = []
    for item in scripts:
        if not isinstance(item, dict):
            raise ValueError("scripting-repo.json: each script entry must be an object")
        slug = item.get("slug")
        path = item.get("path")
        if not isinstance(slug, str) or not (2 <= len(slug) <= 48) or not SLUG_RE.fullmatch(slug):
            raise ValueError(f"Invalid slug: {slug!r}")
        if not isinstance(path, str) or not path or path.startswith(("/", ".")) or ".." in Path(path).parts:
            raise ValueError(f"Invalid path for {slug}: {path!r}")
        if slug in seen_slugs:
            raise ValueError(f"Duplicate slug: {slug}")
        path_key = path.casefold()
        if path_key in seen_paths:
            raise ValueError(f"Duplicate path: {path}")

        tags = item.get("tags", [])
        if tags is not None:
            if not isinstance(tags, list) or len(tags) > 8:
                raise ValueError(f"Invalid tags for {slug}: must be a list of at most 8 items")
            for tag in tags:
                if not isinstance(tag, str) or not TAG_RE.fullmatch(tag):
                    raise ValueError(f"Invalid tag {tag!r} for {slug}")

        seen_slugs.add(slug)
        seen_paths.add(path_key)
        entries.append({"slug": slug, "path": path})

    scripts_root = root / "scripts"
    if scripts_root.is_dir():
        discovered = {
            p.relative_to(root).as_posix()
            for p in scripts_root.iterdir()
            if p.is_dir() and (p / "script.json").is_file()
        }
        listed = {e["path"] for e in entries}
        missing = sorted(discovered - listed)
        if missing:
            raise ValueError(f"Unregistered script directories in scripts/: {missing}")

    return entries


def build(root: Path, output: Path) -> None:
    entries = load_manifest(root)
    output.mkdir(parents=True, exist_ok=False)

    for entry_spec in sorted(entries, key=lambda e: e["slug"]):
        slug = entry_spec["slug"]
        rel_dir = entry_spec["path"]
        project = root / rel_dir
        if not project.is_dir() or project.is_symlink():
            raise ValueError(f"Missing or unsafe script directory: {rel_dir}")

        files: dict[str, bytes] = {}
        seen: set[str] = set()
        total_size = 0
        for path in sorted(project.rglob("*")):
            name = path.relative_to(project).as_posix()
            if name in (".DS_Store", ".gitkeep") or name.endswith(("/.DS_Store", "/.gitkeep")):
                continue
            key = unicodedata.normalize("NFC", name).casefold()
            if path.is_symlink() or key in seen or "\\" in name:
                raise ValueError(f"Unsafe or conflicting path: {path}")
            seen.add(key)
            if path.is_dir():
                continue
            data = path.read_bytes()
            if data.startswith(b"version https://git-lfs.github.com/spec/v1\n"):
                raise ValueError(f"Unresolved Git LFS pointer: {path}")
            total_size += len(data)
            files[name] = data

        if total_size > MAX_SCRIPT_BYTES:
            raise ValueError(f"{rel_dir}: exceeds {MAX_SCRIPT_BYTES} byte limit ({total_size} bytes)")

        if "script.json" not in files:
            raise ValueError(f"{rel_dir}: missing script.json")
        metadata = json.loads(files["script.json"].decode("utf-8"), object_pairs_hook=unique_pairs)
        if not isinstance(metadata, dict):
            raise ValueError(f"{rel_dir}: script.json must be a JSON object")
        for req in ("name", "icon", "color"):
            if not isinstance(metadata.get(req), str) or not metadata[req].strip():
                raise ValueError(f"{rel_dir}: script.json missing required field {req!r}")
        version = metadata.get("version")
        if not isinstance(version, str) or not SEMVER_RE.fullmatch(version):
            raise ValueError(f"{rel_dir}: script.json invalid SemVer version {version!r}")
        entry_file = metadata.get("entry") or "index.tsx"
        if not isinstance(entry_file, str) or entry_file not in files:
            raise ValueError(f"{rel_dir}: missing entry file {entry_file!r}")

        archive = output / f"{slug}.scripting"
        with ZipFile(archive, "x") as zf:
            for name, data in files.items():
                info = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                zf.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=9)

        with ZipFile(archive) as zf:
            if zf.namelist() != list(files) or any(zf.read(k) != v for k, v in files.items()):
                raise ValueError(f"Archive verification failed: {archive}")

        print(f"{sha256(archive.read_bytes()).hexdigest()}  {archive.name}")


def expired(releases: list[dict], current: int) -> list[dict]:
    managed = [
        r
        for r in releases
        if not r.get("draft")
        and not r.get("prerelease")
        and re.fullmatch(r"scripts-[0-9]+-[0-9]+", r.get("tag_name") or "")
        and (r.get("author") or {}).get("login") == "github-actions[bot]"
        and MARKER in (r.get("body") or "")
    ]
    managed.sort(key=lambda r: (r["published_at"], r["id"]), reverse=True)
    if not managed or managed[0]["id"] != current:
        raise ValueError("Current release is not the newest managed release; refusing cleanup")
    return managed[3:]


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit("Usage: package.py <output_dir> | marker | expired <current_release_id>")
    if sys.argv[1] == "expired":
        for release in expired(json.load(sys.stdin), int(sys.argv[2])):
            print(release["id"], release["tag_name"])
    elif sys.argv[1] == "marker":
        print(MARKER)
    else:
        build(Path.cwd(), Path(sys.argv[1]))
