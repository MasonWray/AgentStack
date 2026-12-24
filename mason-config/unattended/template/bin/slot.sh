#!/bin/bash
# Shares this PC between agents. Take a slot before starting Unity (tests and builds count) or a built game.
#
#   slot.sh take <task> [max-wait-seconds]     one of the shared slots
#   slot.sh measure <task> [max-wait-seconds]  the whole PC, for frame rates and other timings
#   slot.sh drop <task>                        give back what you hold
#   slot.sh list
#   slot.sh reset                              start of a shift only: clears what a stopped shift left
#
# "take" and "measure" exit 1 if the wait runs out. Run them in the background and keep working.
# A waiting "measure" lets running work finish and holds back anything new. A slot of your own doesn't hold you up.
SLOTS=4  # Unity Editors and built games at once on this PC. HDRP games need 3.
# Every worktree shares one set of slots, so find the main copy through git, not from where this file is.
D="$(dirname "$(dirname "$(git -C "$(dirname "$0")" rev-parse --path-format=absolute --git-common-dir)")")/scratch/slots"; mkdir -p "$D"
do=$1; me=$2; end=$((SECONDS + ${3:-540}))
who() { cat "$D/$1/who" 2>/dev/null; }
get() { mkdir "$D/$1" 2>/dev/null && echo "$me" > "$D/$1/who"; }
free() { rm -f "$D/$1/who"; rmdir "$D/$1" 2>/dev/null; }
[ "$do" = list ] || [ "$do" = reset ] || [ -n "$me" ] || { sed -n '2,12p' "$0"; exit 2; }
case $do in
  list)
    for s in $(seq $SLOTS) measure; do [ -d "$D/$s" ] && echo "$s $(who $s)" || echo "$s free"; done ;;
  reset)
    for s in $(seq $SLOTS) measure; do free $s; done; bash "$0" list ;;
  drop)
    for s in $(seq $SLOTS) measure; do [ "$(who $s)" = "$me" ] && free $s; done; exit 0 ;;
  take)
    while :; do
      for s in $(seq $SLOTS); do [ "$(who $s)" = "$me" ] && { echo "have slot $s"; exit 0; }; done
      if [ ! -d "$D/measure" ]; then
        for s in $(seq $SLOTS); do get $s && { echo "took slot $s"; exit 0; }; done
      fi
      [ $SECONDS -ge $end ] && { echo "no slot free"; bash "$0" list; exit 1; }
      sleep 3
    done ;;
  measure)
    until [ "$(who measure)" = "$me" ] || get measure; do
      [ $SECONDS -ge $end ] && { echo "someone else is measuring: $(who measure)"; exit 1; }
      sleep 3
    done
    while :; do
      busy=; for s in $(seq $SLOTS); do [ -d "$D/$s" ] && [ "$(who $s)" != "$me" ] && busy="$busy $(who $s)"; done
      [ -z "$busy" ] && { echo "the PC is yours, drop it soon"; exit 0; }
      [ $SECONDS -ge $end ] && { free measure; echo "still busy:$busy"; exit 1; }
      sleep 3
    done ;;
  *) sed -n '2,12p' "$0"; exit 2 ;;
esac
