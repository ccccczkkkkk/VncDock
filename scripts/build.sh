#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT"

DEV_MODE=0
for arg in "$@"; do
  case "$arg" in
    --dev)
      DEV_MODE=1
      ;;
    -h|--help)
      echo "Usage: $0 [--dev]"
      echo "  --dev    Run Tauri in development mode (npm run tauri dev)"
      echo "  (default) Build VncDock release artifacts and archive to outputs/v<version>/"
      exit 0
      ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 1
      ;;
  esac
done

if [ "$DEV_MODE" -eq 1 ]; then
  npm run tauri dev
  exit 0
fi

# Optionally embed standalone TigerVNC viewer into VncDock via build.rs
if [ -z "${VNCDOCK_EMBED_VIEWER:-}" ] && [ -f "$PROJECT_ROOT/src-tauri/vendor/tigervnc/vncviewer" ]; then
  export VNCDOCK_EMBED_VIEWER="$PROJECT_ROOT/src-tauri/vendor/tigervnc/vncviewer"
  echo "Embedding TigerVNC Viewer into VncDock: $VNCDOCK_EMBED_VIEWER"
fi

npm run tauri build

VERSION="$(node -p "require('./src-tauri/tauri.conf.json').version")"
if [ -z "$VERSION" ]; then
  echo "Failed to read version from src-tauri/tauri.conf.json" >&2
  exit 1
fi

OUT_DIR="$PROJECT_ROOT/outputs/v$VERSION"
mkdir -p "$OUT_DIR"

# Archive raw release binary if produced (e.g. when bundle.active is false)
BUILT_BIN="$PROJECT_ROOT/src-tauri/target/release/vncdock"
if [ -f "$BUILT_BIN" ]; then
  cp -f "$BUILT_BIN" "$OUT_DIR/vncdock"
  chmod +x "$OUT_DIR/vncdock"
fi

# Archive platform bundle artifacts if produced
BUNDLE_DIR="$PROJECT_ROOT/src-tauri/target/release/bundle"
if [ -d "$BUNDLE_DIR" ]; then
  shopt -s nullglob
  for item in \
    "$BUNDLE_DIR"/macos/*.app \
    "$BUNDLE_DIR"/dmg/*.dmg \
    "$BUNDLE_DIR"/appimage/*.AppImage \
    "$BUNDLE_DIR"/deb/*.deb \
    "$BUNDLE_DIR"/rpm/*.rpm; do
    if [ -d "$item" ]; then
      rm -rf "$OUT_DIR/$(basename "$item")"
      cp -R "$item" "$OUT_DIR/"
    elif [ -f "$item" ]; then
      cp -f "$item" "$OUT_DIR/"
    fi
  done
  shopt -u nullglob
fi

# Optionally bundle portable TigerVNC binaries from src-tauri/vendor/tigervnc/
VENDOR_SRC="$PROJECT_ROOT/src-tauri/vendor/tigervnc"
VENDOR_DEST="$OUT_DIR/vendor/tigervnc"
BUNDLED_COUNT=0
if [ -d "$VENDOR_SRC" ]; then
  shopt -s nullglob
  vendor_items=("$VENDOR_SRC"/*)
  shopt -u nullglob
  for item in "${vendor_items[@]}"; do
    base="$(basename "$item")"
    [ "$base" = ".gitkeep" ] && continue
    mkdir -p "$VENDOR_DEST"
    if [ -d "$item" ]; then
      rm -rf "$VENDOR_DEST/$base"
      if command -v ditto >/dev/null 2>&1; then
        ditto "$item" "$VENDOR_DEST/$base"
      else
        cp -R "$item" "$VENDOR_DEST/"
      fi
    elif [ -f "$item" ]; then
      cp -p "$item" "$VENDOR_DEST/$base"
    fi
    BUNDLED_COUNT=$((BUNDLED_COUNT + 1))
  done
fi

# On macOS, fall back to bundling /Applications/TigerVNC Viewer*.app (or ~/Applications)
if [ "$(uname -s)" = "Darwin" ]; then
  shopt -s nullglob
  existing_mac_apps=("$VENDOR_DEST"/TigerVNC\ Viewer*.app)
  shopt -u nullglob
  if [ "${#existing_mac_apps[@]}" -eq 0 ]; then
    shopt -s nullglob
    mac_candidates=(/Applications/TigerVNC\ Viewer*.app "$HOME"/Applications/TigerVNC\ Viewer*.app)
    shopt -u nullglob
    if [ "${#mac_candidates[@]}" -gt 0 ]; then
      app_src="${mac_candidates[0]}"
      app_name="$(basename "$app_src")"
      mkdir -p "$VENDOR_DEST"
      rm -rf "$VENDOR_DEST/$app_name"
      if command -v ditto >/dev/null 2>&1; then
        ditto "$app_src" "$VENDOR_DEST/$app_name"
      else
        cp -R "$app_src" "$VENDOR_DEST/"
      fi
      BUNDLED_COUNT=$((BUNDLED_COUNT + 1))
      echo "Bundled macOS TigerVNC Viewer from: $app_src"
    fi
  fi
fi

# Generate SHA256SUMS.txt for archived regular files
hash_file() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print $1}'
  else
    echo ""
  fi
}

SUM_FILE="$OUT_DIR/SHA256SUMS.txt"
: > "$SUM_FILE"
if command -v sha256sum >/dev/null 2>&1 || command -v shasum >/dev/null 2>&1; then
  (
    cd "$OUT_DIR"
    while IFS= read -r rel; do
      rel="${rel#./}"
      [ "$rel" = "SHA256SUMS.txt" ] && continue
      digest="$(hash_file "$rel")"
      if [ -n "$digest" ]; then
        printf '%s  %s\n' "$digest" "$rel" >> "$SUM_FILE"
      fi
    done < <(find . -maxdepth 3 -type f | LC_ALL=C sort)
  )
fi

echo "VncDock release artifacts archived to: $OUT_DIR"
if [ "$BUNDLED_COUNT" -gt 0 ]; then
  echo "Bundled $BUNDLED_COUNT portable TigerVNC item(s) into $VENDOR_DEST"
else
  echo "Note: No portable TigerVNC binaries found in src-tauri/vendor/tigervnc/."
fi
