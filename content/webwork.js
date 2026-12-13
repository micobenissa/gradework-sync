// WebWork (UofC) content script - extracts assignment due dates
// Note: date-parser.js and constants.js are loaded before this script via manifest.json

(function() {
  'use strict';
  
  // Use shared utilities (loaded via manifest.json)
  const parseDate = window.parseDate || function(dateString) {
    if (!dateString) return null;
    console.warn('[Assignment Reminder] Using fallback parseDate - date-parser.js not loaded');
    return new Date(dateString);
  };
  
  const generateId = window.generateId || function(platform, course, title, dueDate) {
    const str = `${platform}|${course}|${title}|${dueDate}`;
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return Math.abs(hash).toString(36);
  };
  
  // Auto-extract on page load
  function initExtraction() {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        // Small delay to ensure content is loaded
        setTimeout(extractAssignments, 500);
      });
    } else {
      // Page already loaded, extract immediately and after a short delay
      extractAssignments();
      setTimeout(extractAssignments, 1000);
    }
  }
  
  initExtraction();
  
  // Watch for dynamic content changes (with debounce to avoid excessive calls)
  let extractionTimeout = null;
  const observer = new MutationObserver(() => {
    // Debounce: wait 500ms after last change before extracting
    if (extractionTimeout) {
      clearTimeout(extractionTimeout);
    }
    extractionTimeout = setTimeout(() => {
      extractAssignments();
    }, 500);
  });
  
  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
  
  // Also extract on navigation (for SPAs like Gradescope/WebWork)
  let lastUrl = location.href;
  setInterval(() => {
    const currentUrl = location.href;
    if (currentUrl !== lastUrl) {
      lastUrl = currentUrl;
      setTimeout(extractAssignments, 1000);
    }
  }, 1000);
  
  async function extractAssignments() {
    // Check if platform is enabled
    const result = await chrome.storage.sync.get(['enabledPlatforms']);
    if (result.enabledPlatforms && result.enabledPlatforms.webwork === false) {
      return;
    }
    
    const assignments = [];
    
    try {
      // WebWork uses Bootstrap list-group-item class
      const listGroupItems = document.querySelectorAll('.list-group-item');
      
      console.log(`[Assignment Reminder] Found ${listGroupItems.length} list-group-item elements`);
      
      listGroupItems.forEach(item => {
        const assignment = extractFromListItem(item);
        if (assignment) {
          console.log(`[Assignment Reminder] Extracted: ${assignment.title}, dueDate: ${assignment.dueDate}, releaseDate: ${assignment.releaseDate}, status: ${assignment.status}`);
          assignments.push(assignment);
        } else {
          console.log('[Assignment Reminder] Skipped item (no assignment extracted)');
        }
      });
      
      // Filter: keep items that have future due dates OR future open dates
      const now = new Date();
      
      const filteredAssignments = assignments.filter(assignment => {
        const dueDate = assignment.dueDate ? new Date(assignment.dueDate) : null;
        const releaseDate = assignment.releaseDate ? new Date(assignment.releaseDate) : null;
        
        const hasFutureDue = dueDate && dueDate > now;
        const hasFutureRelease = !dueDate && releaseDate && releaseDate > now;
        
        const keep = hasFutureDue || hasFutureRelease;
        if (!keep) {
          console.log(`[Assignment Reminder] Filtered out: ${assignment.title} (dueDate: ${dueDate}, releaseDate: ${releaseDate})`);
        }
        return keep;
      });
      
      console.log(`[Assignment Reminder] Extracted ${assignments.length} assignments, filtered to ${filteredAssignments.length} future assignments`);
      
      if (filteredAssignments.length > 0) {
        sendAssignments(filteredAssignments);
      }
    } catch (error) {
      console.error('[Assignment Reminder] Error extracting WebWork assignments:', error);
    }
  }
  
  function extractFromListItem(item) {
    try {
      const itemText = item.textContent || '';
      const statusAttr = item.getAttribute('data-set-status') || '';
      
      // WebWork format: "Lab Quiz 6 Open. Due November 19, 2025 at 4:00:00 PM MST..."
      // OR: "Regular Assignment Lab Quiz 6 Open. Due November 19, 2025 at 4:00:00 PM MST..."
      
      // Extract title: Get text before "Open." or "Closed.", skip "Regular Assignment" prefix
      const titleMatch = itemText.match(/(?:Regular Assignment\s+)?([^:]+?)\s+(?:Open|Closed)\./i);
      let title = titleMatch ? titleMatch[1].trim() : null;
      
      // Fallback: look for link text
      if (!title) {
        const linkElement = item.querySelector('a[href]');
        if (linkElement) {
          title = linkElement.textContent.trim();
        }
      }
      
      // Fallback: look for span with set-id-tooltip (used in future assignments)
      // Future assignments have: <span class="set-id-tooltip">Lab Quiz 7</span>
      if (!title) {
        const allTooltips = item.querySelectorAll('.set-id-tooltip');
        for (const tooltip of allTooltips) {
          // Skip icon elements (they have <i> tag)
          if (tooltip.tagName === 'I') continue;
          const text = tooltip.textContent.trim();
          // Make sure it's not empty and not "Regular Assignment"
          if (text && text.length > 1 && !text.match(/^Regular Assignment$/i)) {
            title = text;
            console.log('[Assignment Reminder] Found title from set-id-tooltip:', title);
            break;
          }
        }
      }
      
      // Fallback: look for the first strong/bold text inside the item
      if (!title) {
        const strongText = item.querySelector('strong, b');
        if (strongText) {
          title = strongText.textContent.trim();
        }
      }
      
      // Clean up title
      if (title) {
        title = title.replace(/^Regular Assignment\s+/i, '');
        title = title.replace(/\s*:\s*$/, '');
        title = title.trim();
      }
      
      if (!title || title.length < 2) {
        console.log('[Assignment Reminder] Could not extract title from item. Item text:', itemText.substring(0, 200));
        return null;
      }
      
      console.log('[Assignment Reminder] Extracted title:', title, 'from status:', statusAttr);
      
      // Extract open / release date FIRST: "Will open on November 22, 2025 at 4:00:00 PM MST."
      // This must be extracted before the validation check
      const openDatePattern = /Will open on\s+([^.]+)\./i;
      const openMatch = itemText.match(openDatePattern);
      const openDateText = openMatch ? openMatch[1].trim() : null;
      const openDate = openDateText ? parseDate(openDateText) : null;
      
      // Extract due date: "Due November 19, 2025 at 4:00:00 PM MST"
      const dueDatePattern = /Due\s+([A-Za-z]+\s+\d{1,2},\s+\d{4}\s+at\s+\d{1,2}:\d{2}:\d{2}\s+(?:AM|PM)\s+[A-Z]+)/i;
      const dueMatch = itemText.match(dueDatePattern);
      const dueDateText = dueMatch ? dueMatch[1] : null;
      const dueDate = dueDateText ? parseDate(dueDateText) : null;
      
      // Need at least an open date (for future assignments) or due date (for open assignments)
      if (!dueDate && !openDate) {
        return null;
      }
      
      // Extract late due date: "Afterward reduced credit can be earned until November 21, 2025 at 12:05:00 AM MST"
      const lateDuePattern = /until\s+([A-Za-z]+\s+\d{1,2},\s+\d{4}\s+at\s+\d{1,2}:\d{2}:\d{2}\s+(?:AM|PM)\s+[A-Z]+)/i;
      const lateMatch = itemText.match(lateDuePattern);
      const lateDueDateText = lateMatch ? lateMatch[1] : null;
      const lateDueDate = lateDueDateText ? parseDate(lateDueDateText) : null;
      
      // Determine effective due date (latest actionable date)
      let effectiveDueDate = dueDate;
      if (dueDate && lateDueDate && lateDueDate > dueDate) {
        effectiveDueDate = lateDueDate;
      }
      if (!effectiveDueDate && lateDueDate) {
        effectiveDueDate = lateDueDate;
      }
      if (!effectiveDueDate && openDate) {
        effectiveDueDate = openDate;
      }
      
      // Get course name - prefer explicit course title elements before generic fallbacks
      let course = null;
      const courseSelectors = [
        '#page-title',
        '.page-title',
        '#breadcrumb-navigation .breadcrumb-item.active',
        '.breadcrumb .active',
        '.breadcrumb li:last-child',
        '.course-title',
        '.pageTitle',
        'h1'
      ];
      for (const selector of courseSelectors) {
        const element = document.querySelector(selector);
        if (element) {
          const text = element.textContent.trim();
          if (text && text.length > 2 && !text.match(/^webwork$/i)) {
            course = text;
            break;
          }
        }
      }
      
      // Get assignment URL
      const linkElement = item.querySelector('a[href]');
      let url = linkElement && linkElement.href ? linkElement.href : null;
      
      // For future assignments without links, construct URL from title
      // WebWork URLs follow pattern: /webwork2/<course>/<set_name>
      // Set names are usually the title with spaces replaced by underscores
      // IMPORTANT: This must be consistent to ensure stable IDs for deduplication
      if (!url && title) {
        try {
          const currentUrl = new URL(window.location.href);
          const pathParts = currentUrl.pathname.split('/').filter(Boolean);
          const webworkIndex = pathParts.indexOf('webwork2');
          
          if (webworkIndex >= 0 && pathParts[webworkIndex + 1]) {
            const courseId = pathParts[webworkIndex + 1];
            // Convert title to set name format (spaces to underscores, special chars removed)
            // CRITICAL: Normalize consistently - lowercase, trim, then convert
            // This ensures the same title always produces the same URL
            const normalizedTitle = title.trim().toLowerCase();
            const setName = normalizedTitle.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, '');
            url = `${currentUrl.origin}/webwork2/${courseId}/${setName}`;
            console.log('[Assignment Reminder] Constructed URL for future assignment:', url);
          }
        } catch (e) {
          console.warn('[Assignment Reminder] Could not construct URL:', e);
        }
      }
      
      // Fallback to current page URL if still no URL
      // But try to construct a more specific URL first
      if (!url) {
        // Try to construct URL from title one more time with current page context
        if (title) {
          try {
            const currentUrl = new URL(window.location.href);
            const pathParts = currentUrl.pathname.split('/').filter(Boolean);
            const webworkIndex = pathParts.indexOf('webwork2');
            
            if (webworkIndex >= 0 && pathParts[webworkIndex + 1]) {
              const courseId = pathParts[webworkIndex + 1];
              // CRITICAL: Use same normalization as above for consistency
              const normalizedTitle = title.trim().toLowerCase();
              const setName = normalizedTitle.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, '');
              url = `${currentUrl.origin}/webwork2/${courseId}/${setName}`;
            } else {
              url = window.location.href;
            }
          } catch (e) {
            url = window.location.href;
          }
        } else {
          url = window.location.href;
        }
      }
      
      // Derive identity from URL: /webwork2/<course>/<set>/...
      let courseId = null;
      let nativeAssignmentId = null;
      if (url) {
        try {
          const u = new URL(url);
          const parts = u.pathname.split('/').filter(Boolean);
          const i = parts.indexOf('webwork2');
          if (i >= 0) {
            courseId = parts[i + 1] || null;
            nativeAssignmentId = parts[i + 2] || null;
          }
        } catch (e) {
          // ignore
        }
      }
      // Fallback to courseId or platform name if DOM lookup failed
      if (!course && courseId) {
        course = courseId;
      }
      if (!course) {
        course = 'WebWork';
      }
      
      // Create assignment object first
      const assignment = {
        platform: 'webwork',
        course: course,
        title: title,
        releaseDate: openDate ? openDate.toISOString() : null,
        dueDate: dueDate ? dueDate.toISOString() : null,
        lateDueDate: lateDueDate ? lateDueDate.toISOString() : null,
        effectiveDueDate: effectiveDueDate ? effectiveDueDate.toISOString() : null,
        url: url,
        courseId: courseId || null,
        nativeAssignmentId: nativeAssignmentId || null,
        extractedAt: new Date().toISOString(),
        reminderScheduled: false,
        status: statusAttr || null,
        pendingDueDate: !dueDate
      };
      
      // Use stable ID if available, otherwise fallback to generateId
      if (typeof computeStableId === 'function') {
        assignment.id = computeStableId(assignment);
      } else {
        // Fallback to old generateId function
        assignment.id = generateId('webwork', course, title, effectiveDueDate ? effectiveDueDate.toISOString() : '');
      }
      
      return assignment;
    } catch (error) {
      console.error('[Assignment Reminder] Error extracting from list item:', error);
      return null;
    }
  }
  
  function sendAssignments(assignments) {
    chrome.runtime.sendMessage({
      type: 'SAVE_ASSIGNMENTS',
      platform: 'webwork',
      assignments: assignments
    }, (response) => {
      if (chrome.runtime.lastError) {
        console.error('Error sending assignments:', chrome.runtime.lastError);
      }
    });
  }
})();
