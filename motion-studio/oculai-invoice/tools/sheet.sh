#!/bin/bash
# tools/sheet.sh outdir sheet.png scale t1 t2 ...  -> renders stills (in order) and tiles them 3 wide
OUT=$1; SHEET=$2; SC=$3; shift 3
TIMES=$(IFS=,; echo "$*")
node "$(dirname "$0")/shoot.js" --times "$TIMES" --out "$OUT" --scale "$SC" > /dev/null || exit 1
ARGS=(); for t in "$@"; do ARGS+=(-i "$OUT/t_$t.png"); done
N=$#; COLS=3; ROWS=$(( (N + COLS - 1) / COLS ))
ffmpeg -v error -y "${ARGS[@]}" -filter_complex "$(for i in $(seq 0 $((N-1))); do printf "[$i]"; done)xstack=inputs=$N:layout=$(for i in $(seq 0 $((N-1))); do c=$((i % COLS)); r=$((i / COLS)); printf "%s" "$( [ $c -eq 0 ] && echo 0 || ( [ $c -eq 1 ] && echo w0 || echo w0+w0 ))_$( [ $r -eq 0 ] && echo 0 || echo $(for j in $(seq 1 $r); do printf "h0+"; done | sed 's/+$//'))"; [ $i -lt $((N-1)) ] && printf "|"; done):fill=white" "$SHEET"
