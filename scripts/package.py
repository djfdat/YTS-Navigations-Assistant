#!/usr/bin/env python3
"""Build distribution packages for Chrome/Chromium (.zip) and Firefox (.xpi)."""

from __future__ import annotations

import hashlib
import json
import sys
import zipfile
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT_DIR / "dist"
MANIFEST_PATH = ROOT_DIR / "manifest.json"
PACKAGE_SLUG = "yts-navigation-assistant"
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
FIXED_ZIP_TIME = (2025, 1, 1, 0, 0, 0)


def load_and_validate_manifest() -> tuple[dict, list[str]]:
    if not MANIFEST_PATH.is_file():
        raise FileNotFoundError(f"Missing manifest: {MANIFEST_PATH}")

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))

    if manifest.get("manifest_version") != 3:
        raise ValueError("manifest.json must declare manifest_version: 3")
    for required_key in ("name", "version", "description", "icons", "content_scripts"):
        if not manifest.get(required_key):
            raise ValueError(f"manifest.json is missing required field: {required_key}")

    referenced_files: set[str] = set()

    for size, icon_rel in manifest["icons"].items():
        icon_path = ROOT_DIR / icon_rel
        if not icon_path.is_file():
            raise FileNotFoundError(f"Missing icon ({size}): {icon_rel}")
        if icon_path.suffix.lower() == ".png":
            header = icon_path.read_bytes()[:8]
            if header != PNG_SIGNATURE:
                raise ValueError(f"Invalid PNG header in {icon_rel}")
        referenced_files.add(icon_rel)

    for entry in manifest["content_scripts"]:
        for key in ("js", "css"):
            for asset_rel in entry.get(key, []):
                asset_path = ROOT_DIR / asset_rel
                if not asset_path.is_file():
                    raise FileNotFoundError(f"Missing content script asset: {asset_rel}")
                referenced_files.add(asset_rel)

    return manifest, sorted(referenced_files)


def write_zip_entry(zf: zipfile.ZipFile, arcname: str, data: bytes) -> None:
    info = zipfile.ZipInfo(filename=arcname, date_time=FIXED_ZIP_TIME)
    info.compress_type = zipfile.ZIP_DEFLATED
    info.external_attr = 0o644 << 16
    zf.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)


def build_archive(output_path: Path, manifest_obj: dict, asset_paths: list[str]) -> None:
    manifest_bytes = (json.dumps(manifest_obj, indent=2) + "\n").encode("utf-8")

    with zipfile.ZipFile(output_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        write_zip_entry(zf, "manifest.json", manifest_bytes)
        for rel_path in asset_paths:
            file_bytes = (ROOT_DIR / rel_path).read_bytes()
            write_zip_entry(zf, rel_path, file_bytes)


def verify_archive(archive_path: Path, expected_files: list[str]) -> None:
    with zipfile.ZipFile(archive_path, "r") as zf:
        bad_file = zf.testzip()
        if bad_file is not None:
            raise ValueError(f"Corrupt entry in {archive_path.name}: {bad_file}")
        names = sorted(zf.namelist())
        expected = sorted(["manifest.json", *expected_files])
        if names != expected:
            raise ValueError(
                f"Archive contents mismatch in {archive_path.name}: "
                f"got {names}, expected {expected}"
            )
        json.loads(zf.read("manifest.json").decode("utf-8"))


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> int:
    manifest, asset_paths = load_and_validate_manifest()
    version = manifest["version"]

    DIST_DIR.mkdir(parents=True, exist_ok=True)

    chrome_manifest = {
        key: value for key, value in manifest.items() if key != "browser_specific_settings"
    }
    chrome_archive = DIST_DIR / f"{PACKAGE_SLUG}-v{version}-chrome.zip"
    firefox_archive = DIST_DIR / f"{PACKAGE_SLUG}-v{version}-firefox.xpi"

    build_archive(chrome_archive, chrome_manifest, asset_paths)
    build_archive(firefox_archive, manifest, asset_paths)

    verify_archive(chrome_archive, asset_paths)
    verify_archive(firefox_archive, asset_paths)

    artifacts = [chrome_archive, firefox_archive]
    checksum_lines = [f"{sha256_file(p)}  {p.name}" for p in artifacts]
    checksums_path = DIST_DIR / "SHA256SUMS.txt"
    checksums_path.write_text("\n".join(checksum_lines) + "\n", encoding="utf-8")

    print(f"Packaged {manifest['name']} v{version}:")
    for path in artifacts:
        size = path.stat().st_size
        print(f"  - {path.relative_to(ROOT_DIR)} ({size:,} bytes)")
    print(f"  - {checksums_path.relative_to(ROOT_DIR)}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"Packaging failed: {exc}", file=sys.stderr)
        raise SystemExit(1)
