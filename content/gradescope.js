// Gradescope content script - intercepts API requests to extract assignment data
// This is more reliable than DOM scraping as it uses Gradescope's internal API

(function() {
  'use strict';
  
  console.log('[Assignment Reminder] Gradescope script loaded - intercepting API requests');
  
  // Date parsing function - uses proper timezone handling
  // Gradescope dates are typically in MST/MDT, so we need to handle that
  function parseDate(dateString) {
    if (!dateString) return null;
    let cleaned = dateString.trim();
    cleaned = cleaned.replace(/^(Due|Due Date|Due:|Deadline|Deadline:)\s*/i, '');
    
    // PRIORITY 1: Check if this is an ISO-like datetime from datetime attribute
    // Format: "2025-12-03 23:59:00 -0700" (space instead of T, timezone offset at end)
    const isoLikeMatch = cleaned.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2}):(\d{2})\s+([+-]\d{4})$/);
    if (isoLikeMatch) {
      // Convert to ISO format: "2025-12-03T23:59:00-07:00"
      const year = isoLikeMatch[1];
      const month = isoLikeMatch[2];
      const day = isoLikeMatch[3];
      const hour = isoLikeMatch[4];
      const minute = isoLikeMatch[5];
      const second = isoLikeMatch[6];
      const tzOffset = isoLikeMatch[7]; // e.g., "-0700"
      
      // Convert timezone offset from -0700 to -07:00 format
      const tzHours = tzOffset.substring(0, 3); // "-07"
      const tzMinutes = tzOffset.substring(3);   // "00"
      const isoFormat = `${year}-${month}-${day}T${hour}:${minute}:${second}${tzHours}:${tzMinutes}`;
      
      const date = new Date(isoFormat);
      if (!isNaN(date.getTime())) {
        console.log('[Assignment Reminder] Parsed ISO-like datetime:', dateString, '->', date);
        return date;
      }
    }
    
    // Extract timezone abbreviation if present (MST, MDT, etc.)
    const timezoneMatch = cleaned.match(/\s+(MST|MDT|EST|EDT|PST|PDT|CST|CDT|UTC)\s*$/i);
    const timezoneAbbr = timezoneMatch ? timezoneMatch[1].toUpperCase() : null;
    
    // Remove timezone abbreviations for parsing
    cleaned = cleaned.replace(/\s+(MST|MDT|EST|EDT|PST|PDT|CST|CDT|UTC)\s*$/i, '');
    
    // Map timezone abbreviations to UTC offsets (in hours)
    const timezoneOffsets = {
      'MST': -7,  // Mountain Standard Time
      'MDT': -6,  // Mountain Daylight Time
      'PST': -8,  // Pacific Standard Time
      'PDT': -7,  // Pacific Daylight Time
      'CST': -6,  // Central Standard Time
      'CDT': -5,  // Central Daylight Time
      'EST': -5,  // Eastern Standard Time
      'EDT': -4,  // Eastern Daylight Time
      'UTC': 0    // UTC
    };
    
    // Try parsing with Date constructor first
    let date = new Date(cleaned);
    
    // If that fails, try manual parsing
    if (isNaN(date.getTime())) {
      // Try common formats
      const formats = [
        /([A-Za-z]+)\s+(\d+),\s+(\d+)\s+(\d+):(\d+)\s+(AM|PM)/i,
        /([A-Za-z]+)\s+(\d+),\s+(\d+)/,
        /(\d+)\/(\d+)\/(\d+)\s+(\d+):(\d+)\s+(AM|PM)/i,
        /(\d+)\/(\d+)\/(\d+)/,
        /(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/
      ];
      
      for (const format of formats) {
        const match = cleaned.match(format);
        if (match) {
          if (format === formats[0]) {
            // "Dec 3, 2024 11:59 PM"
            const monthNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
            const month = monthNames.findIndex(m => match[1].toLowerCase().startsWith(m));
            if (month === -1) continue; // Invalid month
            
            let hours = parseInt(match[4]);
            if (match[6].toUpperCase() === 'PM' && hours !== 12) hours += 12;
            if (match[6].toUpperCase() === 'AM' && hours === 12) hours = 0;
            
            // Create date in local timezone first
            date = new Date(parseInt(match[3]), month, parseInt(match[2]), hours, parseInt(match[5]));
            
            // If we have a timezone abbreviation, adjust for the timezone offset
            // The date was created in local time, but represents a time in the target timezone
            // We need to convert it to represent the same moment in local time
            if (timezoneAbbr && timezoneOffsets[timezoneAbbr] !== undefined) {
              const userTimezoneOffsetHours = -date.getTimezoneOffset() / 60;
              const targetTimezoneOffsetHours = timezoneOffsets[timezoneAbbr];
              
              // Only adjust if timezones are different
              if (Math.abs(userTimezoneOffsetHours - targetTimezoneOffsetHours) > 0.1) {
                // Calculate how many hours to adjust
                // Example: "11:59 PM MST" on EST machine
                // - Date constructor creates "11:59 PM EST" (wrong - it's actually MST time)
                // - MST is UTC-7, EST is UTC-5, difference is 2 hours
                // - We need to ADD 2 hours to get "1:59 AM EST" (correct local representation)
                // - offsetDiff = userOffset - targetOffset = -5 - (-7) = +2
                const offsetDiff = userTimezoneOffsetHours - targetTimezoneOffsetHours;
                date.setHours(date.getHours() + offsetDiff);
              }
            }
          } else if (format === formats[1]) {
            const monthNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
            const month = monthNames.findIndex(m => match[1].toLowerCase().startsWith(m));
            if (month === -1) continue;
            date = new Date(parseInt(match[3]), month, parseInt(match[2]), 23, 59);
          } else if (format === formats[2]) {
            let hours = parseInt(match[4]);
            if (match[6].toUpperCase() === 'PM' && hours !== 12) hours += 12;
            if (match[6].toUpperCase() === 'AM' && hours === 12) hours = 0;
            date = new Date(parseInt(match[3]), parseInt(match[1]) - 1, parseInt(match[2]), hours, parseInt(match[5]));
          } else if (format === formats[3]) {
            date = new Date(parseInt(match[3]), parseInt(match[1]) - 1, parseInt(match[2]), 23, 59);
          } else if (format === formats[4]) {
            date = new Date(match[0]);
          }
          break;
        }
      }
    }
    
    // Validate the parsed date - check if it's reasonable
    if (isNaN(date.getTime())) {
      console.warn('[Assignment Reminder] Could not parse date:', dateString);
      return null;
    }
    
    // Only adjust year if we parsed a date WITHOUT an explicit year (indicating we inferred the year)
    // AND the resulting date is more than 1 year in the past (suggesting it should be next year)
    // This prevents breaking legitimate overdue assignments that are actually from the past
    const now = new Date();
    const oneYearAgo = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());
    
    // Check if the original dateString had a year specified
    // If it came from datetime attribute (ISO format), it has a year - don't adjust
    // If it came from text like "Dec 3 at 11:59PM" (no year), we inferred the year
    const hasExplicitYear = dateString.match(/\d{4}/) || // Has 4-digit year
                            dateString.match(/^\d{4}-/) || // ISO format
                            cleaned.match(/^\d{4}-/); // ISO-like format
    
    if (!hasExplicitYear && date < oneYearAgo) {
      // Only adjust if we inferred the year and it's clearly wrong
      // This handles cases like "Dec 3 at 11:59PM" parsed in January, which would be Dec 3 of previous year
      // But we should be conservative - only adjust if it's more than 1 year in the past
      console.warn('[Assignment Reminder] Parsed date without explicit year seems too far in the past, adjusting:', dateString, '->', date);
      date.setFullYear(date.getFullYear() + 1);
      console.log('[Assignment Reminder] Adjusted date to:', date);
    } else if (hasExplicitYear && date < oneYearAgo) {
      // Date has explicit year and is in the past - this is a legitimate overdue assignment
      // Don't adjust it, just log for debugging
      console.log('[Assignment Reminder] Parsed date with explicit year is in the past (overdue assignment):', dateString, '->', date);
    }
    
    return date;
  }
  
  // Generate unique ID for assignment
  function generateId(platform, course, title, dueDate) {
    const str = `${platform}|${course}|${title}|${dueDate}`;
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return Math.abs(hash).toString(36);
  }
  
  // Extract course ID from current page URL
  function getCourseId() {
    const match = window.location.pathname.match(/\/courses\/(\d+)/);
    return match ? match[1] : null;
  }
  
  // Note: We don't try direct API calls since we don't know the exact endpoints
  // Instead, we rely on:
  // 1. Intercepting API requests that Gradescope makes automatically
  // 2. DOM scraping as a fallback (which is working!)
  
  // Intercept fetch requests to Gradescope API
  const originalFetch = window.fetch;
  window.fetch = async function(...args) {
    const response = await originalFetch.apply(this, args);
    
    // Check if this is a Gradescope API request (both .com and .ca)
    const url = args[0]?.url || args[0];
    if (typeof url === 'string' && (url.includes('gradescope.com') || url.includes('gradescope.ca'))) {
      // Clone response to read it without consuming it
      const clonedResponse = response.clone();
      
      try {
        const data = await clonedResponse.json();
        processApiResponse(url, data);
      } catch (e) {
        // Not JSON, try text
        try {
          const text = await clonedResponse.text();
          if (text.includes('assignment') || text.includes('course')) {
            processApiResponse(url, text);
          }
        } catch (e2) {
          // Ignore
        }
      }
    }
    
    return response;
  };
  
  // Intercept XMLHttpRequest
  const originalXHROpen = XMLHttpRequest.prototype.open;
  const originalXHRSend = XMLHttpRequest.prototype.send;
  
  XMLHttpRequest.prototype.open = function(method, url, ...args) {
    this._url = url;
    return originalXHROpen.apply(this, [method, url, ...args]);
  };
  
  XMLHttpRequest.prototype.send = function(...args) {
    if (this._url && (this._url.includes('gradescope.com') || this._url.includes('gradescope.ca'))) {
      this.addEventListener('load', function() {
        try {
          const data = JSON.parse(this.responseText);
          processApiResponse(this._url, data);
        } catch (e) {
          // Not JSON or error
        }
      });
    }
    return originalXHRSend.apply(this, args);
  };
  
  // API interception will catch any API calls Gradescope makes automatically
  // DOM scraping will extract from the page as a fallback
  
  // Auto-extract on page load
  function initExtraction() {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        // Small delay to ensure content is loaded
        setTimeout(extractFromPageState, 500);
      });
    } else {
      // Page already loaded, extract immediately and after a short delay
      extractFromPageState();
      setTimeout(extractFromPageState, 1000);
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
      extractFromPageState();
    }, 500);
  });
  
  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
  
  // Also extract on navigation (for SPAs like Gradescope)
  let lastUrl = location.href;
  setInterval(() => {
    const currentUrl = location.href;
    if (currentUrl !== lastUrl) {
      lastUrl = currentUrl;
      setTimeout(extractFromPageState, 1000);
    }
  }, 1000);
  
  function processApiResponse(url, data) {
    console.log('[Assignment Reminder] Intercepted API request:', url);
    console.log('[Assignment Reminder] API Response data:', data);
    
    // Check if platform is enabled
    chrome.storage.sync.get(['enabledPlatforms'], (result) => {
      if (result.enabledPlatforms && result.enabledPlatforms.gradescope === false) {
        return;
      }
      
      const assignments = [];
      
      // Try to extract assignments from API response
      if (data && typeof data === 'object') {
        // Check various possible API response structures
        if (Array.isArray(data)) {
          data.forEach(item => {
            const assignment = extractFromApiItem(item);
            if (assignment) assignments.push(assignment);
          });
        } else if (data.assignments) {
          // Response has assignments array
          if (Array.isArray(data.assignments)) {
            data.assignments.forEach(item => {
              const assignment = extractFromApiItem(item);
              if (assignment) assignments.push(assignment);
            });
          }
        } else if (data.course && data.course.assignments) {
          // Course object with assignments
          if (Array.isArray(data.course.assignments)) {
            data.course.assignments.forEach(item => {
              const assignment = extractFromApiItem(item, data.course);
              if (assignment) assignments.push(assignment);
            });
          }
        } else {
          // Try to find assignments in nested structure
          const found = findAssignmentsInObject(data);
          assignments.push(...found);
        }
      }
      
      if (assignments.length > 0) {
        console.log(`[Assignment Reminder] Extracted ${assignments.length} assignments from API`);
        sendAssignments(assignments);
      }
    });
  }
  
  function findAssignmentsInObject(obj, path = '') {
    const assignments = [];
    
    if (!obj || typeof obj !== 'object') return assignments;
    
    // Check if this object looks like an assignment
    if (obj.title || obj.name || obj.assignment_name) {
      const assignment = extractFromApiItem(obj);
      if (assignment) assignments.push(assignment);
    }
    
    // Recursively search
    for (const key in obj) {
      if (key === 'assignments' || key === 'assignment' || key.includes('assignment')) {
        const value = obj[key];
        if (Array.isArray(value)) {
          value.forEach(item => {
            const assignment = extractFromApiItem(item);
            if (assignment) assignments.push(assignment);
          });
        } else if (value && typeof value === 'object') {
          const assignment = extractFromApiItem(value);
          if (assignment) assignments.push(assignment);
        }
      } else if (typeof obj[key] === 'object' && obj[key] !== null) {
        assignments.push(...findAssignmentsInObject(obj[key], `${path}.${key}`));
      }
    }
    
    return assignments;
  }
  
  function extractFromApiItem(item, courseData = null) {
    try {
      if (!item || typeof item !== 'object') return null;
      
      // Log the item structure to help debug
      console.log('[Assignment Reminder] Processing API item:', item);
      
      // Try various field names for title
      const title = item.title || item.name || item.assignment_name || item.assignment_title || item.display_name || item.title_text;
      if (!title) {
        console.log('[Assignment Reminder] No title found in item, skipping');
        return null;
      }
      
      // Try various field names for due date
      const dueDateRaw = item.due_date || item.dueDate || item.deadline || 
                        item.submission_window?.end_date || item.submission_window?.due_date ||
                        item.due_at || item.due_at_date || item.close_date || item.closes_at ||
                        item.submission_deadline || item.end_date;
      let dueDate = null;
      if (dueDateRaw) {
        if (typeof dueDateRaw === 'string') {
          dueDate = parseDate(dueDateRaw);
        } else if (dueDateRaw instanceof Date) {
          dueDate = dueDateRaw;
        } else if (dueDateRaw.timestamp) {
          dueDate = new Date(dueDateRaw.timestamp * 1000);
        } else if (typeof dueDateRaw === 'number') {
          // Could be Unix timestamp in seconds or milliseconds
          dueDate = new Date(dueDateRaw > 1000000000000 ? dueDateRaw : dueDateRaw * 1000);
        }
      }
      
      // Ignore assignments without due dates
      if (!dueDate) {
        console.log('[Assignment Reminder] Ignoring API item without due date:', title);
        return null;
      }
      
      console.log('[Assignment Reminder] Extracted:', { title, dueDateRaw, dueDate });
      
      // Get course name
      let course = 'Unknown Course';
      if (courseData) {
        course = courseData.name || courseData.title || courseData.short_name || course;
      } else {
        // Try to find course name from page
        const courseElement = document.querySelector(
          '.courseBox--shortTitle, .courseName, h1, .breadcrumb a:last-child, [class*="course"]'
        );
        course = courseElement ? courseElement.textContent.trim() : course;
      }
      
      // Get course ID from current URL or provided courseData
      const courseIdMatch = window.location.pathname.match(/\/courses\/(\d+)/);
      const courseId = courseIdMatch ? courseIdMatch[1] : (item.course_id || 'unknown');
      
      // Get assignment URL and native assignment id
      const assignmentId = item.id || item.assignment_id;
      const baseUrl = window.location.origin; // Works for both .com and .ca
      const url = assignmentId 
        ? `${baseUrl}/courses/${courseId}/assignments/${assignmentId}`
        : window.location.href;
      
      // Check submission status from API item
      let isSubmitted = false;
      let submissionStatusText = 'No Submission';
      const submissionStatus = item.submission_status || item.status || item.state;
      if (submissionStatus) {
        const statusStr = String(submissionStatus).toLowerCase();
        if (statusStr.match(/submitted|complete|finished|done|graded/i)) {
          isSubmitted = true;
          submissionStatusText = 'Submitted';
          console.log('[Assignment Reminder] Assignment is submitted (from API):', submissionStatus);
        }
      }
      
      return {
        platform: 'gradescope',
        id: generateId('gradescope', course, title, dueDate ? dueDate.toISOString() : ''),
        course: course,
        title: String(title),
        releaseDate: null,
        dueDate: dueDate ? dueDate.toISOString() : null,
        lateDueDate: null,
        effectiveDueDate: null,
        url: url,
        courseId: courseId || null,
        nativeAssignmentId: assignmentId || null,
        extractedAt: new Date().toISOString(),
        reminderScheduled: false,
        submitted: isSubmitted,
        submissionStatus: submissionStatusText
      };
    } catch (error) {
      console.error('[Assignment Reminder] Error extracting from API item:', error);
      return null;
    }
  }
  
  async function extractFromPageState() {
    // Check if platform is enabled
    const result = await chrome.storage.sync.get(['enabledPlatforms']);
    if (result.enabledPlatforms && result.enabledPlatforms.gradescope === false) {
      console.log('[Assignment Reminder] Gradescope extraction disabled');
      return;
    }
    
    // Skip extraction on pages that don't have assignments (homepage, account pages, etc.)
    const pathname = window.location.pathname;
    const isHomepage = pathname === '/' || pathname === '/courses' || pathname.match(/^\/courses\/?$/);
    // Check for assignment context - use consistent selectors that match later checks
    const assignmentSelectors = 'table tbody tr, .assignmentCard, [data-assignment-id], a[href*="/assignments/"]';
    // Match course root pages (/courses/123 or /courses/123/) or assignment pages (/courses/123/assignments...)
    // Exclude other subpaths like /courses/123/settings or /courses/123/view
    const isCoursePage = pathname.match(/^\/courses\/\d+(?:\/assignments|\/?$)/);
    const hasAssignmentContext = pathname.includes('/assignments/') || 
                                 isCoursePage ||
                                 document.querySelector(assignmentSelectors);
    
    if (isHomepage && !hasAssignmentContext) {
      console.log('[Assignment Reminder] Skipping extraction on Gradescope homepage (no assignments on this page)');
      return;
    }
    
    console.log('[Assignment Reminder] Starting Gradescope extraction...');
    const assignments = [];
    
    try {
      // Strategy 1: Look for assignment table rows (most common on Gradescope)
      const tableRows = document.querySelectorAll('table tbody tr, .table tbody tr, [role="row"]');
      console.log(`[Assignment Reminder] Found ${tableRows.length} table rows`);
      
      tableRows.forEach(row => {
        const assignment = extractFromTableRow(row);
        if (assignment) {
          assignments.push(assignment);
        }
      });
      
      // Strategy 2: Look for assignment cards/containers
      if (assignments.length === 0) {
        const assignmentCards = document.querySelectorAll(
          '.assignmentCard, [data-assignment-id], .js-assignmentTable tbody tr, .assignment, [class*="assignment"]'
        );
        console.log(`[Assignment Reminder] Found ${assignmentCards.length} assignment cards`);
        
        assignmentCards.forEach(card => {
          const assignment = extractFromCard(card);
          if (assignment) {
            assignments.push(assignment);
          }
        });
      }
      
      // Strategy 3: Look for assignment links
      if (assignments.length === 0) {
        const assignmentLinks = document.querySelectorAll(
          'a[href*="/assignments/"]'
        );
        console.log(`[Assignment Reminder] Found ${assignmentLinks.length} assignment links`);
        
        assignmentLinks.forEach(link => {
          const assignment = extractFromLink(link);
          if (assignment) {
            assignments.push(assignment);
          }
        });
      }
      
      // Strategy 4: Check if we're on a specific assignment page
      if (assignments.length === 0 && window.location.pathname.includes('/assignments/')) {
        console.log('[Assignment Reminder] On assignment page, extracting from current page');
        const assignment = extractFromCurrentPage();
        if (assignment) {
          assignments.push(assignment);
        }
      }
      
      // Filter assignments: only show future due dates (not submitted)
      // Do NOT show overdue assignments - only upcoming ones
      const now = new Date();
      
      const filteredAssignments = assignments.filter(assignment => {
        // Step 1: Check submission status first - skip submitted assignments
        if (assignment.submitted === true) {
          console.log('[Assignment Reminder] Skipping submitted assignment:', assignment.title);
          return false;
        }
        
        // Step 2: Check timing - must have a due date
        const targetDate = assignment.effectiveDueDate || assignment.dueDate;
        if (!targetDate) {
          console.log('[Assignment Reminder] Skipping assignment without due date:', assignment.title);
          return false;
        }
        
        const dueDate = new Date(targetDate);
        
        // Step 3: ONLY keep future due dates - filter out overdue assignments
        if (dueDate <= now) {
          console.log('[Assignment Reminder] Skipping overdue assignment:', assignment.title);
          return false;
        }
        
        // Step 4: Keep only future due dates (not submitted)
        return true;
      });
      
      console.log(`[Assignment Reminder] Extracted ${assignments.length} assignments, filtered to ${filteredAssignments.length} (removed ${assignments.length - filteredAssignments.length} submitted/overdue/without-due-date)`);
      
      // Only warn if we're on a page that should have assignments
      // Use the same selectors as the initial check for consistency
      // Match course root pages (/courses/123 or /courses/123/) or assignment pages (/courses/123/assignments...)
      // Exclude other subpaths like /courses/123/settings or /courses/123/view
      const isCoursePage = pathname.match(/^\/courses\/\d+(?:\/assignments|\/?$)/);
      const shouldHaveAssignments = pathname.includes('/assignments/') || 
                                    isCoursePage ||
                                    document.querySelector(assignmentSelectors);
      
      if (assignments.length === 0 && shouldHaveAssignments) {
        console.warn('[Assignment Reminder] No assignments extracted. Possible issues:');
        console.warn('  - No table rows found:', document.querySelectorAll('table tbody tr, .table tbody tr, [role="row"]').length);
        console.warn('  - Current URL:', window.location.href);
        console.warn('  - Page structure may have changed or page not fully loaded');
      } else if (assignments.length === 0) {
        // Silently skip pages that don't have assignments (homepage, etc.)
        console.log('[Assignment Reminder] No assignments on this page (expected for homepage/non-assignment pages)');
      } else if (filteredAssignments.length === 0) {
        console.warn('[Assignment Reminder] All assignments were filtered out. Details:');
        assignments.forEach(assignment => {
          const targetDate = assignment.effectiveDueDate || assignment.dueDate;
          const dueDate = targetDate ? new Date(targetDate) : null;
          const now = new Date();
          console.warn(`  - "${assignment.title}":`, {
            submitted: assignment.submitted,
            hasDueDate: !!targetDate,
            dueDate: targetDate,
            isOverdue: dueDate ? dueDate <= now : 'N/A',
            daysUntil: dueDate ? Math.ceil((dueDate - now) / (1000 * 60 * 60 * 24)) : 'N/A'
          });
        });
      }
      
      if (filteredAssignments.length > 0) {
        console.log('[Assignment Reminder] Assignments:', filteredAssignments);
        sendAssignments(filteredAssignments);
      } else {
        console.warn('[Assignment Reminder] No assignments found after filtering. Page structure may have changed.');
      }
    } catch (error) {
      console.error('[Assignment Reminder] Error extracting Gradescope assignments:', error);
    }
  }
  
  function extractFromTableRow(row) {
    try {
      const cells = row.querySelectorAll('td, [role="cell"]');
      if (cells.length < 2) return null;
      
      // Find assignment name - look for link, button, or text with assignment info
      let titleElement = null;
      let title = null;
      
      // PRIORITY 1: Look for button with data-assignment-title attribute (most reliable)
      const submitButton = row.querySelector('button[data-assignment-title], button.js-submitAssignment');
      if (submitButton) {
        // Try data-assignment-title first, then text content
        const dataTitle = submitButton.getAttribute('data-assignment-title');
        const buttonText = submitButton.textContent.trim();
        title = dataTitle || buttonText;
        if (title) {
          titleElement = submitButton;
          console.log('[Assignment Reminder] Found assignment name from button:', {
            dataTitle,
            buttonText,
            finalTitle: title
          });
        } else {
          console.log('[Assignment Reminder] Button found but no title extracted:', {
            hasDataAttr: !!dataTitle,
            buttonTextLength: buttonText.length,
            buttonHTML: submitButton.outerHTML.substring(0, 200)
          });
        }
      } else {
        // Log if we expected to find a button but didn't
        const anyButton = row.querySelector('button');
        if (anyButton) {
          console.log('[Assignment Reminder] Found button but not matching selector:', {
            buttonClass: anyButton.className,
            buttonDataAttrs: Array.from(anyButton.attributes).filter(a => a.name.startsWith('data-')).map(a => `${a.name}="${a.value}"`),
            buttonText: anyButton.textContent.trim().substring(0, 50)
          });
        }
      }
      
      // PRIORITY 2: Look for assignment link - this is usually the assignment name
      if (!title) {
        // Check ALL links in the row, not just in cells
        const allLinks = row.querySelectorAll('a[href*="/assignments/"]');
        for (const link of allLinks) {
          const linkText = link.textContent.trim();
          // If it's an assignment link, it's likely the name (unless it's clearly a score/date)
          // Be more permissive - only skip if it's clearly NOT a name
          if (linkText && 
              !linkText.match(/^\d+\.?\d*\s*\/\s*\d+\.?\d*$/) && // Not a score like "10.0 / 10.0"
              !linkText.match(/^\d+\.?\d*\s*\/\s*\d+\.?\d*.*Hours|Minutes|Days/i) && // Not "9.6 / 11.023 Hours"
              !linkText.match(/^Submitted|^Late|^Days|^Hours/i) && // Not submission status
              !linkText.match(/^Apr|^Jan|^Feb|^Mar|^May|^Jun|^Jul|^Aug|^Sep|^Oct|^Nov|^Dec\s+\d+/i) && // Not starting with date
              !linkText.match(/^\d{1,2}\/\d{1,2}\/\d{4}/) && // Not a date format
              linkText.length > 1) { // Allow shorter names like "Quiz4"
            titleElement = link;
            title = linkText;
            console.log('[Assignment Reminder] Found assignment name from link:', title);
            break;
          }
        }
      }
      
      // PRIORITY 3: If no link found, look in cells for assignment links
      if (!title) {
        for (let i = 0; i < cells.length; i++) {
          const link = cells[i].querySelector('a[href*="/assignments/"]');
          if (link) {
            const linkText = link.textContent.trim();
            // More permissive - take any link that doesn't look like a score
            if (linkText && 
                !linkText.match(/^\d+\.?\d*\s*\/\s*\d+\.?\d*$/) &&
                !linkText.match(/^\d+\.?\d*\s*\/\s*\d+\.?\d*.*Hours|Minutes|Days/i) &&
                linkText.length > 1) {
              titleElement = link;
              title = linkText;
              console.log('[Assignment Reminder] Found assignment name from cell link:', title);
              break;
            }
          }
        }
      }
      
      // If still no title, look for heading or title element
      if (!title) {
        const heading = row.querySelector('h1, h2, h3, h4, h5, h6, [class*="title"], [class*="name"]');
        if (heading) {
          const headingText = heading.textContent.trim();
          if (headingText && 
              !headingText.match(/^\d+\.?\d*\s*\/\s*\d+\.?\d*$/) &&
              headingText.length > 1) {
            title = headingText;
            console.log('[Assignment Reminder] Found assignment name from heading:', title);
          }
        }
      }
      
      // Last resort: look for first cell text that could be a name
      if (!title) {
        // Try first cell (often contains the name)
        const firstCell = cells[0];
        if (firstCell) {
          // Check for button first (before link)
          const firstButton = firstCell.querySelector('button[data-assignment-title], button.js-submitAssignment');
          if (firstButton) {
            title = firstButton.getAttribute('data-assignment-title') || firstButton.textContent.trim();
            if (title) {
              titleElement = firstButton;
              console.log('[Assignment Reminder] Found assignment name from first cell button:', title);
            }
          }
          
          // If no button, check for link
          if (!title) {
            const firstLink = firstCell.querySelector('a');
            if (firstLink && firstLink.href && firstLink.href.includes('/assignments/')) {
              title = firstLink.textContent.trim();
              titleElement = firstLink;
              console.log('[Assignment Reminder] Found assignment name from first cell link:', title);
            }
          }
          
          // If still no title, use first cell text
          if (!title) {
            const firstText = firstCell.textContent.trim();
            if (firstText && 
                !firstText.match(/^\d+\.?\d*\s*\/\s*\d+\.?\d*$/) &&
                !firstText.match(/^\d+\.?\d*\s*\/\s*\d+\.?\d*.*Hours|Minutes|Days/i) &&
                !firstText.match(/^Apr|^Jan|^Feb|^Mar|^May|^Jun|^Jul|^Aug|^Sep|^Oct|^Nov|^Dec\s+\d+/i) &&
                firstText.length > 1) {
              title = firstText;
              console.log('[Assignment Reminder] Found assignment name from first cell text:', title);
            }
          }
        }
      }
      
      if (!title || title.length < 1) {
        console.log('[Assignment Reminder] Could not find assignment title in row. Row HTML:', row.innerHTML.substring(0, 200));
        return null;
      }
      
      // Find release date, due date, and late due date
      // Dates are in separate columns: "Released", "Due (MST)", and sometimes "Late Due Date"
      let releaseDateText = null;
      let dueDateText = null;
      let lateDueDateText = null;
      
      console.log('[Assignment Reminder] Extracting dates from row with', cells.length, 'cells');
      
      // STEP 1: Get table headers to identify which column is which (CRITICAL - do this first)
      const table = row.closest('table');
      let releasedColumnIndex = -1;
      let dueColumnIndex = -1;
      let statusColumnIndex = -1;
      let timezoneAbbr = null;
      
      if (table) {
        const headers = table.querySelectorAll('thead th, thead td, tr:first-child th, tr:first-child td');
        console.log('[Assignment Reminder] Found', headers.length, 'table headers');
        headers.forEach((header, index) => {
          const headerText = header.textContent.trim();
          console.log(`[Assignment Reminder] Header ${index}: "${headerText}"`);
          if (headerText.match(/Release/i)) {
            releasedColumnIndex = index;
            console.log('[Assignment Reminder] Released column found at index:', index);
          }
          if (headerText.match(/Due/i) && !headerText.match(/Late/i)) {
            dueColumnIndex = index;
            console.log('[Assignment Reminder] Due column found at index:', index);
            // Extract timezone from Due header (e.g., "Due (MST)")
            const tzMatch = headerText.match(/\(([A-Z]{3,4})\)/);
            if (tzMatch) {
              timezoneAbbr = tzMatch[1];
              console.log('[Assignment Reminder] Found timezone in header:', timezoneAbbr);
            }
          }
          if (headerText.match(/Status/i)) {
            statusColumnIndex = index;
            console.log('[Assignment Reminder] Status column found at index:', index);
          }
        });
      } else {
        console.log('[Assignment Reminder] No table found for row');
      }
      
      // STEP 2: Extract from <time> elements with datetime attributes (MOST RELIABLE - has correct year and timezone)
      // Gradescope uses <time> elements with datetime attributes like: datetime="2025-12-03 23:59:00 -0700"
      const timeElements = row.querySelectorAll('time.submissionTimeChart--releaseDate, time.submissionTimeChart--dueDate');
      console.log('[Assignment Reminder] Found', timeElements.length, 'time elements with datetime attributes');
      
      for (let i = 0; i < timeElements.length; i++) {
        const timeElement = timeElements[i];
        const datetimeAttr = timeElement.getAttribute('datetime');
        const text = timeElement.textContent.trim();
        const className = timeElement.className;
        
        console.log(`[Assignment Reminder] time[${i}]: class="${className}", datetime="${datetimeAttr}", text="${text}"`);
        
        if (!datetimeAttr) {
          console.log('[Assignment Reminder] Skipping time element without datetime attribute');
          continue;
        }
        
        // Check if this is a release date
        if (className.includes('submissionTimeChart--releaseDate')) {
          if (!releaseDateText) {
            // Use datetime attribute directly - it's ISO format with timezone
            releaseDateText = datetimeAttr;
            console.log('[Assignment Reminder] ✓ Found release date from datetime attribute:', releaseDateText);
          }
          continue;
        }
        
        // For due dates, check if this is a late due date (text contains "Late Due Date:")
        const isLateDue = text.match(/^Late Due Date:/i) || text.match(/Late Due Date/i);
        
        if (isLateDue) {
          if (!lateDueDateText) {
            // Use datetime attribute directly
            lateDueDateText = datetimeAttr;
            console.log('[Assignment Reminder] ✓ Found late due date from datetime attribute:', lateDueDateText);
          }
        } else if (className.includes('submissionTimeChart--dueDate')) {
          // Regular due date (not late) - only assign if we don't already have one
          if (!dueDateText) {
            // Use datetime attribute directly
            dueDateText = datetimeAttr;
            console.log('[Assignment Reminder] ✓ Found due date from datetime attribute:', dueDateText);
          }
        }
      }
      
      // STEP 3: Fallback to text-based extraction if datetime attributes weren't found
      if (!dueDateText || !lateDueDateText) {
        const dueDateElements = row.querySelectorAll('.submissionTimeChart--dueDate');
        console.log('[Assignment Reminder] Fallback: Found', dueDateElements.length, 'submissionTimeChart--dueDate elements (text-based)');
        
        for (let i = 0; i < dueDateElements.length; i++) {
          const element = dueDateElements[i];
          // Skip if we already processed this as a time element
          if (element.tagName === 'TIME' && element.getAttribute('datetime')) continue;
          
          const text = element.textContent.trim();
          const cell = element.closest('td, th, [role="cell"]');
          const cellIndex = cell ? Array.from(cells).indexOf(cell) : -1;
          const parentText = cell ? cell.textContent : '';
          
          console.log(`[Assignment Reminder] submissionTimeChart--dueDate[${i}]: "${text}", cellIndex: ${cellIndex}`);
          
          // Check if this is a late due date
          const isLateDue = parentText.match(/Late/i) || text.match(/^Late Due Date:/i) || text.match(/Late Due Date/i);
          
          if (isLateDue && !lateDueDateText) {
            lateDueDateText = text;
            console.log('[Assignment Reminder] ✓ Found late due date from text (fallback):', lateDueDateText);
          } else if (!isLateDue && !dueDateText) {
            // Regular due date
            dueDateText = text;
            console.log('[Assignment Reminder] ✓ Found due date from text (fallback):', dueDateText);
          }
        }
      }
      
      // Check submission status - look for Status column or check all cells
      let isSubmitted = false;
      let submissionStatusText = null;
      
      // First, try to find Status column by header
      if (statusColumnIndex >= 0 && cells[statusColumnIndex]) {
        const statusCell = cells[statusColumnIndex];
        const rawStatusText = statusCell.textContent.trim();
        
        // Extract status text, filtering out scores (e.g., "6.0 / 6.0")
        // Keep only the main status text, not scores
        const statusLines = rawStatusText.split('\n').map(line => line.trim()).filter(line => line.length > 0);
        
        // Find the status line (not a score line)
        for (const line of statusLines) {
          // Skip score lines (e.g., "6.0 / 6.0", "5.0 / 7.0")
          if (line.match(/^\d+\.?\d*\s*\/\s*\d+\.?\d*$/)) {
            continue;
          }
          // Skip "X Days, Y Hours Late" lines (we'll handle those separately)
          if (line.match(/\d+\s+(Days?|Hours?|Minutes?)\s+Late/i)) {
            continue;
          }
          // This is the main status text
          submissionStatusText = line;
          break;
        }
        
        // If we didn't find a non-score line, use the first line
        if (!submissionStatusText && statusLines.length > 0) {
          submissionStatusText = statusLines[0];
        }
        
        // Normalize status text
        if (submissionStatusText) {
          const normalized = submissionStatusText.toLowerCase();
          if (normalized.match(/submitted|complete|finished|done|graded/i)) {
            isSubmitted = true;
            submissionStatusText = 'Submitted';
            console.log('[Assignment Reminder] Assignment is submitted (Status column):', rawStatusText, '-> normalized:', submissionStatusText);
          } else {
            submissionStatusText = 'No Submission';
            console.log('[Assignment Reminder] Assignment not submitted (Status column):', rawStatusText, '-> normalized:', submissionStatusText);
          }
        }
      }
      
      // Fallback: check all cells for submission status indicators
      if (!submissionStatusText) {
        for (let i = 0; i < cells.length; i++) {
          const cellText = cells[i].textContent.trim();
          // Look for "Submitted" or similar at the start of the cell text
          if (cellText.match(/^(Submitted|Complete|Finished|Done|Graded)/i)) {
            isSubmitted = true;
            submissionStatusText = 'Submitted';
            console.log('[Assignment Reminder] Assignment is submitted (found in cell', i, '):', cellText);
            break;
          } else if (cellText.match(/^(No Submission|Not Submitted)/i)) {
            submissionStatusText = 'No Submission';
            console.log('[Assignment Reminder] Assignment not submitted (found in cell', i, '):', cellText);
            break;
          }
        }
      }
      
      // Also check the entire row text as final fallback
      if (!submissionStatusText) {
        const rowText = row.textContent;
        if (rowText.match(/\b(Submitted|Complete|Finished|Done|Graded)\b/i)) {
          isSubmitted = true;
          submissionStatusText = 'Submitted';
          console.log('[Assignment Reminder] Assignment is submitted (found in row text)');
        } else {
          submissionStatusText = 'No Submission';
        }
      }
      
      // Look for date patterns in each cell
      // Pattern: "Month Day at Time" (e.g., "Apr 11 at 11:01AM" or "Apr 14 at 11:59PM")
      const datePattern = /([A-Za-z]{3})\s+(\d{1,2})\s+at\s+(\d{1,2}):(\d{2})(AM|PM)/gi;
      
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const text = cell.textContent.trim();
        
        console.log(`[Assignment Reminder] Cell ${i} text: "${text}"`);
        
        // Find ALL date matches in this cell (both dates might be in same cell)
        const dateMatches = [];
        let match;
        while ((match = datePattern.exec(text)) !== null) {
          dateMatches.push(match);
        }
        
        // Reset regex for next iteration
        datePattern.lastIndex = 0;
        
        if (dateMatches.length > 0) {
          console.log(`[Assignment Reminder] Found ${dateMatches.length} date(s) in cell ${i}`);
          
          // Process each date found in this cell
          dateMatches.forEach((dateMatch, matchIndex) => {
            // Construct date string with timezone if available
            let dateString = `${dateMatch[1]} ${dateMatch[2]}, ${new Date().getFullYear()} ${dateMatch[3]}:${dateMatch[4]} ${dateMatch[5]}`;
            // Add timezone if we found it in the table header
            if (timezoneAbbr && (i === dueColumnIndex || cell.textContent.match(/Due/i))) {
              dateString += ` ${timezoneAbbr}`;
            }
            console.log(`[Assignment Reminder] Date ${matchIndex + 1}: ${dateString}`);
            
            // Determine if this is release or due date
            if (i === releasedColumnIndex || cell.textContent.match(/Release/i)) {
              // This cell is in the Released column
              if (!releaseDateText) {
                releaseDateText = dateString;
                console.log('[Assignment Reminder] ✓ Found release date:', releaseDateText);
              }
            } else if (i === dueColumnIndex || cell.textContent.match(/Due/i)) {
              // This cell is in the Due column OR has "Due" in the text
              if (!dueDateText) {
                dueDateText = dateString;
                console.log('[Assignment Reminder] ✓ Found due date:', dueDateText);
              }
            } else {
              // Column not identified by header and doesn't match Due column
              // Only check for Release context (Due was already checked in the else-if above)
              // Since we're in the else block, we know: i !== dueColumnIndex AND cell.textContent.match(/Due/i) is falsy
              const cellHasRelease = cell.textContent.match(/Release/i);
              
              if (cellHasRelease && !releaseDateText) {
                releaseDateText = dateString;
                console.log('[Assignment Reminder] ✓ Found release date (from cell content):', releaseDateText);
              } else {
                // If we can't determine, skip this date to avoid misassignment
                // Note: We don't check for "Due" here because if the cell had "Due", we would have
                // matched the else-if condition above (cell.textContent.match(/Due/i))
                console.log('[Assignment Reminder] Skipping ambiguous date in cell', i, '- cannot determine if release or due');
              }
            }
          });
        } else {
          // Also check for dates without time (e.g., "Apr 14")
          const simpleDateMatch = text.match(/([A-Za-z]{3})\s+(\d{1,2})/i);
          if (simpleDateMatch && !text.match(/^\d+\.?\d*\s*\/\s*\d+\.?\d*$/)) {
            console.log(`[Assignment Reminder] Simple date pattern found in cell ${i}: "${simpleDateMatch[0]}"`);
          }
        }
      }
      
      console.log('[Assignment Reminder] After cell scan - Release:', releaseDateText, 'Due:', dueDateText);
      
      // Fallback: Look for dates in row text if not found in cells (ONLY if we don't have due date yet)
      // CRITICAL: Only look for due date, not release date as fallback
      if (!dueDateText) {
        const rowText = row.textContent;
        
        // Look for "Due" followed by date pattern (more specific than generic date range)
        // Pattern: "Due" or "Due (MST)" followed by "Month Day at Time"
        const dueMatch = rowText.match(/Due[^(]*\([^)]*\)[^:]*:\s*([A-Za-z]{3})\s+(\d{1,2})\s+at\s+(\d{1,2}):(\d{2})(AM|PM)/i) ||
                        rowText.match(/Due[^:]*:\s*([A-Za-z]{3})\s+(\d{1,2})\s+at\s+(\d{1,2}):(\d{2})(AM|PM)/i);
        if (dueMatch) {
          // Extract the date parts (match groups vary based on which pattern matched)
          const month = dueMatch[1];
          const day = dueMatch[2];
          const hour = dueMatch[3];
          const minute = dueMatch[4];
          const ampm = dueMatch[5];
          dueDateText = `${month} ${day}, ${new Date().getFullYear()} ${hour}:${minute} ${ampm}`;
          // Add timezone if we found it
          if (timezoneAbbr) {
            dueDateText += ` ${timezoneAbbr}`;
          }
          console.log('[Assignment Reminder] ✓ Found due date from row text pattern:', dueDateText);
        }
        
        // Look for "Late Due Date: Month Day at Time" (separate from regular due date)
        const lateDueMatch = rowText.match(/Late Due Date:\s*([A-Za-z]{3})\s+(\d{1,2})\s+at\s+(\d{1,2}):(\d{2})(AM|PM)/i);
        if (lateDueMatch) {
          lateDueDateText = `${lateDueMatch[1]} ${lateDueMatch[2]}, ${new Date().getFullYear()} ${lateDueMatch[3]}:${lateDueMatch[4]} ${lateDueMatch[5]}`;
          // Add timezone if we found it
          if (timezoneAbbr) {
            lateDueDateText += ` ${timezoneAbbr}`;
          }
          console.log('[Assignment Reminder] ✓ Found late due date:', lateDueDateText);
        }
        
        // If no regular due date found but we have late due date, use it as due date
        if (!dueDateText && lateDueDateText) {
          dueDateText = lateDueDateText;
          console.log('[Assignment Reminder] Using late due date as due date');
        }
      }
      
      // Final validation: Log what we found
      console.log('[Assignment Reminder] Final extraction results:', {
        releaseDateText,
        dueDateText,
        lateDueDateText,
        releasedColumnIndex,
        dueColumnIndex,
        timezoneAbbr
      });
      
      // CRITICAL: Parse dates and validate
      const dueDate = dueDateText && !dueDateText.match(/No due date/i) ? parseDate(dueDateText) : null;
      const releaseDate = releaseDateText ? parseDate(releaseDateText) : null;
      const lateDueDate = lateDueDateText ? parseDate(lateDueDateText) : null;
      
      // VALIDATION: Ensure we have a valid due date
      if (!dueDate) {
        console.log('[Assignment Reminder] Ignoring assignment without due date:', title);
        return null;
      }
      
      // CRITICAL CHECK: If dueDate equals releaseDate, something is wrong
      if (releaseDate && dueDate.getTime() === releaseDate.getTime()) {
        console.error('[Assignment Reminder] ERROR: Due date equals release date - extraction error:', {
          title,
          dueDateText,
          releaseDateText,
          parsedDueDate: dueDate,
          parsedReleaseDate: releaseDate
        });
      }
      
      // VALIDATION: Due date should be after release date (if both exist)
      if (releaseDate && dueDate < releaseDate) {
        console.error('[Assignment Reminder] ERROR: Due date is before release date - dates may be swapped:', {
          title,
          dueDateText,
          releaseDateText,
          parsedDueDate: dueDate,
          parsedReleaseDate: releaseDate
        });
      }
      
      // Determine the effective due date for reminders (use the latest date)
      // If there's a late due date, use that for reminders (gives students more time)
      const effectiveDueDate = lateDueDate && lateDueDate > dueDate ? lateDueDate : dueDate;
      
      // Get course name
      const courseElement = document.querySelector(
        '.courseBox--shortTitle, .courseName, h1, .breadcrumb a:last-child, [class*="course"]'
      );
      const course = courseElement ? courseElement.textContent.trim() : 'Unknown Course';
      
      // Get assignment URL - check button first, then link
      let linkElement = titleElement;
      if (!linkElement || !linkElement.href) {
        // If titleElement is a button, look for a link
        if (titleElement && titleElement.tagName === 'BUTTON') {
          linkElement = row.querySelector('a[href*="/assignments/"]');
        } else {
          linkElement = row.querySelector('a[href*="/assignments/"]');
        }
      }
      // Also check button for data attributes that might contain URL info
      if (!linkElement || !linkElement.href) {
        const button = row.querySelector('button[data-assignment-id]');
        if (button) {
          const assignmentId = button.getAttribute('data-assignment-id');
          const courseId = getCourseId();
          if (assignmentId && courseId) {
            linkElement = { href: `${window.location.origin}/courses/${courseId}/assignments/${assignmentId}` };
          }
        }
      }
      const url = linkElement && linkElement.href ? linkElement.href : window.location.href;
      
      // Extract IDs from URL for stable identity
      let courseId = null;
      let nativeAssignmentId = null;
      if (linkElement && linkElement.href) {
        const mCourse = linkElement.href.match(/\/courses\/(\d+)/);
        const mAssign = linkElement.href.match(/\/assignments\/(\d+)/);
        courseId = mCourse ? mCourse[1] : getCourseId();
        nativeAssignmentId = mAssign ? mAssign[1] : null;
      } else {
        courseId = getCourseId();
      }
      
      console.log('[Assignment Reminder] Extracted from row:', { title, releaseDate, dueDate, lateDueDate, effectiveDueDate, isSubmitted, submissionStatusText });
      
      return {
        platform: 'gradescope',
        id: generateId('gradescope', course, title, effectiveDueDate ? effectiveDueDate.toISOString() : ''),
        course: course,
        title: title,
        releaseDate: releaseDate ? releaseDate.toISOString() : null,
        dueDate: dueDate ? dueDate.toISOString() : null,
        lateDueDate: lateDueDate ? lateDueDate.toISOString() : null,
        effectiveDueDate: effectiveDueDate ? effectiveDueDate.toISOString() : null, // For reminders - latest date
        url: url,
        courseId: courseId || null,
        nativeAssignmentId: nativeAssignmentId || null,
        extractedAt: new Date().toISOString(),
        reminderScheduled: false,
        submitted: isSubmitted,
        submissionStatus: submissionStatusText || (isSubmitted ? 'Submitted' : 'No Submission')
      };
    } catch (error) {
      console.error('[Assignment Reminder] Error extracting from table row:', error);
      return null;
    }
  }
  
  function extractFromCard(card) {
    try {
      // Find assignment name - look for link or heading (this should be at the top)
      let titleElement = null;
      let title = null;
      
      // First try to find assignment link (usually the assignment name)
      const links = card.querySelectorAll('a[href*="/assignments/"]');
      for (const link of links) {
        const linkText = link.textContent.trim();
        // Be more permissive - only skip obvious scores/dates
        if (linkText && 
            !linkText.match(/^\d+\.?\d*\s*\/\s*\d+\.?\d*$/) && // Not a score like "10.0 / 10.0"
            !linkText.match(/^\d+\.?\d*\s*\/\s*\d+\.?\d*.*Hours|Minutes|Days/i) && // Not "9.6 / 11.023 Hours"
            !linkText.match(/^Submitted|^Late|^Days|^Hours/i) && // Not submission status
            !linkText.match(/^Apr|^Jan|^Feb|^Mar|^May|^Jun|^Jul|^Aug|^Sep|^Oct|^Nov|^Dec\s+\d+/i) && // Not starting with date
            !linkText.match(/^\d{1,2}\/\d{1,2}\/\d{4}/) && // Not a date format
            linkText.length > 1) { // Allow shorter names
          titleElement = link;
          title = linkText;
          console.log('[Assignment Reminder] Found assignment name from card link:', title);
          break;
        }
      }
      
      // If no link, look for heading
      if (!title) {
        const heading = card.querySelector('h1, h2, h3, h4, h5, h6, [class*="title"], [class*="name"]');
        if (heading) {
          const headingText = heading.textContent.trim();
          if (!headingText.match(/^\d+\.?\d*\s*\/\s*\d+\.?\d*$/) &&
              !headingText.match(/Apr|Jan|Feb|Mar|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec/i) &&
              headingText.length > 3) {
            title = headingText;
          }
        }
      }
      
      // Last resort: look for first line that's not a date, score, or course name
      if (!title) {
        const allText = card.textContent;
        const lines = allText.split('\n').map(l => l.trim()).filter(l => l.length > 0);
        for (const line of lines) {
          if (!line.match(/^\d+\.?\d*\s*\/\s*\d+\.?\d*$/) && // Not a score
              !line.match(/^Submitted|^Late|^Days|^Hours|^No due date/i) && // Not submission status
              !line.match(/CPSC|Navigation|Course/i) && // Not course name
              !line.match(/Apr|Jan|Feb|Mar|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec.*at.*AM|PM/i) && // Not a date line
              !line.match(/^\d{1,2}\/\d{1,2}\/\d{4}/) && // Not a date format
              line.length > 3) {
            title = line;
            break;
          }
        }
      }
      
      if (!title || title.length < 3) {
        console.log('[Assignment Reminder] Could not find assignment title in card');
        return null;
      }
      
      // Find release date, due date, and late due date from card text
      const cardText = card.textContent;
      let releaseDateText = null;
      let dueDateText = null;
      let lateDueDateText = null;
      
      // Pattern: "Month Day at Time Month Day at Time" - first is release, second is due
      // Example: "Apr 11 at 11:01AM Apr 14 at 11:59PM"
      const dateRangeMatch = cardText.match(/([A-Za-z]{3})\s+(\d{1,2})\s+at\s+(\d{1,2}):(\d{2})(AM|PM)\s+([A-Za-z]{3})\s+(\d{1,2})\s+at\s+(\d{1,2}):(\d{2})(AM|PM)/i);
      if (dateRangeMatch) {
        // First date is release date
        releaseDateText = `${dateRangeMatch[1]} ${dateRangeMatch[2]}, ${new Date().getFullYear()} ${dateRangeMatch[3]}:${dateRangeMatch[4]} ${dateRangeMatch[5]}`;
        // Second date is due date
        dueDateText = `${dateRangeMatch[6]} ${dateRangeMatch[7]}, ${new Date().getFullYear()} ${dateRangeMatch[8]}:${dateRangeMatch[9]} ${dateRangeMatch[10]}`;
      } else {
        // Look for "Late Due Date: Month Day at Time" (separate from regular due date)
        const lateDueMatch = cardText.match(/Late Due Date:\s*([A-Za-z]{3})\s+(\d{1,2})\s+at\s+(\d{1,2}):(\d{2})(AM|PM)/i);
        if (lateDueMatch) {
          lateDueDateText = `${lateDueMatch[1]} ${lateDueMatch[2]}, ${new Date().getFullYear()} ${lateDueMatch[3]}:${lateDueMatch[4]} ${lateDueMatch[5]}`;
          console.log('[Assignment Reminder] ✓ Found late due date in card:', lateDueDateText);
        }
        
        // If no regular due date found but we have late due date, use it as due date
        if (!dueDateText && lateDueDateText) {
          dueDateText = lateDueDateText;
        }
        
        // Look for "Release" or "Released" followed by date
        const releaseMatch = cardText.match(/Release[^:]*:\s*([^\n]+)/i);
        if (releaseMatch) {
          releaseDateText = releaseMatch[1].trim();
        }
        
        // Look for "Due" followed by date (but not "Late Due Date")
        const dueMatch = cardText.match(/Due[^:]*:\s*([^\n]+)/i);
        if (dueMatch && !cardText.match(/Late Due Date/i)) {
          dueDateText = dueMatch[1].trim();
        }
        
        // Try to find date elements
        if (!dueDateText) {
          const dueDateElement = card.querySelector(
            '.submissionTimeChart--dueDate, .dueDate, [data-due-date], .table--dueDate, [class*="due"], [class*="deadline"]'
          );
          if (dueDateElement) {
            dueDateText = dueDateElement.textContent.trim();
          }
        }
      }
      
      const dueDate = dueDateText && !dueDateText.match(/No due date/i) ? parseDate(dueDateText) : null;
      const releaseDate = releaseDateText ? parseDate(releaseDateText) : null;
      const lateDueDate = lateDueDateText ? parseDate(lateDueDateText) : null;
      
      // Ignore assignments without due dates
      if (!dueDate) {
        console.log('[Assignment Reminder] Ignoring assignment without due date:', title);
        return null;
      }
      
      // Determine the effective due date for reminders (use the latest date)
      const effectiveDueDate = lateDueDate && lateDueDate > dueDate ? lateDueDate : dueDate;
      
      // Check submission status from card (look for status indicators)
      // cardText is already declared above, so we reuse it
      let isSubmitted = false;
      if (cardText.match(/Submitted|Complete|Finished|Done|Graded/i)) {
        isSubmitted = true;
        console.log('[Assignment Reminder] Assignment is submitted (found in card)');
      }
      
      // Get course name
      const courseElement = document.querySelector(
        '.courseBox--shortTitle, .courseName, h1, .breadcrumb a:last-child, [class*="course"]'
      );
      const course = courseElement ? courseElement.textContent.trim() : 'Unknown Course';
      
      // Get assignment URL
      const linkElement = card.querySelector('a[href*="/assignments/"]') || titleElement;
      const url = linkElement && linkElement.href ? linkElement.href : window.location.href;
      
      // Extract IDs from URL for stable identity
      let courseId = null;
      let nativeAssignmentId = null;
      if (linkElement && linkElement.href) {
        const mCourse = linkElement.href.match(/\/courses\/(\d+)/);
        const mAssign = linkElement.href.match(/\/assignments\/(\d+)/);
        courseId = mCourse ? mCourse[1] : getCourseId();
        nativeAssignmentId = mAssign ? mAssign[1] : null;
      } else {
        courseId = getCourseId();
      }
      
      return {
        platform: 'gradescope',
        id: generateId('gradescope', course, title, effectiveDueDate ? effectiveDueDate.toISOString() : ''),
        course: course,
        title: title,
        releaseDate: releaseDate ? releaseDate.toISOString() : null,
        dueDate: dueDate ? dueDate.toISOString() : null,
        lateDueDate: lateDueDate ? lateDueDate.toISOString() : null,
        effectiveDueDate: effectiveDueDate ? effectiveDueDate.toISOString() : null, // For reminders - latest date
        url: url,
        courseId: courseId || null,
        nativeAssignmentId: nativeAssignmentId || null,
        extractedAt: new Date().toISOString(),
        reminderScheduled: false,
        submitted: isSubmitted
      };
    } catch (error) {
      console.error('[Assignment Reminder] Error extracting from card:', error);
      return null;
    }
  }
  
  function extractFromLink(link) {
    try {
      const title = link.textContent.trim();
      if (!title || title.length < 3) return null;
      
      // Links without due dates are ignored (need to visit assignment page to get due date)
      console.log('[Assignment Reminder] Ignoring link without due date:', title);
      return null;
    } catch (error) {
      return null;
    }
  }
  
  function extractFromCurrentPage() {
    try {
      const titleElement = document.querySelector('h1, .assignmentTitle, .pageTitle');
      const title = titleElement ? titleElement.textContent.trim() : null;
      
      if (!title) return null;
      
      // Get ALL <time> elements with datetime attributes (MOST RELIABLE)
      const timeElements = document.querySelectorAll('time.submissionTimeChart--releaseDate, time.submissionTimeChart--dueDate');
      let dueDateText = null;
      let lateDueDateText = null;
      let releaseDateText = null;
      
      console.log('[Assignment Reminder] Found', timeElements.length, 'time elements with datetime attributes');
      
      // First pass: Extract from datetime attributes (most reliable - has correct year and timezone)
      for (let i = 0; i < timeElements.length; i++) {
        const timeElement = timeElements[i];
        const datetimeAttr = timeElement.getAttribute('datetime');
        const text = timeElement.textContent.trim();
        const className = timeElement.className;
        
        console.log(`[Assignment Reminder] time[${i}]: class="${className}", datetime="${datetimeAttr}", text="${text}"`);
        
        if (!datetimeAttr) continue; // Skip if no datetime attribute
        
        // Check if this is a release date
        if (className.includes('submissionTimeChart--releaseDate')) {
          if (!releaseDateText) {
            releaseDateText = datetimeAttr;
            console.log('[Assignment Reminder] ✓ Found release date from datetime attribute:', releaseDateText);
          }
          continue;
        }
        
        // Check if this is a late due date (text contains "Late Due Date:")
        const isLateDue = text.match(/^Late Due Date:/i) || text.match(/Late Due Date/i);
        
        if (isLateDue) {
          if (!lateDueDateText) {
            lateDueDateText = datetimeAttr;
            console.log('[Assignment Reminder] ✓ Found late due date from datetime attribute:', lateDueDateText);
          }
        } else if (className.includes('submissionTimeChart--dueDate')) {
          // Regular due date (not late)
          if (!dueDateText) {
            dueDateText = datetimeAttr;
            console.log('[Assignment Reminder] ✓ Found due date from datetime attribute:', dueDateText);
          }
        }
      }
      
      // Fallback: If not found via datetime attributes, try text-based extraction
      if (!dueDateText || !lateDueDateText) {
        const allDueDateElements = document.querySelectorAll('.submissionTimeChart--dueDate');
        console.log('[Assignment Reminder] Fallback: Found', allDueDateElements.length, 'submissionTimeChart--dueDate elements (text-based)');
        
        for (let i = 0; i < allDueDateElements.length; i++) {
          const element = allDueDateElements[i];
          // Skip if we already processed this as a time element with datetime
          if (element.tagName === 'TIME' && element.getAttribute('datetime')) continue;
          
          const text = element.textContent.trim();
          const parentText = element.closest('div, section, td, th, tr')?.textContent || '';
          
          // Check if this is a late due date
          const isLateDue = parentText.match(/Late Due Date/i) || text.match(/^Late Due Date:/i) || text.match(/Late Due Date/i);
          
          if (isLateDue && !lateDueDateText) {
            lateDueDateText = text;
            console.log('[Assignment Reminder] ✓ Found late due date from text (fallback):', lateDueDateText);
          } else if (!isLateDue && !dueDateText) {
            // Regular due date
            dueDateText = text;
            console.log('[Assignment Reminder] ✓ Found due date from text (fallback):', dueDateText);
          }
        }
      }
      
      // Final fallback: If not found via submissionTimeChart--dueDate, try other selectors
      if (!dueDateText) {
        const dueDateElement = document.querySelector('.dueDate, [data-due-date], .table--dueDate');
        dueDateText = dueDateElement ? dueDateElement.textContent.trim() : null;
      }
      
      const dueDate = dueDateText && !dueDateText.match(/No due date/i) ? parseDate(dueDateText) : null;
      const lateDueDate = lateDueDateText ? parseDate(lateDueDateText) : null;
      
      // Ignore assignments without due dates
      if (!dueDate) {
        console.log('[Assignment Reminder] Ignoring assignment without due date:', title);
        return null;
      }
      
      const course = document.querySelector('.courseBox--shortTitle, .courseName, h1, .breadcrumb a:last-child, [class*="course"]')?.textContent.trim() || 'Unknown Course';
      
      // Derive IDs from current URL
      const mCourse = window.location.pathname.match(/\/courses\/(\d+)/);
      const mAssign = window.location.pathname.match(/\/assignments\/(\d+)/);
      const courseId = mCourse ? mCourse[1] : null;
      const nativeAssignmentId = mAssign ? mAssign[1] : null;
      
      // Check submission status from current page
      let isSubmitted = false;
      let submissionStatusText = 'No Submission';
      const statusElement = document.querySelector('.submissionStatus, [class*="status"]');
      if (statusElement) {
        const rawStatusText = statusElement.textContent.trim();
        // Normalize status text (filter out scores)
        const statusLines = rawStatusText.split('\n').map(line => line.trim()).filter(line => line.length > 0);
        
        // Find the status line (not a score line)
        for (const line of statusLines) {
          // Skip score lines (e.g., "6.0 / 6.0", "5.0 / 7.0")
          if (line.match(/^\d+\.?\d*\s*\/\s*\d+\.?\d*$/)) {
            continue;
          }
          // Skip "X Days, Y Hours Late" lines
          if (line.match(/\d+\s+(Days?|Hours?|Minutes?)\s+Late/i)) {
            continue;
          }
          // This is the main status text
          submissionStatusText = line;
          break;
        }
        
        // If we didn't find a non-score line, use the first line
        if (!submissionStatusText || submissionStatusText.match(/^\d+\.?\d*\s*\/\s*\d+\.?\d*$/)) {
          submissionStatusText = statusLines.length > 0 ? statusLines[0] : 'No Submission';
        }
        
        // Normalize
        const normalized = submissionStatusText.toLowerCase();
        if (normalized.match(/submitted|complete|finished|done|graded/i)) {
          isSubmitted = true;
          submissionStatusText = 'Submitted';
        } else {
          submissionStatusText = 'No Submission';
        }
        
        console.log('[Assignment Reminder] Assignment submission status (found on page):', rawStatusText, '-> normalized:', submissionStatusText);
      } else {
        // Fallback: check page text
        const pageText = document.body.textContent;
        if (pageText.match(/Submitted|Complete|Finished|Done|Graded/i)) {
          isSubmitted = true;
          submissionStatusText = 'Submitted';
          console.log('[Assignment Reminder] Assignment is submitted (found in page text)');
        }
      }
      
      // Determine effective due date (use late due date if available and later)
      const effectiveDueDate = lateDueDate && lateDueDate > dueDate ? lateDueDate : dueDate;
      
      return {
        platform: 'gradescope',
        id: generateId('gradescope', course, title, effectiveDueDate ? effectiveDueDate.toISOString() : ''),
        course: course,
        title: title,
        releaseDate: null,
        dueDate: dueDate ? dueDate.toISOString() : null,
        lateDueDate: lateDueDate ? lateDueDate.toISOString() : null,
        effectiveDueDate: effectiveDueDate ? effectiveDueDate.toISOString() : null,
        url: window.location.href,
        courseId: courseId || null,
        nativeAssignmentId: nativeAssignmentId || null,
        extractedAt: new Date().toISOString(),
        reminderScheduled: false,
        submitted: isSubmitted,
        submissionStatus: submissionStatusText
      };
    } catch (error) {
      return null;
    }
  }
  
  function sendAssignments(assignments) {
    chrome.runtime.sendMessage({
      type: 'SAVE_ASSIGNMENTS',
      platform: 'gradescope',
      assignments: assignments
    }, (response) => {
      if (chrome.runtime.lastError) {
        console.error('Error sending assignments:', chrome.runtime.lastError);
      }
    });
  }
})();
