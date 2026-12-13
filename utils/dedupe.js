// Deduplication utilities for assignments

/**
 * Stable identity extraction and keying. Prefers native IDs over titles/dates.
 * This prevents duplicate items when titles or dates change.
 */
function normalizeUrlForKey(url) {
  try {
    const u = new URL(url);
    u.hash = '';
    let path = u.pathname.replace(/\/+$/, '');
    return `${u.protocol}//${u.host}${path}${u.search}`;
  } catch (e) {
    return url || '';
  }
}

function deriveCourseAndAssignmentFromUrl(platform, url) {
  const result = { courseId: null, nativeAssignmentId: null };
  if (!url) return result;
  try {
    const u = new URL(url);
    const path = u.pathname;

    if (platform === 'gradescope') {
      const mCourse = path.match(/\/courses\/(\d+)/);
      const mAssign = path.match(/\/assignments\/(\d+)/);
      result.courseId = mCourse ? mCourse[1] : null;
      result.nativeAssignmentId = mAssign ? mAssign[1] : null;
    } else if (platform === 'webwork') {
      // Typical: /webwork2/<course>/<set>/...
      const parts = path.split('/').filter(Boolean);
      const i = parts.indexOf('webwork2');
      if (i >= 0) {
        result.courseId = parts[i + 1] || null;
        result.nativeAssignmentId = parts[i + 2] || null;
      }
    }
  } catch (e) {
    // Ignore
  }
  return result;
}

function extractStableIdentity(assignment) {
  const platform = assignment.platform || '';
  const url = assignment.url || '';
  let courseId = assignment.courseId || null;
  let nativeAssignmentId = assignment.nativeAssignmentId || null;

  // Derive from URL if missing
  if (!courseId || !nativeAssignmentId) {
    const derived = deriveCourseAndAssignmentFromUrl(platform, url);
    courseId = courseId || derived.courseId;
    nativeAssignmentId = nativeAssignmentId || derived.nativeAssignmentId;
  }

  return {
    platform,
    courseId,
    nativeAssignmentId,
    url
  };
}

function getStableKey(assignment) {
  const id = extractStableIdentity(assignment);
  
  // PRIORITY 1: Use native IDs if available (most stable)
  if (id.platform && id.courseId && id.nativeAssignmentId) {
    return `${id.platform}|${id.courseId}|${id.nativeAssignmentId}`;
  }
  
  // PRIORITY 2: For future assignments without nativeAssignmentId, use title + course + date
  // This is more stable than URL which can vary
  // Normalize title for consistency (lowercase, trim)
  const normalizedTitle = (assignment.title || '').trim().toLowerCase();
  const dateKey = assignment.dueDate || assignment.effectiveDueDate || assignment.releaseDate || '';
  const courseKey = (assignment.course || '').trim().toLowerCase();
  
  // If we have title, course, and date, use that as stable key (better than URL)
  if (id.platform && normalizedTitle && courseKey && dateKey) {
    return `${id.platform}|${courseKey}|${normalizedTitle}|${dateKey}`;
  }
  
  // PRIORITY 3: Fallback to URL if available
  if (id.platform && id.url) {
    return `${id.platform}|url:${normalizeUrlForKey(id.url)}`;
  }
  
  // PRIORITY 4: Legacy fallback
  return `${assignment.platform}|${courseKey}|${normalizedTitle}|${dateKey}`;
}

function simpleHashToBase36(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  const n = Math.abs(hash);
  return n.toString(36);
}

/**
 * Compute a stable, short ID string from an assignment.
 * Uses native IDs or URL where available; falls back to legacy components.
 */
function computeStableId(assignment) {
  const key = getStableKey(assignment);
  return `a_${simpleHashToBase36(key)}`;
}

/**
 * Create a unique key for an assignment (backward-compatible API name).
 * Internally uses the stable key.
 */
function getAssignmentKey(assignment) {
  return getStableKey(assignment);
}

/**
 * Merge new assignments with existing ones, removing duplicates.
 * If an existing item is found, update mutable fields but preserve user state.
 */
function mergeAssignments(existing, newAssignments) {
  const existingMap = new Map();
  existing.forEach(assignment => {
    // Ensure stable id on existing
    const stableId = computeStableId(assignment);
    if (!assignment.id || assignment.id !== stableId) {
      assignment.id = stableId;
    }
    const key = getStableKey(assignment);
    existingMap.set(key, assignment);
  });

  const merged = [...existing];
  newAssignments.forEach(incoming => {
    // Compute/attach stable id for incoming
    const stableId = computeStableId(incoming);
    incoming.id = stableId;

    const key = getStableKey(incoming);
    const existingItem = existingMap.get(key);
    if (!existingItem) {
      merged.push(incoming);
      existingMap.set(key, incoming);
    } else {
      // Update mutable fields while preserving user state
      existingItem.course = incoming.course || existingItem.course;
      existingItem.title = incoming.title || existingItem.title;
      existingItem.url = incoming.url || existingItem.url;

      // Dates - update if incoming has a value (even if null, to clear old data)
      if (incoming.releaseDate !== undefined) {
        existingItem.releaseDate = incoming.releaseDate;
      }
      if (incoming.dueDate !== undefined) {
        existingItem.dueDate = incoming.dueDate;
      }
      if (incoming.lateDueDate !== undefined) {
        existingItem.lateDueDate = incoming.lateDueDate;
      }
      if (incoming.effectiveDueDate !== undefined) {
        existingItem.effectiveDueDate = incoming.effectiveDueDate;
      }

      // Identity - update if incoming has better/more complete info
      existingItem.platform = incoming.platform || existingItem.platform;
      // Only update courseId/nativeAssignmentId if existing doesn't have them (preserve if already set)
      // This prevents the stable key from changing when URL construction varies slightly
      if (!existingItem.courseId && incoming.courseId) {
        existingItem.courseId = incoming.courseId;
      }
      if (!existingItem.nativeAssignmentId && incoming.nativeAssignmentId) {
        existingItem.nativeAssignmentId = incoming.nativeAssignmentId;
      }
      // Update URL if incoming has a more specific one (constructed URL is better than page URL)
      if (incoming.url && existingItem.url) {
        // Prefer constructed URLs (contain assignment name) over page URLs
        // WebWork URLs use underscores in assignment names (e.g., /webwork2/course/Lab_Quiz_7)
        // So we check for the nativeAssignmentId with underscores, not spaces
        const incomingNativeId = incoming.nativeAssignmentId || '';
        const existingNativeId = existingItem.nativeAssignmentId || '';
        const incomingIsSpecific = incomingNativeId && incoming.url.includes('/' + incomingNativeId);
        const existingIsSpecific = existingNativeId && existingItem.url.includes('/' + existingNativeId);
        if (incomingIsSpecific && !existingIsSpecific) {
          existingItem.url = incoming.url;
        }
      } else if (incoming.url && !existingItem.url) {
        existingItem.url = incoming.url;
      }

      // Update submission status (if incoming has it, use it; otherwise keep existing)
      // This ensures we update when an assignment becomes submitted
      if (incoming.submitted !== undefined) {
        existingItem.submitted = incoming.submitted;
      }

      // Preserve user state flags
      existingItem.reminderScheduled = existingItem.reminderScheduled || false;
      existingItem.lateReminderScheduled = existingItem.lateReminderScheduled || false;
      existingItem.completed = existingItem.completed || false;
      
      // Preserve calendar sync status - critical to prevent duplicate events
      // Don't overwrite calendar sync info when merging - it should persist
      // The incoming assignment won't have these fields, so we keep the existing ones
      // (calendarSynced, calendarEventId, calendarSyncedAt are preserved automatically since we're not overwriting them)

      existingItem.updatedAt = new Date().toISOString();

      // Ensure stable id remains correct
      existingItem.id = computeStableId(existingItem);
    }
  });

  return merged;
}

/**
 * Remove duplicate assignments from an array using the stable key
 */
function dedupeAssignments(assignments) {
  const seen = new Map();
  const result = [];
  assignments.forEach(a => {
    a.id = computeStableId(a);
    const key = getStableKey(a);
    if (!seen.has(key)) {
      seen.set(key, a);
      result.push(a);
    } else {
      // When duplicates are found, prefer the one with calendar sync status
      // If both or neither have sync status, prefer the newer one
      const existing = seen.get(key);
      const existingHasSync = existing.calendarSynced === true || existing.calendarEventId;
      const incomingHasSync = a.calendarSynced === true || a.calendarEventId;
      
      let preferred;
      if (existingHasSync && !incomingHasSync) {
        // Keep existing (has sync status)
        preferred = existing;
      } else if (!existingHasSync && incomingHasSync) {
        // Use incoming (has sync status)
        preferred = a;
        const idx = result.indexOf(existing);
        if (idx >= 0) {
          result[idx] = preferred;
        }
        seen.set(key, preferred);
      } else {
        // Both or neither have sync status - prefer the newer one
        preferred = (a.extractedAt || '') > (existing.extractedAt || '') ? a : existing;
        if (preferred !== existing) {
          const idx = result.indexOf(existing);
          if (idx >= 0) {
            result[idx] = preferred;
          }
          seen.set(key, preferred);
        }
      }
    }
  });
  return result;
}

// Export for use in background script
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { getAssignmentKey, mergeAssignments, dedupeAssignments, computeStableId };
}

// Make functions available globally for background script context
// Firefox uses globalThis in background pages, Chrome service workers use self
const globalContext = typeof globalThis !== 'undefined' ? globalThis : 
                      typeof self !== 'undefined' ? self : 
                      typeof window !== 'undefined' ? window : {};

globalContext.getAssignmentKey = getAssignmentKey;
globalContext.mergeAssignments = mergeAssignments;
globalContext.dedupeAssignments = dedupeAssignments;
globalContext.computeStableId = computeStableId;
globalContext.getStableKey = getStableKey;

