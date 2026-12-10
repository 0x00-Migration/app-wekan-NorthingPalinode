#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

version=13.37
digest=cc75de0121f7438d50ffe584427b4d77989126c1a36b2cb1ef1b107ea536185b
file="wekan-$version-amd64.zip"

if [[ $(uname -s) != Linux || $(uname -m) != x86_64 ]]; then
  echo 'Build this package on Linux x86_64.' >&2
  exit 1
fi

assets="$PWD/runtime-assets"
archive=wekan-linux-x64.tar.gz
checksum=wekan-linux-x64.sha256
stamp=wekan-linux-x64.inputs
mkdir -p "$assets"

# Serialize stages so another install cannot replace the output during validation.
exec 9>"$assets/.stage.lock"
flock 9
recipe=$(printf '%s\n' "$digest" "$(sha256sum scripts/stage-release.sh scripts/adapt-bundle.py LICENSE licenses/*.txt)" |
  sha256sum | cut -d ' ' -f1)

if [[ -f "$assets/$archive" && -f "$assets/$checksum" && -f "$assets/$stamp" &&
      $(<"$assets/$stamp") == "$recipe" ]]; then
  expected=$(<"$assets/$checksum")
  if [[ $expected =~ ^[a-f0-9]{64}$ ]] &&
     (cd "$assets" && printf '%s  %s\n' "$expected" "$archive" | sha256sum --check --status); then
    echo 'WeKan runtime assets already staged and verified.'
    exit 0
  fi
fi

cache=${WEKAN_DOWNLOAD_CACHE:-${XDG_CACHE_HOME:-$HOME/.cache}/dopame-wekan}
mkdir -p "$cache"
cache=$(realpath "$cache")
work=$(mktemp -d "$assets/.stage.XXXXXXXX")
download=
cleanup() {
  rm -rf -- "$work"
  if [[ -n "$download" ]]; then rm -f -- "$download"; fi
}
trap cleanup EXIT

if ! (cd "$cache" && printf '%s  %s\n' "$digest" "$file" | sha256sum --check --status 2>/dev/null); then
  download=$(mktemp "$cache/.wekan-download.XXXXXXXX")
  curl --fail --silent --show-error --location --retry 3 --retry-all-errors --connect-timeout 15 \
    "https://github.com/wekan/wekan/releases/download/v$version/$file?sha256=$digest&attempt=$(date +%s)" --output "$download"
  printf '%s  %s\n' "$digest" "$download" | sha256sum --check
  mv "$download" "$cache/$file"
  download=
fi

python3 scripts/adapt-bundle.py "$cache/$file" "$work"
cp LICENSE "$work/bundle/LICENSE-WeKan"
mkdir "$work/bundle/licenses"
cp licenses/*.txt "$work/bundle/licenses/"
test "$(LD_LIBRARY_PATH="$work/bundle/node-runtime" "$work/bundle/node" --version)" = v26.13.1
"$work/bundle/ferretdb" --version | grep -F 'version: v1.116.0'
tar --sort=name --mtime=@0 --owner=0 --group=0 -C "$work" -cf - bundle | gzip -1n > "$work/$archive"
(cd "$work" && sha256sum "$archive" | cut -d ' ' -f 1 > "$checksum")
printf '%s\n' "$recipe" > "$work/$stamp"
mv "$work/$archive" "$work/$checksum" "$work/$stamp" "$assets/"
ls -lh "$assets/$archive"
