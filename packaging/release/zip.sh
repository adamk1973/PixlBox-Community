#!/usr/bin/env bash
# Pack the ready-to-run Node ZIP from a clean checkout after npm run build.
# Only the files named here go in. Usage: zip.sh OUTPUT_FOLDER
set -euo pipefail
cd "$(dirname "$0")/../.."
version=$(node -p 'require("./package.json").version')
name=PixlBox-Community-$version
out=$(realpath "$1")
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
mkdir "$stage/$name"
cp -R server.js access.js storage.js backup.js backup-service.js phone-service.js worker.js package.json dist \
  START-HERE.txt README.md CHANGELOG.md SECURITY.md CODE-SIGNING.md CONTRIBUTING.md CODE_OF_CONDUCT.md BRANDING.md LICENSE preview.png \
  "$stage/$name/"
private=$(find "$stage" \( -name '.*' -o -name '*.sqlite*' -o -name '*.db*' -o -name '*.log' -o -name '*.map' -o -name node_modules -o -name data \) -print)
if [ -n "$private" ]; then echo "::error::Unexpected files: $private"; exit 1; fi
for required in index.html phone/index.html credits.txt DEPENDENCY-LICENSES.txt models/LICENSE-apache-2.0.txt; do
  test -s "$stage/$name/dist/$required"
done
(cd "$stage" && find "$name" -type f | LC_ALL=C sort | zip -q -X "$out/$name.zip" -@)
echo "$out/$name.zip"
