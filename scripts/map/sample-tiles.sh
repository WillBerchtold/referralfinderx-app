#!/bin/sh
# Cuts the sample basemap: the streets around the sample offices, from a
# current Protomaps daily build of OpenStreetMap, into one PMTiles file.
#
#   sh scripts/map/sample-tiles.sh --into-repo        writes public/map/sample.pmtiles
#   sh scripts/map/sample-tiles.sh --out DIR          writes DIR/sample.pmtiles
#
# Options:
#   --small            stop at zoom 14 instead of 15 (about half the size)
#   --plan FILE        cut in tiers instead of one region: a JSON list of
#                      {"bbox": [w, s, e, n], "minzoom": a, "maxzoom": b}, each
#                      cut on its own and merged into one file (see
#                      scripts/map/sample-city.json, the city sample mode opens
#                      on: the country zoomed out, the city close in)
#   --region FILE      a GeoJSON Polygon or MultiPolygon file to cut instead of
#                      scripts/map/sample-places.geojson
#   --only a,b         only the features of the region file with these names
#   --name FILE        the output file's name (default sample.pmtiles)
#   --date YYYYMMDD    use this build instead of the newest of the last 8 days
#   --threads N        parallel ranged requests (default 1, to be polite)
#   --dry-run          report what would be fetched; write nothing
#
# Needs curl and the pmtiles command (github.com/protomaps/go-pmtiles,
# BSD-3-Clause). The tiles are OpenStreetMap data under the Open Database
# License 1.0: the file is not part of this repository and is not under its
# Apache-2.0 license. The app must show "© OpenStreetMap contributors" with it.
#
# The script reads the public build once, with ranged requests. Do not point
# the app itself at build.protomaps.com: host the cut file yourself.

set -eu

BUILDS=${RFX_MAP_BUILDS_URL:-https://build.protomaps.com}
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)

maxzoom=15
region="$here/sample-places.geojson"
plan=""
only=""
name="sample.pmtiles"
date=""
threads=1
out=""
into_repo=0
dry_run=0

usage() {
  sed -n '2,29p' "$0" | sed 's/^# \{0,1\}//'
}

die() {
  echo "sample-tiles: $*" >&2
  exit 1
}

while [ $# -gt 0 ]; do
  case "$1" in
    --small) maxzoom=14 ;;
    --plan) [ $# -ge 2 ] || die "--plan needs a file"; plan=$2; shift ;;
    --region) [ $# -ge 2 ] || die "--region needs a file"; region=$2; shift ;;
    --only) [ $# -ge 2 ] || die "--only needs names"; only=$2; shift ;;
    --name) [ $# -ge 2 ] || die "--name needs a file name"; name=$2; shift ;;
    --date) [ $# -ge 2 ] || die "--date needs YYYYMMDD"; date=$2; shift ;;
    --threads) [ $# -ge 2 ] || die "--threads needs a number"; threads=$2; shift ;;
    --out) [ $# -ge 2 ] || die "--out needs a folder"; out=$2; shift ;;
    --into-repo) into_repo=1 ;;
    --dry-run) dry_run=1 ;;
    -h|--help) usage; exit 0 ;;
    *) die "unknown option $1 (see --help)" ;;
  esac
  shift
done

case "$name" in
  */*|'') die "--name is a file name, not a path" ;;
  *.pmtiles) ;;
  *) die "--name must end in .pmtiles" ;;
esac
case "$threads" in
  ''|*[!0-9]*) die "--threads must be a whole number" ;;
esac
[ -f "$region" ] || die "no region file at $region"
[ -z "$plan" ] || [ -f "$plan" ] || die "no plan file at $plan"
[ -z "$plan" ] || [ -z "$only" ] || die "give --plan or --only, not both"
command -v curl >/dev/null 2>&1 || die "curl is not installed"
command -v pmtiles >/dev/null 2>&1 || die "the pmtiles command is not installed (github.com/protomaps/go-pmtiles)"

# Where the file goes. Inside this repository only when asked with --into-repo.
if [ "$into_repo" -eq 1 ]; then
  [ -z "$out" ] || die "give --into-repo or --out, not both"
  out="$repo/public/map"
elif [ -z "$out" ]; then
  die "say where the file goes: --into-repo (public/map/) or --out DIR"
else
  mkdir -p "$out"
  out=$(cd "$out" && pwd)
  case "$out/" in
    "$repo"/*) die "$out is inside this repository; use --into-repo to write public/map/" ;;
  esac
fi
mkdir -p "$out"

# The region to cut: the whole file, or only the named features.
region_label=$(basename "$region")
work=$(mktemp -d "${TMPDIR:-/tmp}/sample-tiles.XXXXXX")
trap 'rm -rf "$work"' EXIT INT TERM
if [ -n "$only" ]; then
  node -e '
    const fs = require("node:fs")
    const [file, names, dest] = process.argv.slice(1)
    const want = new Set(names.split(",").map((n) => n.trim()).filter(Boolean))
    const all = JSON.parse(fs.readFileSync(file, "utf8")).features
    const picked = all.filter((f) => want.has(f.properties && f.properties.name))
    const missing = [...want].filter((n) => !picked.some((f) => f.properties.name === n))
    if (missing.length) { console.error("sample-tiles: no feature named " + missing.join(", ")); process.exit(1) }
    const polys = picked.flatMap((f) => f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [f.geometry.coordinates])
    fs.writeFileSync(dest, JSON.stringify({ type: "Feature", properties: {}, geometry: { type: "MultiPolygon", coordinates: polys } }))
  ' "$region" "$only" "$work/region.geojson"
  region="$work/region.geojson"
fi

# The newest build: today, then up to 7 days back.
if [ -z "$date" ]; then
  i=0
  while [ $i -le 7 ]; do
    d=$(date -u -v-"$i"d +%Y%m%d 2>/dev/null || date -u -d "$i days ago" +%Y%m%d)
    if curl -sfI --max-time 20 "$BUILDS/$d.pmtiles" >/dev/null 2>&1; then
      date=$d
      break
    fi
    i=$((i + 1))
  done
  [ -n "$date" ] || die "no build found at $BUILDS for the last 8 days"
fi
case "$date" in
  [0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]) ;;
  *) die "--date must be YYYYMMDD" ;;
esac
source_url="$BUILDS/$date.pmtiles"

if [ -n "$plan" ]; then
  # One line per tier: "w,s,e,n minzoom maxzoom".
  node -e '
    const tiers = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"))
    if (!Array.isArray(tiers) || !tiers.length) { console.error("sample-tiles: the plan is not a list of tiers"); process.exit(1) }
    let next = 0
    for (const t of tiers) {
      const b = t.bbox
      const ok = Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) && b[0] < b[2] && b[1] < b[3]
        && Number.isInteger(t.minzoom) && Number.isInteger(t.maxzoom) && t.minzoom === next && t.maxzoom >= t.minzoom && t.maxzoom <= 15
      if (!ok) { console.error("sample-tiles: each tier needs a bbox [w, s, e, n] and zooms that follow on from the last, up to 15"); process.exit(1) }
      next = t.maxzoom + 1
      console.log(b.join(",") + " " + t.minzoom + " " + t.maxzoom)
    }
  ' "$plan" >"$work/tiers" || exit 1
  region_label="$(basename "$plan") (tiers)"
  maxzoom=$(tail -n 1 "$work/tiers" | cut -d' ' -f3)
  echo "sample-tiles: build $date, $(wc -l <"$work/tiers" | tr -d ' ') tiers, zoom 0 to $maxzoom"
  i=0
  parts=""
  while read -r bbox zmin zmax; do
    i=$((i + 1))
    if [ "$dry_run" -eq 1 ]; then
      echo "tier $i: $bbox, zoom $zmin to $zmax"
      pmtiles extract "$source_url" "$work/dry.pmtiles" --bbox="$bbox" --minzoom="$zmin" --maxzoom="$zmax" \
        --download-threads="$threads" --dry-run 2>&1 | tee -a "$work/extract.log"
      continue
    fi
    pmtiles extract "$source_url" "$work/tier$i.pmtiles" --bbox="$bbox" --minzoom="$zmin" --maxzoom="$zmax" \
      --download-threads="$threads" 2>&1 | tee -a "$work/extract.log"
    [ -s "$work/tier$i.pmtiles" ] || die "pmtiles wrote no file for tier $i"
    parts="$parts $work/tier$i.pmtiles"
  done <"$work/tiers"
  [ "$dry_run" -eq 0 ] || exit 0
  # shellcheck disable=SC2086 # the tier paths are ours and hold no spaces
  pmtiles merge $parts "$work/$name" 2>&1 | tee -a "$work/extract.log"
  [ -s "$work/$name" ] || die "pmtiles wrote no file"
else
  echo "sample-tiles: build $date, zoom 0 to $maxzoom"
  if [ "$dry_run" -eq 1 ]; then
    pmtiles extract "$source_url" "$work/dry.pmtiles" --region="$region" --maxzoom="$maxzoom" \
      --download-threads="$threads" --dry-run 2>&1 | tee "$work/extract.log"
    exit 0
  fi
  # Cut into a temporary file first, so a failed run leaves no half file behind.
  pmtiles extract "$source_url" "$work/$name" --region="$region" --maxzoom="$maxzoom" \
    --download-threads="$threads" 2>&1 | tee "$work/extract.log"
  [ -s "$work/$name" ] || die "pmtiles wrote no file"
fi
mv "$work/$name" "$out/$name"

if command -v shasum >/dev/null 2>&1; then
  sum=$(shasum -a 256 "$out/$name" | cut -d' ' -f1)
else
  sum=$(sha256sum "$out/$name" | cut -d' ' -f1)
fi
bytes=$(wc -c <"$out/$name" | tr -d ' ')

cat >"$out/$name.txt" <<EOF
$name

Source: Protomaps daily build $date of OpenStreetMap ($source_url)
Cut: zoom 0 to $maxzoom, region $region_label${only:+ (features: $only)}
Size: $bytes bytes
SHA-256: $sum

Map data © OpenStreetMap contributors, available under the Open Database
License (ODbL) 1.0, https://www.openstreetmap.org/copyright. This file is a
derived database under the ODbL. It is not part of the ReferralFinderX
repository and is not licensed under Apache-2.0.

The app must show this credit wherever it shows the map:
© OpenStreetMap contributors
EOF

echo "sample-tiles: wrote $out/$name ($bytes bytes)"
echo "sample-tiles: wrote $out/$name.txt"
