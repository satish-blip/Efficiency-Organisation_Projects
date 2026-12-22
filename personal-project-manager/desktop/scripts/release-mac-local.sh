#!/usr/bin/env bash
# Fast local Mac release builder for Sundial.
# Builds Universal .dmg + Universal/arm64/x64 updater tarballs on your Mac in ~1 minute
# (zero GitHub macOS runner queue), uploads them to the GitHub Release, and triggers
# GitHub Actions (windows-latest + ubuntu-latest) to build Windows, sign all Mac tarballs
# with TAURI_SIGNING_PRIVATE_KEY, generate latest.json, and publish the release.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
REPO_DIR="$(cd "$APP_DIR/.." && pwd)"

export PATH="$HOME/.cargo/bin:/opt/homebrew/bin:$PATH"
if ! command -v node >/dev/null 2>&1; then
  PORTABLE_NODE="/Users/satishthuwal/.gemini/antigravity/brain/a1de98bc-ddd9-4601-aa5e-8e0f90d77ae6/scratch/node/bin"
  [ -d "$PORTABLE_NODE" ] && export PATH="$PORTABLE_NODE:$PATH"
fi

cd "$APP_DIR"
VERSION="$(node -p "require('./package.json').version")"
TAG="Sundial-v$VERSION"
echo "=== Building Sundial $VERSION ($TAG) locally on macOS ==="

# Ensure standalone HTML is prepared for Tauri
node desktop/scripts/prepare-frontend.mjs

# Run Rust tests locally
cargo test --manifest-path desktop/src-tauri/Cargo.toml

# Install desktop deps if needed
cd "$APP_DIR/desktop"
if [ ! -d node_modules ]; then
  npm ci
fi

# Build Universal .dmg + arch-specific .app bundles (~50% smaller updater downloads)
echo "=== Compiling Universal macOS .dmg + .app ==="
npm run build -- --target universal-apple-darwin
echo "=== Packaging arm64 & x64 updater bundles ==="
npm run build -- --target aarch64-apple-darwin --bundles app
npm run build -- --target x86_64-apple-darwin --bundles app

# Package release artifacts into personal-project-manager/out/
cd "$APP_DIR"
rm -rf out && mkdir -p out
shopt -s nullglob
dmg_files=(desktop/src-tauri/target/universal-apple-darwin/release/bundle/dmg/*.dmg)
if [ ${#dmg_files[@]} -eq 0 ]; then
  echo "ERROR: No .dmg found in universal-apple-darwin/release/bundle/dmg/" >&2
  exit 1
fi
cp "${dmg_files[0]}" "out/Sundial-$VERSION-mac.dmg"
cp "${dmg_files[0]}" "out/Sundial-mac.dmg"
cp "${dmg_files[0]}" "out/SS-mac.dmg"

COPYFILE_DISABLE=1 tar -czf "out/Sundial-mac-universal-updater.app.tar.gz" \
  -C desktop/src-tauri/target/universal-apple-darwin/release/bundle/macos "Sundial.app"
COPYFILE_DISABLE=1 tar -czf "out/Sundial-mac-arm64-updater.app.tar.gz" \
  -C desktop/src-tauri/target/aarch64-apple-darwin/release/bundle/macos "Sundial.app"
COPYFILE_DISABLE=1 tar -czf "out/Sundial-mac-x64-updater.app.tar.gz" \
  -C desktop/src-tauri/target/x86_64-apple-darwin/release/bundle/macos "Sundial.app"

ls -lh out/

# Upload Mac assets to GitHub Release (creates draft if not yet created)
cd "$REPO_DIR"
if gh release view "$TAG" >/dev/null 2>&1; then
  echo "=== Uploading Mac artifacts to existing release $TAG ==="
  gh release upload "$TAG" "$APP_DIR"/out/* --clobber
else
  echo "=== Creating draft release $TAG with Mac artifacts ==="
  gh release create "$TAG" "$APP_DIR"/out/* --draft --title "Sundial $VERSION" --notes "Preparing Sundial $VERSION release..."
fi

# Trigger cloud Windows build + Ed25519 signing + publish (skip_mac=true -> zero Mac queue!)
echo "=== Triggering Windows build + cloud signing & publish for $TAG ==="
gh workflow run orbit-mac-app.yml --ref main -f tag="$TAG" -f skip_mac=true
echo "Done! Track progress at: https://github.com/satish-blip/Efficiency-Organisation_Projects/actions/workflows/orbit-mac-app.yml"
