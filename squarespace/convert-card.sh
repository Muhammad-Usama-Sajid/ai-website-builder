#!/bin/sh
# Converts a card's approved FREE designs into Squarespace plans (design.json), the owner's rules:
# Home first (the other pages take its styles, header and footer), then the rest at most 3 at once.
#   convert-card.sh <clientId> <page> <page> ...     (the first page is converted alone, first)
cd "$(dirname "$0")/.." || exit 1
export PATH="/usr/bin:$PATH"
ID=$1; shift
C=data/clients/$ID; L=$C/convert.log
mkdir -p $C/convert-logs
say() { echo "$(date +%T) $*" >> $L; }
conv() { timeout 5400 node server/design/from-free.js $ID $1 > $C/convert-logs/$1.log 2>&1 && say "$1: converted ($(grep -o 'Done:.*' $C/convert-logs/$1.log | tail -1))" || say "$1: conversion FAILED (see convert-logs/$1.log)"; }
FIRST=$1; shift
say "=== convert-card: $FIRST first, then $*"
conv $FIRST
running=0
for p in "$@"; do
  conv $p &
  running=$((running + 1))
  if [ $running -ge 3 ]; then wait; running=0; fi
done
wait
say "=== convert-card: finished"
date +%T > $C/convert.done
