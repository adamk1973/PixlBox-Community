#!/usr/bin/env bash
# A published version never changes. Stop if this one already exists.
# Usage: unused.sh tag|release|draft|image... with GH_TOKEN and GITHUB_REPOSITORY set.
# With TESTED set to a digest, an image with exactly that digest is accepted.
set -euo pipefail
cd "$(dirname "$0")/../.."
version=$(node -p 'require("./package.json").version')
fetch() { curl -sS -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $1" "${@:2}"; }
for kind in "$@"; do
  case $kind in
    tag) code=$(fetch "$GH_TOKEN" "https://api.github.com/repos/$GITHUB_REPOSITORY/git/ref/tags/v$version") ;;
    release) code=$(fetch "$GH_TOKEN" "https://api.github.com/repos/$GITHUB_REPOSITORY/releases/tags/v$version") ;;
    draft)
      # A draft can lack its tag, so look for the version in the whole list.
      found=$(gh api --paginate "repos/$GITHUB_REPOSITORY/releases" \
        --jq ".[] | select(.draft and (.tag_name == \"v$version\" or (.name // \"\" | endswith(\" $version\")))) | .html_url")
      code=$([ -z "$found" ] && echo 404 || echo 200)
      ;;
    image)
      name=${GITHUB_REPOSITORY,,}
      pull=$(curl -fsS -u "${GITHUB_ACTOR:-x}:$GH_TOKEN" "https://ghcr.io/token?service=ghcr.io&scope=repository:$name:pull" | jq -r .token)
      headers=$(mktemp)
      code=$(fetch "$pull" --head "https://ghcr.io/v2/$name/manifests/$version" -D "$headers" \
        -H 'Accept: application/vnd.oci.image.index.v1+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.docker.distribution.manifest.v2+json')
      digest=$(tr -d '\r' < "$headers" | sed -n 's/^docker-content-digest: //Ip' | tail -1)
      if [ "$code" = 200 ] && [ -n "${TESTED:-}" ] && [ "$digest" = "$TESTED" ]; then
        echo "The image for $version already holds the tested files."
        continue
      fi
      ;;
    *) echo "Unknown check $kind"; exit 2 ;;
  esac
  case $code in
    404) echo "The $kind for $version is free." ;;
    200) echo "::error::The $kind for $version already exists. Raise the version in package.json."; exit 1 ;;
    *) echo "::error::Could not check the $kind for $version (HTTP $code). Nothing was published."; exit 1 ;;
  esac
done
