// Date parsing utilities for various date formats

/**
 * Parse a date string from Gradescope or WebWork into a Date object
 * Handles various formats like:
 * - "Dec 15, 2024 11:59 PM"
 * - "2024-12-15T23:59:59Z"
 * - "12/15/2024 11:59 PM"
 * - "Due: Dec 15, 2024"
 */
function parseDate(dateString) {
  if (!dateString) return null;
  
  // Clean the string
  let cleaned = dateString.trim();
  
  // Remove common prefixes
  cleaned = cleaned.replace(/^(Due|Due Date|Due:|Deadline|Deadline:)\s*/i, '');
  
  // Extract timezone abbreviation before removing it (for proper timezone handling)
  const timezoneMatch = cleaned.match(/\s+(MST|MDT|EST|EDT|PST|PDT|CST|CDT|UTC)\s*$/i);
  const timezoneAbbr = timezoneMatch ? timezoneMatch[1].toUpperCase() : null;
  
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
  
  // Remove timezone abbreviations for parsing
  cleaned = cleaned.replace(/\s+(MST|MDT|EST|EDT|PST|PDT|CST|CDT|UTC)\s*$/i, '');
  
  // Try parsing with Date constructor first
  let date = new Date(cleaned);
  
  // If that fails, try manual parsing
  if (isNaN(date.getTime())) {
    // Try common formats
    const formats = [
      // "November 19, 2025 at 4:00:00 PM" (WebWork format)
      /([A-Za-z]+)\s+(\d+),\s+(\d+)\s+at\s+(\d+):(\d+):(\d+)\s+(AM|PM)/i,
      // "Dec 15, 2024 11:59 PM"
      /([A-Za-z]+)\s+(\d+),\s+(\d+)\s+(\d+):(\d+)\s+(AM|PM)/i,
      // "Dec 15, 2024"
      /([A-Za-z]+)\s+(\d+),\s+(\d+)/,
      // "12/15/2024 11:59 PM"
      /(\d+)\/(\d+)\/(\d+)\s+(\d+):(\d+)\s+(AM|PM)/i,
      // "12/15/2024"
      /(\d+)\/(\d+)\/(\d+)/,
      // ISO format
      /(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/
    ];
    
    for (const format of formats) {
      const match = cleaned.match(format);
      if (match) {
        if (format === formats[0]) {
          // "November 19, 2025 at 4:00:00 PM" (WebWork format with seconds)
          const monthNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
          const month = monthNames.findIndex(m => match[1].toLowerCase().startsWith(m));
          let hours = parseInt(match[4]);
          if (match[7].toUpperCase() === 'PM' && hours !== 12) hours += 12;
          if (match[7].toUpperCase() === 'AM' && hours === 12) hours = 0;
          
          // Create date in local timezone first
          date = new Date(parseInt(match[3]), month, parseInt(match[2]), hours, parseInt(match[5]), parseInt(match[6]));
          
          // If we have a timezone abbreviation, adjust for the timezone offset
          // This ensures the time represents the correct moment in time
          if (timezoneAbbr && timezoneOffsets[timezoneAbbr] !== undefined) {
            // getTimezoneOffset() returns minutes, positive for behind UTC
            // Convert to hours and negate to get standard UTC offset (negative = behind UTC)
            const userTimezoneOffsetHours = -date.getTimezoneOffset() / 60; // e.g., PST (UTC-8) gives -8, EST (UTC-5) gives -5
            const targetTimezoneOffsetHours = timezoneOffsets[timezoneAbbr]; // e.g., MST (UTC-7) gives -7
            
            // Only adjust if timezones are different
            if (Math.abs(userTimezoneOffsetHours - targetTimezoneOffsetHours) > 0.1) {
              // Calculate difference: targetOffset - userOffset
              // Example: User in PST (UTC-8) parsing "4:00 PM MST" (UTC-7)
              // offsetDiff = targetOffset - userOffset = -7 - (-8) = +1
              // So we add 1 hour: 4:00 PM PST + 1 hour = 5:00 PM PST (which represents 4:00 PM MST)
              const offsetDiff = targetTimezoneOffsetHours - userTimezoneOffsetHours;
              date.setHours(date.getHours() + offsetDiff);
            }
            // If timezones match, no adjustment needed - the date already represents the correct time
          }
        } else if (format === formats[1]) {
          // "Dec 15, 2024 11:59 PM"
          const monthNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
          const month = monthNames.findIndex(m => match[1].toLowerCase().startsWith(m));
          let hours = parseInt(match[4]);
          if (match[6].toUpperCase() === 'PM' && hours !== 12) hours += 12;
          if (match[6].toUpperCase() === 'AM' && hours === 12) hours = 0;
          
          date = new Date(parseInt(match[3]), month, parseInt(match[2]), hours, parseInt(match[5]));
          
          // If we have a timezone abbreviation, adjust for the timezone offset
          if (timezoneAbbr && timezoneOffsets[timezoneAbbr] !== undefined) {
            const userTimezoneOffsetHours = -date.getTimezoneOffset() / 60;
            const targetTimezoneOffsetHours = timezoneOffsets[timezoneAbbr];
            
            // Only adjust if timezones are different
            if (Math.abs(userTimezoneOffsetHours - targetTimezoneOffsetHours) > 0.1) {
              // Calculate difference: targetOffset - userOffset (corrected formula)
              const offsetDiff = targetTimezoneOffsetHours - userTimezoneOffsetHours;
              date.setHours(date.getHours() + offsetDiff);
            }
            // If timezones match, no adjustment needed
          }
        } else if (format === formats[2]) {
          // "Dec 15, 2024"
          const monthNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
          const month = monthNames.findIndex(m => match[1].toLowerCase().startsWith(m));
          date = new Date(parseInt(match[3]), month, parseInt(match[2]), 23, 59);
        } else if (format === formats[3]) {
          // "12/15/2024 11:59 PM"
          let hours = parseInt(match[4]);
          if (match[6].toUpperCase() === 'PM' && hours !== 12) hours += 12;
          if (match[6].toUpperCase() === 'AM' && hours === 12) hours = 0;
          date = new Date(parseInt(match[3]), parseInt(match[1]) - 1, parseInt(match[2]), hours, parseInt(match[5]));
        } else if (format === formats[4]) {
          // "12/15/2024"
          date = new Date(parseInt(match[3]), parseInt(match[1]) - 1, parseInt(match[2]), 23, 59);
        } else if (format === formats[5]) {
          // ISO format
          date = new Date(match[0]);
        }
        break;
      }
    }
  }
  
  // If still invalid, return null
  if (isNaN(date.getTime())) {
    console.warn('Could not parse date:', dateString);
    return null;
  }
  
  return date;
}

/**
 * Format a Date object for display
 */
function formatDate(date) {
  if (!date) return 'Unknown';
  if (typeof date === 'string') {
    date = new Date(date);
  }
  
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });
}

/**
 * Generate a unique ID for an assignment
 */
function generateId(platform, course, title, dueDate) {
  const str = `${platform}|${course}|${title}|${dueDate}`;
  // Simple hash function
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  return Math.abs(hash).toString(36);
}

// Make functions available globally for content scripts
if (typeof window !== 'undefined') {
  window.parseDate = parseDate;
  window.formatDate = formatDate;
  window.generateId = generateId;
}

// Export for use in Node.js environments (if needed)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { parseDate, formatDate, generateId };
}

