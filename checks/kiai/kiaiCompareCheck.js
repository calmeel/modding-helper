function runKiaiAnalyze(text, fileName, options = {}) {
  const timingPoints = parseAllTimingPoints(text);
  const endTime = getLastHitObjectEndTime(text);
  const audioDurationMs = normalizeChartAudioDurationMs(options.audioDurationMs);
  const lastTimingPoint = timingPoints[timingPoints.length - 1];
  const displayEndTime = Math.max(endTime, audioDurationMs, lastTimingPoint?.time ?? 0);
  const hasImplicitKiaiEnd = lastTimingPoint ? lastTimingPoint.kiai : false;
  const intervals = buildKiaiIntervals(timingPoints, null);
  // An unfinished Kiai has no finite total. Report its duration up to the last
  // object's end as a lower bound, without closing the actual interval there.
  const totalDuration = intervals.reduce((sum, item) => {
    const end = hasImplicitKiaiEnd ? Math.min(item.end ?? endTime, endTime) : item.end;
    return sum + Math.max(0, end - item.start);
  }, 0);

  return {
    fileName,
    endTime,
    displayEndTime,
    audioDurationMs,
    intervals,
    totalDuration,
    hasImplicitKiaiEnd
  };
}

function normalizeChartAudioDurationMs(value) {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function buildKiaiIntervals(timingPoints, endTime) {
  const intervals = [];

  // null preserves an open end; finite bounds are still used by other checks.
  if (!timingPoints.length || (endTime !== null && endTime <= 0)) {
    return intervals;
  }

  for (let i = 0; i < timingPoints.length; i++) {
    const current = timingPoints[i];
    const next = timingPoints[i + 1];

    const start = current.time;
    const end = next ? next.time : endTime;

    if (end !== null && end <= start) continue;

    if (current.kiai) {
      const previous = intervals[intervals.length - 1];

      if (previous && previous.end === start) {
        previous.end = end;
      } else {
        intervals.push({
          start,
          end
        });
      }
    }
  }

  return intervals;
}

function compareKiaiResults(results) {
  if (!results || results.length < 2) {
    return {
      mismatchSections: []
    };
  }

  const boundaries = new Set();

  for (const result of results) {
    boundaries.add(0);
    boundaries.add(result.endTime);

    for (const interval of result.intervals) {
      boundaries.add(interval.start);
      boundaries.add(interval.end);
    }
  }

  const sorted = [...boundaries]
    .filter(v => Number.isFinite(v))
    .sort((a, b) => a - b);

  if (results.some(result => result.intervals.some(interval => interval.end === null))) {
    sorted.push(null);
  }

  const mismatchSections = [];

  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i];
    const end = sorted[i + 1];

    if (end !== null && end <= start) continue;

    const states = results.map(result => ({
      fileName: result.fileName,
      kiai: isKiaiOnAt(result.intervals, start)
    }));

    const hasOn = states.some(s => s.kiai);
    const hasOff = states.some(s => !s.kiai);

    if (hasOn && hasOff) {
      mismatchSections.push({
        start,
        end,
        states
      });
    }
  }

  return {
    mismatchSections: mergeAdjacentMismatchSections(mismatchSections)
  };
}

function isKiaiOnAt(intervals, time) {
  return intervals.some(interval => interval.start <= time &&
    (interval.end === null || time < interval.end));
}

function mergeAdjacentMismatchSections(sections) {
  if (!sections.length) return [];

  const merged = [sections[0]];

  for (const section of sections.slice(1)) {
    const last = merged[merged.length - 1];

    const sameStates =
      JSON.stringify(last.states) === JSON.stringify(section.states);

    if (last.end === section.start && sameStates) {
      last.end = section.end;
    } else {
      merged.push(section);
    }
  }

  return merged;
}
