#!/usr/bin/env bash
# make-film.sh — ISSUE-133 V2/V3/V4 assembly (sanctioned fallback pipeline:
# agent-browser capture + ffmpeg; HyperFrames stays the future upgrade path).
#
# Inputs (recorded beforehand, NOT committed — raw captures are ephemeral):
#   /tmp/film/cards/{intro,agents,inbox,knowledge,widget,end}[-vert].png
#     captured from public/film-cards.html?card=<name>[&vert=1] at 1280x720
#     (and 1080x1920 for the vertical end card)
#   /tmp/film/s{1..6}-*.webm   desktop scenes  (1440x810 → scaled to 1280x720)
#   /tmp/film/v4{a,b}-*.webm   mobile scenes   (390x844  → scaled to 1080x1920)
#
# Outputs → public/media/:
#   wasil-product-film.mp4   V2 45-60s product film (16:9, silent, h264)
#   loop-{agents,inbox,widget}.mp4   V3 feature loops
#   social-{widget,hero}-9x16.mp4    V4 vertical cutdowns (9:16)
#
# Trim points were verified against filmstrip VLM reads (see issue record).
set -euo pipefail
cd "$(dirname "$0")/../.." # repo root (script lives in scripts/film/)
RAW=${RAW:-/tmp/film}
OUT=public/media
FPS=24

# ── helpers ────────────────────────────────────────────────────────────────
# idempotent ffmpeg: re-encode only when the output is missing (FORCE=1 re-runs)
ff() { ffmpeg -y -v error "$@"; }
skip() { [ -z "${FORCE:-}" ] && [ -s "$1" ]; }

# card <png> <out> <seconds> [WxH] — still → subtle centered zoom (zoompan)
card() {
  local png=$1 out=$2 dur=$3 size=${4:-1280x720}
  skip "$RAW/$out.mp4" && return 0
  local frames; frames=$(python3 -c "print(int($dur*$FPS))")
  ff -loop 1 -i "$RAW/cards/$png.png" \
    -vf "scale=$size:flags=lanczos,zoompan=z='min(1+0.0006*on,1.05)':d=$frames:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=$size:fps=$FPS,format=yuv420p" \
    -t "$dur" -r $FPS -an "$RAW/$out.mp4"
}

# scene <in> <out> <ss> <to> — trim + normalize to 1280x720@24
scene() {
  skip "$RAW/$2.mp4" && return 0
  ff -ss "$3" -to "$4" -i "$RAW/$1.webm" \
    -vf "scale=1280:720:flags=lanczos,fps=$FPS,format=yuv420p" \
    -an "$RAW/$2.mp4"
}

# ── 1. cards ───────────────────────────────────────────────────────────────
card intro     card-intro     2.6
card agents    card-agents    2.2
card inbox     card-inbox     2.2
card knowledge card-knowledge 2.2
card widget    card-widget    2.2
card end       card-end       3.4
card end-vert  card-end-vert  3.0 1080x1920

# ── 2. scenes (trims) ──────────────────────────────────────────────────────
scene s1-hero      t-s1      10.0 20.5   # hero: idle→type→live reply→settle
scene s3-agents    t-s3      14.0 26.5   # agent detail→playground→reply
scene s4-inbox     t-s4       7.6 14.1   # inbox list→thread→scroll
scene s2-overview  t-s2       0.3  5.8   # overview KPIs + hovers
scene s5-knowledge t-s5       0.3  5.3   # knowledge sources + hovers
scene s6-widget    t-s6       9.0 19.0   # widget: type→Arabic reply

# ── 3. V2 film — hard cuts + film-level fades + concat demuxer ────────────
# (xfade chains are too slow on this box; concat of identically-encoded
#  segments is stream-copy fast and hard cuts read filmic.)
# film open: intro fades in from paper; film close: end card fades out to paper
skip "$RAW/seg-first.mp4" || ff -i "$RAW/card-intro.mp4" -vf "fade=t=in:st=0:d=0.5:color=0xF6F5EF,format=yuv420p" \
  -c:v libx264 -crf 23 -an "$RAW/seg-first.mp4"
E_DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$RAW/card-end.mp4")
skip "$RAW/seg-last.mp4" || ff -i "$RAW/card-end.mp4" -vf "fade=t=out:st=$(python3 -c "print(f'{$E_DUR-0.7:.3f}')"):d=0.7:color=0xF6F5EF,format=yuv420p" \
  -c:v libx264 -crf 23 -an "$RAW/seg-last.mp4"
: > "$RAW/concat.txt"
printf "file '%s/seg-first.mp4'\n" "$RAW" >> "$RAW/concat.txt"
for s in t-s1 card-agents t-s3 card-inbox t-s4 card-knowledge t-s5 card-widget t-s6; do
  printf "file '%s/%s.mp4'\n" "$RAW" "$s" >> "$RAW/concat.txt"
done
printf "file '%s/seg-last.mp4'\n" "$RAW" >> "$RAW/concat.txt"
ffmpeg -y -v error -f concat -safe 0 -i "$RAW/concat.txt" -c copy -movflags +faststart \
  "$OUT/wasil-product-film.mp4"

# ── 4. V3 feature loops ────────────────────────────────────────────────────
skip "$OUT/loop-agents.mp4" || ff -ss 19.5 -to 26.5 -i "$RAW/s3-agents.webm" -vf "scale=1280:720:flags=lanczos,fps=$FPS,format=yuv420p" -an -c:v libx264 -crf 27 -movflags +faststart "$OUT/loop-agents.mp4"
skip "$OUT/loop-inbox.mp4"  || ff -ss 9.8  -to 14.1 -i "$RAW/s4-inbox.webm"  -vf "scale=1280:720:flags=lanczos,fps=$FPS,format=yuv420p" -an -c:v libx264 -crf 27 -movflags +faststart "$OUT/loop-inbox.mp4"
skip "$OUT/loop-widget.mp4" || ff -ss 10.5 -to 18.0 -i "$RAW/s6-widget.webm"   -vf "scale=1280:720:flags=lanczos,fps=$FPS,format=yuv420p" -an -c:v libx264 -crf 27 -movflags +faststart "$OUT/loop-widget.mp4"

# ── 5. V4 social cutdowns (9:16) ───────────────────────────────────────────
# mobile 390x844 → fit inside 1080x1920, paper-color pillar bars (keeps the
# FULL mobile UI visible — a center crop slices header/input mid-content)
vert() { # <in> <ss> <to> <unused> <out>
  skip "$RAW/tmp-$5.mp4" && return 0
  ff -ss "$2" -to "$3" -i "$RAW/$1.webm" \
    -vf "scale=-2:1920:flags=lanczos,pad=1080:1920:(ow-iw)/2:0:color=0xF6F5EF,fps=$FPS,format=yuv420p" \
    -an -c:v libx264 -crf 26 -movflags +faststart "$RAW/tmp-$5.mp4"
}
vert v4a-widget-mobile 8.5 18.0 - v4a
vert v4b-hero-mobile   9.0 17.5 - v4b
# append the vertical end card (hard cut + end fade)
E_DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$RAW/card-end-vert.mp4")
skip "$RAW/seg-last-vert.mp4" || ff -i "$RAW/card-end-vert.mp4" -vf "fade=t=out:st=$(python3 -c "print(f'{$E_DUR-0.7:.3f}')"):d=0.7:color=0xF6F5EF,format=yuv420p" \
  -c:v libx264 -crf 23 -an "$RAW/seg-last-vert.mp4"
for n in v4a v4b; do
  : > "$RAW/concat-$n.txt"
  printf "file '%s/tmp-%s.mp4'\nfile '%s/seg-last-vert.mp4'\n" "$RAW" "$n" "$RAW" >> "$RAW/concat-$n.txt"
  ffmpeg -y -v error -f concat -safe 0 -i "$RAW/concat-$n.txt" -c copy -movflags +faststart \
    -an "$OUT/social-$n-9x16.mp4"
done
# stable, descriptive names
mv "$OUT/social-v4a-9x16.mp4" "$OUT/social-widget-9x16.mp4"
mv "$OUT/social-v4b-9x16.mp4" "$OUT/social-hero-9x16.mp4"

echo "── outputs ──"
ls -la "$OUT"/wasil-product-film.mp4 "$OUT"/loop-*.mp4 "$OUT"/social-*.mp4
for f in "$OUT"/wasil-product-film.mp4 "$OUT"/loop-*.mp4 "$OUT"/social-*.mp4; do
  ffprobe -v error -show_entries format=duration -of csv=p=0 "$f" | xargs -I{} echo "{}s  $f"
done
