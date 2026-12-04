#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

version=13.37
upstream_commit=b4d1da83d60a3aeae280f8a31df1feb59f775387
digest=cc75de0121f7438d50ffe584427b4d77989126c1a36b2cb1ef1b107ea536185b
file="wekan-$version-amd64.zip"

if [[ $(uname -s) != Linux || $(uname -m) != x86_64 ]]; then
  echo 'Build this package on Linux x86_64.' >&2
  exit 1
fi
if [[ ! -f upstream/.meteor/release || $(git -C upstream rev-parse HEAD) != "$upstream_commit" ]]; then
  echo 'Initialize the WeKan v13.37 submodule with git submodule update --init.' >&2
  exit 1
fi

cache=${WEKAN_DOWNLOAD_CACHE:-${XDG_CACHE_HOME:-$HOME/.cache}/dopame-wekan}
mkdir -p "$cache" runtime-assets
cache=$(realpath "$cache")
work=$(mktemp -d "$PWD/runtime-assets/.stage.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT

if ! (cd "$cache" && printf '%s  %s\n' "$digest" "$file" | sha256sum --check --status 2>/dev/null); then
  curl --fail --silent --show-error --location --retry 3 --retry-all-errors --connect-timeout 15 \
    "https://github.com/wekan/wekan/releases/download/v$version/$file" --output "$work/$file"
  (cd "$work" && printf '%s  %s\n' "$digest" "$file" | sha256sum --check)
  mv "$work/$file" "$cache/$file"
fi

python3 scripts/adapt-bundle.py "$cache/$file" "$work"
cp LICENSE "$work/bundle/LICENSE-WeKan"
mkdir "$work/bundle/licenses"
cp licenses/*.txt "$work/bundle/licenses/"
test "$(LD_LIBRARY_PATH="$work/bundle/node-runtime" "$work/bundle/node" --version)" = v26.13.1
"$work/bundle/ferretdb" --version | grep -F 'version: v1.116.0'
tar --sort=name --mtime=@0 --owner=0 --group=0 -C "$work" -cf - bundle | gzip -1n > "$work/wekan-linux-x64.tar.gz"
(cd "$work" && sha256sum wekan-linux-x64.tar.gz | cut -d ' ' -f 1 > wekan-linux-x64.sha256)
mv "$work"/wekan-linux-x64.{tar.gz,sha256} runtime-assets/
ls -lh runtime-assets/wekan-linux-x64.tar.gz
