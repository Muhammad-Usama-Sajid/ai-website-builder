#!/bin/sh
# SAVE QUICK.MJS JOBS IN ORDER, EACH IN AN EDITOR GAP (30 Nov 2026; was a scratch script, now part of the tool).
#   sh squarespace/quick-queue.sh <site url> <job.json> [<job.json> ...]
# - the editor pause (editor-pause.mjs) is ON while any queue runs: builds wait before opening the editor; it goes OFF
#   only when the LAST running queue ends (data/builder/queue-tokens: one token per running queue);
# - before each job it waits while an editor tab of the site is open (an open editor saves its old copy over ours);
# - the first job that does not say "page saved" stops the queue (later jobs depend on it).
# - QUICK_FORCE=1 passes --force to quick.mjs (2 Dec 2026: a job of NEW blocks and native offsets, which the try cannot
#   show, was refused for faults of the old places; force only after looking at the try pictures, then check the page).
#   W3b G1 (3 Dec 2026): quick.mjs then needs the owner's board comment "OK SWITCH QUICK_FORCE" (24 h), else it STOPS.
#   It NEVER skips the hidden-styling refusal (3 Dec 2026, phase 3: squarespace/code-rules.mjs assertPageSave / assertCssSave).
# - TIME LIMITS (owner, 4 Dec 2026: "never wait forever"): every step runs under its limit (seconds, the same numbers
#   as squarespace/queue-steps.mjs QUEUE_LIMITS; QUEUE_LIMIT_<STEP> changes one). Past it the queue stops and writes
#   ONE comment on the card: which step, which page, how long (queue-steps.mjs over).
# - The editor check counts only real editor TABS (queue-steps.mjs editor-open). 4 Dec 2026: it counted every target
#   with "<site>/config" in its address, and a service worker the editor leaves behind made it wait forever (twice).
SITE="$1"; shift
[ -n "$SITE" ] && [ -n "$1" ] || { echo "sh squarespace/quick-queue.sh <site url> <job.json> [...]"; exit 2; }
cd "$(dirname "$0")/.." || exit 1
export SQSP_SITE_URL="$SITE" SQSP_SHARED_CDP="${SQSP_SHARED_CDP:-http://127.0.0.1:9555}" MSYS_NO_PATHCONV=1
TOK=data/builder/queue-tokens; mkdir -p $TOK; T=$TOK/q$$; touch $T
# the token goes however the queue ends (30 Nov: a queue killed by a closed pipe left its token and held every build)
finish() { rm -f $T; [ -z "$(ls $TOK 2>/dev/null)" ] && node squarespace/editor-pause.mjs off "$SITE" > /dev/null; }
trap finish EXIT
trap "exit 1" INT TERM HUP PIPE
: "${QUEUE_LIMIT_START:=120}" "${QUEUE_LIMIT_CHECK:=300}" "${QUEUE_LIMIT_MERGE:=300}" "${QUEUE_LIMIT_EDITORWAIT:=900}" "${QUEUE_LIMIT_SAVE:=900}"
export QUEUE_LIMIT_START QUEUE_LIMIT_CHECK QUEUE_LIMIT_MERGE QUEUE_LIMIT_EDITORWAIT QUEUE_LIMIT_SAVE
# another save script ONLY under node --test (a fake save in test/queue-limits.test.js); never in a real run
[ -n "$NODE_TEST_CONTEXT" ] && [ -n "$QUICK_MJS" ] || QUICK_MJS=squarespace/quick.mjs
# a step past its limit: one card comment (step, page, how long), then the queue stops
over() { echo "$(date +%T) $(node squarespace/queue-steps.mjs over "$SITE" "$1" "$2" "$3")"; exit 1; }
timeout "$QUEUE_LIMIT_START" node squarespace/editor-pause.mjs on "$SITE" > /dev/null
[ $? -eq 124 ] && over start "$1" "$QUEUE_LIMIT_START"
editor_open() { timeout 60 node squarespace/queue-steps.mjs editor-open "$SITE"; }
rc=0
# W4 E (work order 3, 3 Dec 2026): a job that ADDS blocks comes only from build-from-layout.mjs (a block list), or is a
# revision of an existing site marked "revision": true; checked BEFORE the merge (a merged job has no mark)
timeout "$QUEUE_LIMIT_CHECK" node squarespace/build-from-layout.mjs --queue-check "$@"; r=$?
[ $r -eq 124 ] && over check "$1" "$QUEUE_LIMIT_CHECK"
[ $r -ne 0 ] && { echo "$(date +%T) queue stopped: a refused job (nothing saved)"; exit 1; }
# ONE SAVE PER GROUP (1 Dec 2026, owner: "make the tool faster"): jobs of the same page are merged into one job
# (squarespace/merge-jobs.mjs) and saved in ONE quick.mjs run. Old way, one save per job: QUEUE_ONE_BY_ONE=1
if [ -z "$QUEUE_ONE_BY_ONE" ] && [ $# -gt 1 ]; then
  merged=$(timeout "$QUEUE_LIMIT_MERGE" node squarespace/merge-jobs.mjs "$@"); r=$?
  [ $r -eq 124 ] && over merge "$1" "$QUEUE_LIMIT_MERGE"
  [ $r -ne 0 ] && { echo "$(date +%T) merge-jobs failed: queue stopped"; exit 1; }
  IFS='
'
  set -- $merged
  unset IFS
fi
for job in "$@"; do
  tmo=0
  waited=0
  # a save refused because an editor opened between the check and the save (a build creating a page) is tried
  # again when the editor has closed, up to 20 times; any other refusal stops the queue
  for try in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
    # the wait for open editor tabs counts over all tries of this job
    while editor_open; do
      [ "$waited" -ge "$QUEUE_LIMIT_EDITORWAIT" ] && over editorWait "$job" "$waited"
      sleep 5; waited=$((waited + 5))
    done
    t0=$(date +%s)
    out=$(timeout "$QUEUE_LIMIT_SAVE" node "$QUICK_MJS" "$SITE" run "$job" --write ${QUICK_FORCE:+--force} 2>&1); r=$?
    if [ $r -eq 124 ]; then echo "$out" | tail -3; over save "$job" $(( $(date +%s) - t0 )); fi
    if echo "$out" | grep -q "editor tab(s) of .* are open"; then
      echo "$(date +%T) $(basename "$job" .json): an editor opened meanwhile; trying again ($try)"; sleep 20; waited=$((waited + 20)); continue
    fi
    # LOAD TIMEOUT (1 Dec 2026, several builders in the shared browser): a job that stopped because the page did not
    # load in time, before anything was saved, is tried again up to 2 more times, 30 s apart (a merged save fell back
    # to one-by-one saves, 5-8 times slower, after a single "page.goto: Timeout 90000ms exceeded")
    if [ "$tmo" -lt 2 ] && echo "$out" | grep -qE 'STOPPED: page.[A-Za-z]+: Timeout [0-9]+ms exceeded' && ! echo "$out" | grep -qE 'page saved|CSS saved'; then
      tmo=$((tmo + 1)); echo "$(date +%T) $(basename "$job" .json): the page did not load in time (busy browser); trying again ($tmo)"; sleep 30; continue
    fi
    break
  done
  echo "$(date +%T) $(basename "$job" .json): $(echo "$out" | grep -E 'page saved|CSS saved|NOT SAVED|STOPPED|after save:' | tr '\n' ' ' | cut -c1-220)"
  # 15 Dec 2026 (Northwind new-research-profile, two HTTP 400 saves with no reason): the line above is cut at 220 characters
  # and the try lines of a refused save were dropped. Every refusal and the STOPPED line are kept IN FULL (Squarespace's
  # own answer, shortAnswer of page-data-blocks.mjs), so the save log says why.
  echo "$out" | grep -E 'STOPPED|the save was refused|NOT SAVED' | cut -c1-900 | sed 's/^/    why: /'
  echo "$out" | grep -E '^\[.*NEW' | head -6
  echo "$out" | grep -E 'design spacing check|marked' | head -4
  # a MERGED job that stopped before saving anything: save its original jobs one by one (the old way) instead
  if [ -f "$job.files" ] && echo "$out" | grep -q 'STOPPED' && ! echo "$out" | grep -q 'page saved'; then
    echo "$(date +%T) merged save stopped: saving its $(wc -l < "$job.files") jobs one by one"
    QUEUE_ONE_BY_ONE=1 sh squarespace/quick-queue.sh "$SITE" $(cat "$job.files") || { rc=1; break; }
    continue
  fi
  # a CSS-only job says "CSS saved" (1 Dec 2026: the queue stopped after a good CSS save and skipped the page jobs)
  if echo "$out" | grep -qE 'NOT SAVED|STOPPED' || ! echo "$out" | grep -qE 'page saved|CSS saved'; then echo "$(date +%T) queue stopped at $(basename "$job")"; rc=1; break; fi
done
echo "$(date +%T) queue done"
exit $rc
