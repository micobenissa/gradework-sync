// Platform-specific constants and selectors

const PLATFORMS = {
  GRADESCOPE: 'gradescope',
  WEBWORK: 'webwork'
};

// Gradescope selectors (will need to be adjusted based on actual DOM structure)
const GRADESCOPE_SELECTORS = {
  assignmentCard: '.assignmentCard, [data-assignment-id]',
  assignmentTitle: '.assignmentTitle, .js-assignmentTitle, h3 a',
  courseName: '.courseBox--shortTitle, .courseName, h1',
  dueDate: '.submissionTimeChart--dueDate, .dueDate, [data-due-date]',
  assignmentLink: 'a[href*="/assignments/"]'
};

// WebWork selectors (UofC specific - will need to be adjusted)
const WEBWORK_SELECTORS = {
  assignmentTable: 'table.assignments, table.problemSetTable',
  assignmentRow: 'tr.assignment-row, tr[data-assignment]',
  assignmentName: 'td.assignment-name, td:first-child a',
  dueDate: 'td.due-date, td:nth-child(2), td:nth-child(3)',
  courseTitle: 'h1, .course-title, .pageTitle'
};

// URL patterns
const URL_PATTERNS = {
  gradescope: /https?:\/\/(www\.)?gradescope\.com/,
  webwork: /https?:\/\/webwork\.ucalgary\.ca/
};

// Export for use in content scripts
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    PLATFORMS,
    GRADESCOPE_SELECTORS,
    WEBWORK_SELECTORS,
    URL_PATTERNS
  };
}

