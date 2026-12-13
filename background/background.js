// Background script for storage, scheduling, and notifications
// Note: utilities (dedupe.js, calendar.js) are loaded via manifest.json background.scripts

// Initialize on install
chrome.runtime.onInstalled.addListener((details) => {
	console.log('Assignment Reminder extension installed', details.reason);
	
	// Initialize default settings (only set if not already set)
	chrome.storage.sync.get(null, (existing) => {
		const defaults = {
			enabledPlatforms: {
				gradescope: true,
				webwork: true
			},
			reminderHours: 24,
			notificationsEnabled: true,
			quietHoursEnabled: true,
			quietHoursStart: 0,  // 12 AM (midnight)
			quietHoursEnd: 6,    // 6 AM
			reminderTiers: { '7d': true, '3d': true, '24h': true, '6h': true, '1h': true }, // Individual tier settings
			calendarAutoSync: true // Enable auto-sync to Google Calendar by default
		};
		
		// Only set defaults if they don't exist (preserve user settings on update)
		const settingsToSet = {};
		Object.keys(defaults).forEach(key => {
			if (existing[key] === undefined) {
				settingsToSet[key] = defaults[key];
			}
		});
		
		if (Object.keys(settingsToSet).length > 0) {
			chrome.storage.sync.set(settingsToSet);
		}
	});
	
	// Handle install vs update/reload differently
	if (details.reason === 'install') {
		// First install - clear everything and force calendar resync
		chrome.storage.local.set({ assignments: [], calendarForceResync: true });
		console.log('[Assignment Reminder] First install - cleared assignments');
	} else {
		// Update/reload - DO NOT remove calendar events
		// Calendar events should persist - we only add new ones, never remove
		console.log('[Assignment Reminder] Update/reload - preserving calendar events (no removal)');
		// Sync status is preserved in storage, so existing events won't be re-synced
	}
	
	// Schedule daily check
	scheduleDailyCheck();

	// Run migration to stable IDs and reschedule
	migrateToStableIdsAndReschedule();

    // Initial badge update
    updateBadge();
});

// Also migrate on browser startup (idempotent)
chrome.runtime.onStartup.addListener(() => {
	migrateToStableIdsAndReschedule();
    updateBadge();
});

// Listen for messages from content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
	if (message.type === 'SAVE_ASSIGNMENTS') {
		saveAssignments(message.assignments, message.platform)
			.then(() => {
				scheduleReminders();
                updateBadge();
				sendResponse({ success: true });
			})
			.catch(error => {
				console.error('Error saving assignments:', error);
				sendResponse({ success: false, error: error.message });
			});
		return true; // Keep channel open for async response
	}
	
	if (message.type === 'RESCHEDULE_REMINDERS') {
		// Clear all existing alarms and reset scheduled flags
		chrome.alarms.clearAll(() => {
			chrome.storage.local.get(['assignments'], (result) => {
				const assignments = result.assignments || [];
				// Reset scheduled flags so reminders can be rescheduled
				assignments.forEach(assignment => {
					assignment.reminderScheduled = false;
					assignment.lateReminderScheduled = false;
					// Reset multi-tier flags
					assignment.reminderTiers = {};
					if (assignment.lateDueDate) {
						assignment.lateReminderTiers = {};
					}
				});
				chrome.storage.local.set({ assignments }, () => {
					// Reschedule with new settings
					scheduleReminders();
                    updateBadge();
				});
			});
		});
		sendResponse({ success: true });
		return true;
	}
	
	if (message.type === 'MARK_COMPLETED') {
		chrome.storage.local.get(['assignments'], (result) => {
			const assignments = result.assignments || [];
			const assignment = assignments.find(a => a.id === message.assignmentId);
			if (assignment) {
				assignment.completed = message.completed;
				// Clear all alarms for this assignment if marking as completed
				if (message.completed) {
					chrome.alarms.clear(`reminder-7d-${assignment.id}`);
					chrome.alarms.clear(`reminder-3d-${assignment.id}`);
					chrome.alarms.clear(`reminder-24h-${assignment.id}`);
					chrome.alarms.clear(`reminder-6h-${assignment.id}`);
					chrome.alarms.clear(`reminder-1h-${assignment.id}`);
					chrome.alarms.clear(`reminder-sameday-${assignment.id}`);
					if (assignment.lateDueDate) {
						chrome.alarms.clear(`late-reminder-7d-${assignment.id}`);
						chrome.alarms.clear(`late-reminder-3d-${assignment.id}`);
						chrome.alarms.clear(`late-reminder-24h-${assignment.id}`);
						chrome.alarms.clear(`late-reminder-6h-${assignment.id}`);
						chrome.alarms.clear(`late-reminder-1h-${assignment.id}`);
						chrome.alarms.clear(`late-reminder-sameday-${assignment.id}`);
					}
				} else {
					// Reschedule if unmarking
					scheduleReminders();
				}
				chrome.storage.local.set({ assignments }, () => {
                    updateBadge();
					sendResponse({ success: true });
				});
			} else {
				sendResponse({ success: false, error: 'Assignment not found' });
			}
		});
		return true;
	}
	
	if (message.type === 'TEST_NOTIFICATION') {
		console.log('[Assignment Reminder] Test notification requested');
		
		// Check if notifications API is available
		if (!chrome.notifications) {
			console.error('[Assignment Reminder] Notifications API not available');
			sendResponse({ success: false, error: 'Notifications API not available. Check manifest permissions.' });
			return true;
		}
		
		// Send a test notification
		chrome.storage.sync.get(['notificationsEnabled'], (settings) => {
			console.log('[Assignment Reminder] Notifications enabled setting:', settings.notificationsEnabled);
			
			if (settings.notificationsEnabled === false) {
				console.warn('[Assignment Reminder] Notifications are disabled in settings');
				sendResponse({ success: false, error: 'Notifications are disabled in settings' });
				return;
			}
			
			console.log('[Assignment Reminder] Creating test notification...');
			
			chrome.notifications.create({
				type: 'basic',
				title: 'Assignment Reminder - Test',
				message: 'This is a test notification.\nIf you see this, notifications are working!',
				iconUrl: chrome.runtime.getURL('icons/Gemini_Generated_Image_6eedea6eedea6eed.png'),
				buttons: [{ title: 'Got it!' }],
				requireInteraction: false
			}, (notificationId) => {
				if (chrome.runtime.lastError) {
					console.error('[Assignment Reminder] Error creating test notification:', chrome.runtime.lastError);
					sendResponse({ success: false, error: chrome.runtime.lastError.message });
				} else {
					console.log('[Assignment Reminder] ✓ Test notification created successfully:', notificationId);
					sendResponse({ success: true, notificationId: notificationId });
				}
			});
		});
		return true; // Keep channel open for async response
	}
});

// Save assignments to storage
async function saveAssignments(newAssignments, platform) {
	return new Promise((resolve, reject) => {
		chrome.storage.local.get(['assignments'], (result) => {
			try {
				const existing = result.assignments || [];
				// Use improved merge that ensures stable IDs (from utils/dedupe.js)
				const merged = (typeof mergeAssignments === 'function')
					? mergeAssignments(existing, newAssignments)
					: existing.concat(newAssignments);
				
				chrome.storage.local.set({ assignments: merged }, () => {
					if (chrome.runtime.lastError) {
						reject(new Error(chrome.runtime.lastError.message));
					} else {
						console.log(`Saved ${newAssignments.length} assignments from ${platform}`);
						
						// Auto-sync new assignments to Google Calendar if enabled and connected
						// Pass merged assignments so we can check sync status that was preserved during merge
						// This runs asynchronously and doesn't block the save operation
						chrome.storage.local.get(['calendarForceResync'], (flagResult) => {
							const forceResync = flagResult?.calendarForceResync === true;
							autoSyncNewAssignments(merged, newAssignments, { forceResync });
						});
						
						resolve();
					}
				});
			} catch (error) {
				reject(error);
			}
		});
	});
}

// Track stable keys that are currently being synced to prevent concurrent syncs
const syncingStableKeys = new Set();

// Auto-sync new assignments to Google Calendar
// mergedAssignments: The merged assignments array (with preserved sync status)
// newAssignments: The newly extracted assignments (to identify which ones are new)
function autoSyncNewAssignments(mergedAssignments, newAssignments, options = {}) {
	const forceResync = options.forceResync === true;
	// Ensure we have both arguments
	if (!mergedAssignments || !newAssignments || !Array.isArray(mergedAssignments) || !Array.isArray(newAssignments)) {
		console.warn('[Calendar] autoSyncNewAssignments called with invalid arguments');
		return;
	}
	
	// Check if auto-sync is enabled
	chrome.storage.sync.get(['calendarAutoSync'], (syncResult) => {
		const autoSyncEnabled = syncResult.calendarAutoSync !== false; // Default to true
		
		if (!autoSyncEnabled) {
			return; // Auto-sync disabled
		}
		
		// Check if calendar is connected
		if (typeof isAuthenticated === 'function') {
			isAuthenticated().then((isConnected) => {
				if (!isConnected) {
					return; // Not connected to calendar
				}
				
				// Create a map of new assignment IDs to quickly check if they're truly new
				const newAssignmentIds = new Set(newAssignments.map(a => {
					// Use stable ID if available, otherwise use the id
					if (typeof computeStableId === 'function') {
						return computeStableId(a);
					}
					return a.id;
				}));
				
				const now = new Date();
				
				// Filter assignments that should be synced from the merged assignments:
				// - Must be one of the newly extracted assignments
				// - Not already synced (check merged assignment which has preserved sync status)
				// - Not completed
				// - Not submitted
				// - Has a due date or release date
				// - Is in the future
				
				// CRITICAL: First, build a map of stable keys to check if ANY assignment with the same key is already synced
				// This prevents syncing duplicates even if they have different IDs
				const stableKeyToSyncedStatus = new Map();
				for (const assignment of mergedAssignments) {
					const stableKey = typeof getStableKey === 'function' ? getStableKey(assignment) : assignment.id;
					const isSynced = Boolean(assignment.calendarEventId);
					// If any assignment with this stable key is synced, mark the key as synced
					if (isSynced && !forceResync) {
						stableKeyToSyncedStatus.set(stableKey, true);
					} else if (!stableKeyToSyncedStatus.has(stableKey)) {
						// Only set to false if not already marked as synced
						stableKeyToSyncedStatus.set(stableKey, false);
					}
				}
				
				const assignmentsToSync = [];
				const seenStableKeys = new Set(); // Track by stable key to prevent duplicates
				
				for (const assignment of mergedAssignments) {
					// Only consider assignments that were just extracted
					const assignmentId = assignment.id || (typeof computeStableId === 'function' ? computeStableId(assignment) : null);
					if (!newAssignmentIds.has(assignmentId)) {
						continue; // Not a newly extracted assignment
					}
					
					// CRITICAL: Deduplicate by stable key FIRST - check if we've already seen this key
					const stableKey = typeof getStableKey === 'function' ? getStableKey(assignment) : assignment.id;
					if (seenStableKeys.has(stableKey)) {
						console.log(`[Calendar] Skipping duplicate assignment "${assignment.title}" (stable key: ${stableKey})`);
						continue; // Already processing this assignment
					}
					
					// Check if this assignment is currently being synced (prevent concurrent syncs)
					if (syncingStableKeys.has(stableKey)) {
						console.log(`[Calendar] Skipping "${assignment.title}" - sync already in progress (stable key: ${stableKey})`);
						continue; // Already syncing - skip to prevent duplicate sync attempts
					}
					
					// Check if ANY assignment with this stable key is already synced
					if (!forceResync && stableKeyToSyncedStatus.get(stableKey) === true) {
						console.log(`[Calendar] Skipping "${assignment.title}" - already synced (stable key: ${stableKey})`);
						continue; // Already synced - skip to prevent duplicates
					}
					
					seenStableKeys.add(stableKey);
					// Mark as syncing to prevent concurrent syncs
					syncingStableKeys.add(stableKey);
					
					if (assignment.completed) continue; // Completed
					if (assignment.submitted) continue; // Submitted
					
					const dueDate = assignment.dueDate ? new Date(assignment.dueDate) : null;
					const releaseDate = assignment.releaseDate ? new Date(assignment.releaseDate) : null;
					const targetDate = dueDate || releaseDate;
					
					if (!targetDate) continue; // No date
					if (targetDate <= now) continue; // Past due
					
					assignmentsToSync.push(assignment);
				}
				
				if (assignmentsToSync.length === 0) {
					return; // Nothing to sync
				}
				
				console.log(`[Calendar] Auto-syncing ${assignmentsToSync.length} new assignment(s)`);
				
				// Sync each assignment
				if (typeof syncAllAssignmentsToCalendar === 'function') {
					syncAllAssignmentsToCalendar(assignmentsToSync, { forceResync }).then((results) => {
						const successCount = results.success.length;
						const failCount = results.failed.length;
						
						// Remove stable keys from syncing set after sync completes
						for (const assignment of assignmentsToSync) {
							const stableKey = typeof getStableKey === 'function' ? getStableKey(assignment) : assignment.id;
							syncingStableKeys.delete(stableKey);
						}
						
						if (successCount > 0) {
							console.log(`[Calendar] Auto-synced ${successCount} assignment(s) successfully`);
						}
						if (failCount > 0) {
							console.warn(`[Calendar] Failed to auto-sync ${failCount} assignment(s)`);
						}
					}).catch(error => {
						// Remove stable keys from syncing set on error
						for (const assignment of assignmentsToSync) {
							const stableKey = typeof getStableKey === 'function' ? getStableKey(assignment) : assignment.id;
							syncingStableKeys.delete(stableKey);
						}
						console.error('[Calendar] Error syncing assignments:', error);
					});
				} else {
					// Remove stable keys if sync function not available
					for (const assignment of assignmentsToSync) {
						const stableKey = typeof getStableKey === 'function' ? getStableKey(assignment) : assignment.id;
						syncingStableKeys.delete(stableKey);
					}
				}
			}).catch(error => {
				console.error('[Calendar] Error checking authentication for auto-sync:', error);
			});
		}
	});
}

// Schedule reminders for all assignments
function scheduleReminders() {
	chrome.storage.local.get(['assignments'], (result) => {
		chrome.storage.sync.get(['reminderHours', 'notificationsEnabled', 'reminderTiers', 'multiTierReminders'], (settings) => {
			const assignments = result.assignments || [];
			const reminderHours = settings.reminderHours || 24;
			const notificationsEnabled = settings.notificationsEnabled !== false;
			// Get reminder tier settings, with migration support for old multiTierReminders
			let reminderTiers = settings.reminderTiers;
			if (!reminderTiers && settings.multiTierReminders !== undefined) {
				// Migrate from old setting
				reminderTiers = settings.multiTierReminders ? 
					{ '7d': true, '3d': true, '24h': true, '6h': true, '1h': true } :
					{ '7d': false, '3d': false, '24h': false, '6h': false, '1h': false };
			} else if (!reminderTiers) {
				// Default: all enabled
				reminderTiers = { '7d': true, '3d': true, '24h': true, '6h': true, '1h': true };
			}
			// Check if any tier is enabled
			const hasEnabledTiers = Object.values(reminderTiers).some(enabled => enabled === true);
			
			if (!notificationsEnabled) {
				return;
			}
			
			const now = Date.now();
			
			assignments.forEach(assignment => {
				// Skip if assignment is completed or already submitted
				if (assignment.completed || assignment.submitted) {
					return;
				}
				
				// Initialize reminder tiers tracking
				if (!assignment.reminderTiers) {
					assignment.reminderTiers = {};
				}
				if (assignment.lateDueDate && !assignment.lateReminderTiers) {
					assignment.lateReminderTiers = {};
				}
				
				// Schedule reminders for regular due date
				if (assignment.dueDate) {
					const dueDate = new Date(assignment.dueDate).getTime();
					if (!isNaN(dueDate)) {
						if (hasEnabledTiers) {
							// Multi-tier reminder system with individual tier settings
							scheduleMultiTierReminders(assignment, dueDate, now, 'regular', reminderTiers);
						} else {
							// Legacy single reminder system (fallback if all tiers disabled)
							const reminderMs = reminderHours * 60 * 60 * 1000;
							const reminderTime = dueDate - reminderMs;
							
							if (reminderTime > now && !assignment.reminderScheduled) {
								chrome.alarms.create(`reminder-${assignment.id}`, {
									when: reminderTime
								});
								assignment.reminderScheduled = true;
							}
						}
					}
				}
				
				// Schedule reminders for late due date
				if (assignment.lateDueDate) {
					const lateDueDate = new Date(assignment.lateDueDate).getTime();
					if (!isNaN(lateDueDate)) {
						if (hasEnabledTiers) {
							// Multi-tier reminder system with individual tier settings
							scheduleMultiTierReminders(assignment, lateDueDate, now, 'late', reminderTiers);
						} else {
							// Legacy single reminder system (fallback if all tiers disabled)
							const reminderMs = reminderHours * 60 * 60 * 1000;
							const lateReminderTime = lateDueDate - reminderMs;
							
							if (lateReminderTime > now && !assignment.lateReminderScheduled) {
								chrome.alarms.create(`late-reminder-${assignment.id}`, {
									when: lateReminderTime
								});
								assignment.lateReminderScheduled = true;
							}
						}
					}
				}
			});
			
			// Update storage with scheduled flags
			chrome.storage.local.set({ assignments });
		});
	});
}

// Schedule multi-tier reminders for an assignment
function scheduleMultiTierReminders(assignment, dueDate, now, type = 'regular', tierSettings = null) {
	const prefix = type === 'late' ? 'late-reminder-' : 'reminder-';
	const tiers = type === 'late' ? assignment.lateReminderTiers : assignment.reminderTiers;
	
	// Default tier settings if not provided
	if (!tierSettings) {
		tierSettings = { '7d': true, '3d': true, '24h': true, '6h': true, '1h': true };
	}
	
	// Define reminder tiers (in milliseconds before due date)
	const reminderTiers = [
		{ name: '7d', hours: 7 * 24, critical: false },
		{ name: '3d', hours: 3 * 24, critical: false },
		{ name: '24h', hours: 24, critical: false },
		{ name: '6h', hours: 6, critical: false },
		{ name: '1h', hours: 1, critical: true } // Critical - bypasses quiet hours
	];
	
	// Schedule each tier only if it's enabled in settings
	reminderTiers.forEach(tier => {
		// Check if this tier is enabled in settings
		if (tierSettings[tier.name] !== true) {
			return; // Skip this tier if disabled
		}
		
		const reminderTime = dueDate - (tier.hours * 60 * 60 * 1000);
		const alarmName = `${prefix}${tier.name}-${assignment.id}`;
		
		// Only schedule if reminder is in the future and not already scheduled
		if (reminderTime > now && !tiers[tier.name]) {
			chrome.alarms.create(alarmName, {
				when: reminderTime
			});
			tiers[tier.name] = true;
		}
	});
	
	// Schedule same-day morning reminder (8 AM if due today)
	const dueDateObj = new Date(dueDate);
	const today = new Date();
	today.setHours(0, 0, 0, 0);
	const dueDateOnly = new Date(dueDateObj);
	dueDateOnly.setHours(0, 0, 0, 0);
	
	// Check if due date is today
	if (dueDateOnly.getTime() === today.getTime()) {
		const sameDayReminder = new Date(dueDateObj);
		sameDayReminder.setHours(8, 0, 0, 0); // 8 AM
		
		// Only schedule if 8 AM hasn't passed today
		if (sameDayReminder.getTime() > now && !tiers['sameday']) {
			const alarmName = `${prefix}sameday-${assignment.id}`;
			chrome.alarms.create(alarmName, {
				when: sameDayReminder.getTime()
			});
			tiers['sameday'] = true;
		}
	}
}

// Handle alarm triggers
chrome.alarms.onAlarm.addListener((alarm) => {
	if (alarm.name === 'daily-check') {
		rescheduleAllReminders();
		// Also check for same-day reminders
		checkSameDayReminders();
        updateBadge();
		return;
	}
	
	if (alarm.name === 'cleanup') {
		cleanupOldAssignments();
        updateBadge();
		return;
	}
	
	// Handle delayed notifications (from quiet hours)
	if (alarm.name.startsWith('delayed-')) {
		const parts = alarm.name.replace('delayed-', '').split('-');
		if (parts.length >= 3) {
			const reminderType = parts[0];
			const tier = parts[1];
			const assignmentId = parts.slice(2).join('-');
			sendReminder(assignmentId, reminderType, tier);
		}
		return;
	}
	
	// Parse multi-tier alarm names: reminder-7d-{id}, reminder-3d-{id}, etc.
	// Or legacy: reminder-{id}, late-reminder-{id}
	let assignmentId, reminderType, tier;
	
	if (alarm.name.startsWith('late-reminder-')) {
		// Late due date reminders
		const parts = alarm.name.replace('late-reminder-', '').split('-');
		if (parts.length > 1) {
			// Multi-tier: late-reminder-7d-{id}
			tier = parts[0];
			assignmentId = parts.slice(1).join('-');
		} else {
			// Legacy: late-reminder-{id}
			assignmentId = parts[0];
			tier = '24h'; // Default tier for legacy
		}
		reminderType = 'late';
	} else if (alarm.name.startsWith('reminder-')) {
		// Regular due date reminders
		const parts = alarm.name.replace('reminder-', '').split('-');
		if (parts.length > 1) {
			// Multi-tier: reminder-7d-{id}
			tier = parts[0];
			assignmentId = parts.slice(1).join('-');
		} else {
			// Legacy: reminder-{id}
			assignmentId = parts[0];
			tier = '24h'; // Default tier for legacy
		}
		reminderType = 'regular';
	} else {
		return;
	}
	
	sendReminder(assignmentId, reminderType, tier);
});

// Check for assignments due today and schedule same-day reminders
function checkSameDayReminders() {
	chrome.storage.local.get(['assignments'], (result) => {
		chrome.storage.sync.get(['notificationsEnabled', 'reminderTiers', 'multiTierReminders'], (settings) => {
			if (settings.notificationsEnabled === false) {
				return;
			}
			// Check if any reminder tier is enabled
			let reminderTiers = settings.reminderTiers;
			if (!reminderTiers && settings.multiTierReminders !== undefined) {
				reminderTiers = settings.multiTierReminders ? 
					{ '7d': true, '3d': true, '24h': true, '6h': true, '1h': true } :
					{ '7d': false, '3d': false, '24h': false, '6h': false, '1h': false };
			} else if (!reminderTiers) {
				reminderTiers = { '7d': true, '3d': true, '24h': true, '6h': true, '1h': true };
			}
			const hasEnabledTiers = Object.values(reminderTiers).some(enabled => enabled === true);
			if (!hasEnabledTiers) {
				return;
			}
			
			const assignments = result.assignments || [];
			const now = Date.now();
			const today = new Date();
			today.setHours(0, 0, 0, 0);
			
			assignments.forEach(assignment => {
				if (assignment.completed) return;
				
				// Check regular due date
				if (assignment.dueDate) {
					const dueDate = new Date(assignment.dueDate);
					const dueDateOnly = new Date(dueDate);
					dueDateOnly.setHours(0, 0, 0, 0);
					
					if (dueDateOnly.getTime() === today.getTime()) {
						// Due today - schedule 8 AM reminder if not already scheduled
						if (!assignment.reminderTiers) assignment.reminderTiers = {};
						if (!assignment.reminderTiers['sameday']) {
							const sameDayReminder = new Date(dueDate);
							sameDayReminder.setHours(8, 0, 0, 0);
							
							if (sameDayReminder.getTime() > now) {
								chrome.alarms.create(`reminder-sameday-${assignment.id}`, {
									when: sameDayReminder.getTime()
								});
								assignment.reminderTiers['sameday'] = true;
							}
						}
					}
				}
				
				// Check late due date
				if (assignment.lateDueDate) {
					const lateDueDate = new Date(assignment.lateDueDate);
					const lateDueDateOnly = new Date(lateDueDate);
					lateDueDateOnly.setHours(0, 0, 0, 0);
					
					if (lateDueDateOnly.getTime() === today.getTime()) {
						// Due today - schedule 8 AM reminder if not already scheduled
						if (!assignment.lateReminderTiers) assignment.lateReminderTiers = {};
						if (!assignment.lateReminderTiers['sameday']) {
							const sameDayReminder = new Date(lateDueDate);
							sameDayReminder.setHours(8, 0, 0, 0);
							
							if (sameDayReminder.getTime() > now) {
								chrome.alarms.create(`late-reminder-sameday-${assignment.id}`, {
									when: sameDayReminder.getTime()
								});
								assignment.lateReminderTiers['sameday'] = true;
							}
						}
					}
				}
			});
			
			chrome.storage.local.set({ assignments });
		});
	});
}

// Send reminder notification
function sendReminder(assignmentId, reminderType = 'regular', tier = '24h') {
	chrome.storage.local.get(['assignments'], (result) => {
		chrome.storage.sync.get(['notificationsEnabled', 'quietHoursEnabled', 'quietHoursStart', 'quietHoursEnd'], (settings) => {
			if (settings.notificationsEnabled === false) {
				return;
			}
			
			const assignments = result.assignments || [];
			const assignment = assignments.find(a => a.id === assignmentId);
			
			if (!assignment) {
				console.warn('Assignment not found for reminder:', assignmentId);
				return;
			}
			
			// Skip if assignment is completed or already submitted
			if (assignment.completed || assignment.submitted) {
				return;
			}
			
			// Check quiet hours (unless critical reminder)
			const isCritical = tier === '1h' || tier === '6h';
			if (!isCritical && settings.quietHoursEnabled !== false) {
				const now = new Date();
				const currentHour = now.getHours();
				const quietStart = settings.quietHoursStart || 0;
				const quietEnd = settings.quietHoursEnd || 6;
				
				// Check if we're in quiet hours (handles wrap-around)
				let inQuietHours = false;
				if (quietStart > quietEnd) {
					// Quiet hours span midnight (e.g., 10 PM - 8 AM)
					inQuietHours = currentHour >= quietStart || currentHour < quietEnd;
				} else {
					// Quiet hours within same day
					inQuietHours = currentHour >= quietStart && currentHour < quietEnd;
				}
				
				if (inQuietHours) {
					// Delay notification until quiet hours end
					const nextNotification = new Date(now);
					nextNotification.setHours(quietEnd, 0, 0, 0);
					if (nextNotification <= now) {
						nextNotification.setDate(nextNotification.getDate() + 1);
					}
					
					// Reschedule for after quiet hours
					const alarmName = `delayed-${reminderType}-${tier}-${assignmentId}`;
					chrome.alarms.create(alarmName, {
						when: nextNotification.getTime()
					});
					return;
				}
			}
			
			// Determine which date to use based on reminder type
			let targetDate, dateLabel;
			if (reminderType === 'late' && assignment.lateDueDate) {
				targetDate = assignment.lateDueDate;
				dateLabel = 'Late Due';
			} else {
				targetDate = assignment.dueDate;
				dateLabel = 'Due';
			}
			
			if (!targetDate) {
				console.warn('No due date found for reminder:', assignmentId, reminderType);
				return;
			}
			
			const dueDate = new Date(targetDate);
			const formattedDate = dueDate.toLocaleDateString('en-US', {
				month: 'short',
				day: 'numeric',
				year: 'numeric',
				hour: 'numeric',
				minute: '2-digit',
				hour12: true
			});
			
			// Build notification message based on tier
			let notificationTitle, urgencyMessage, dateMessage;
			const tierMessages = {
				'7d': 'Coming up in 7 days',
				'3d': 'Due in 3 days',
				'24h': 'Due tomorrow',
				'6h': 'Due in 6 hours - Urgent!',
				'1h': 'Due in 1 hour - Critical!',
				'sameday': 'Due today!'
			};
			
			urgencyMessage = tierMessages[tier] || 'Due soon';
			
			if (reminderType === 'late') {
				notificationTitle = `Assignment Late Due: ${assignment.title}`;
				dateMessage = `Late Due: ${formattedDate}`;
				// Also show regular due date if available
				if (assignment.dueDate) {
					const regularDue = new Date(assignment.dueDate).toLocaleDateString('en-US', {
						month: 'short',
						day: 'numeric',
						year: 'numeric',
						hour: 'numeric',
						minute: '2-digit',
						hour12: true
					});
					dateMessage = `Due: ${regularDue}\n${dateMessage}`;
				}
			} else {
				notificationTitle = `Assignment Due: ${assignment.title}`;
				dateMessage = `Due: ${formattedDate}`;
				// Show late due date if available
				if (assignment.lateDueDate) {
					const lateDue = new Date(assignment.lateDueDate).toLocaleDateString('en-US', {
						month: 'short',
						day: 'numeric',
						year: 'numeric',
						hour: 'numeric',
						minute: '2-digit',
						hour12: true
					});
					dateMessage = `${dateMessage}\nLate Due: ${lateDue}`;
				}
			}
			
			// Add urgency to title for critical reminders
			if (isCritical) {
				notificationTitle = `🚨 ${notificationTitle}`;
			}
			
			chrome.notifications.create({
				type: 'basic',
				title: notificationTitle,
				message: `${assignment.course}\n${urgencyMessage}\n${dateMessage}`,
				iconUrl: chrome.runtime.getURL('icons/Gemini_Generated_Image_6eedea6eedea6eed.png'),
				buttons: [{ title: 'View Assignment' }],
				requireInteraction: isCritical // Critical reminders require interaction
			}, (notificationId) => {
				// Store notification ID with assignment for click handling
				if (notificationId) {
					chrome.storage.local.get(['notificationMap'], (result) => {
						const map = result.notificationMap || {};
						map[notificationId] = assignmentId;
						chrome.storage.local.set({ notificationMap: map });
					});
				}
			});
		});
	});
}

// Handle notification clicks
chrome.notifications.onButtonClicked.addListener((notificationId, buttonIndex) => {
	if (buttonIndex === 0) {
		chrome.storage.local.get(['notificationMap', 'assignments'], (result) => {
			const map = result.notificationMap || {};
			const assignmentId = map[notificationId];
			
			if (assignmentId) {
				const assignment = result.assignments.find(a => a.id === assignmentId);
				if (assignment && assignment.url) {
					chrome.tabs.create({ url: assignment.url });
				}
			}
			
			// Clean up
			delete map[notificationId];
			chrome.storage.local.set({ notificationMap: map });
		});
	}
});

chrome.notifications.onClicked.addListener((notificationId) => {
	chrome.storage.local.get(['notificationMap', 'assignments'], (result) => {
		const map = result.notificationMap || {};
		const assignmentId = map[notificationId];
		
		if (assignmentId) {
			const assignment = result.assignments.find(a => a.id === assignmentId);
			if (assignment && assignment.url) {
				chrome.tabs.create({ url: assignment.url });
			}
		}
		
		// Clean up
		delete map[notificationId];
		chrome.storage.local.set({ notificationMap: map });
	});
});

// Schedule daily check to reschedule reminders
function scheduleDailyCheck() {
	chrome.alarms.create('daily-check', {
		periodInMinutes: 1440 // Once per day
	});
}

// Reschedule all reminders (clears flags and reschedules)
function rescheduleAllReminders() {
	chrome.alarms.clearAll(() => {
		chrome.storage.local.get(['assignments'], (result) => {
			const assignments = result.assignments || [];
			// Reset scheduled flags so reminders can be rescheduled
			assignments.forEach(assignment => {
				assignment.reminderScheduled = false;
				assignment.lateReminderScheduled = false;
				// Reset multi-tier flags
				assignment.reminderTiers = {};
				if (assignment.lateDueDate) {
					assignment.lateReminderTiers = {};
				}
			});
			chrome.storage.local.set({ assignments }, () => {
				// Reschedule with current settings
				scheduleReminders();
                updateBadge();
			});
		});
	});
}

// Migration: ensure all items have stable IDs and dedupe by stable key, then reschedule
function migrateToStableIdsAndReschedule() {
	chrome.storage.local.get(['assignments'], (result) => {
		const assignments = result.assignments || [];
		if (!assignments.length) {
			return;
		}
		try {
			// Recompute stable IDs
			assignments.forEach(a => {
				if (typeof computeStableId === 'function') {
					a.id = computeStableId(a);
				}
			});
			// Dedupe using stable key if available
			const deduped = (typeof dedupeAssignments === 'function') ? dedupeAssignments(assignments) : assignments;
			chrome.storage.local.set({ assignments: deduped }, () => {
				// Clear alarms and reset flags, then reschedule
				chrome.alarms.clearAll(() => {
					deduped.forEach(a => {
						a.reminderScheduled = false;
						a.lateReminderScheduled = false;
						// Reset multi-tier flags
						a.reminderTiers = {};
						if (a.lateDueDate) {
							a.lateReminderTiers = {};
						}
					});
					chrome.storage.local.set({ assignments: deduped }, () => {
						scheduleReminders();
                        updateBadge();
					});
				});
			});
		} catch (e) {
			console.error('[Assignment Reminder] Migration error:', e);
		}
	});
}

// Clean up old assignments (older than 30 days past due date)
function cleanupOldAssignments() {
	chrome.storage.local.get(['assignments'], (result) => {
		const assignments = result.assignments || [];
		const now = Date.now();
		const thirtyDaysAgo = now - (30 * 24 * 60 * 60 * 1000);
		
		const active = assignments.filter(assignment => {
			if (!assignment.dueDate) return true;
			const dueDate = new Date(assignment.dueDate).getTime();
			return dueDate > thirtyDaysAgo;
		});
		
		if (active.length !== assignments.length) {
			chrome.storage.local.set({ assignments: active });
			console.log(`Cleaned up ${assignments.length - active.length} old assignments`);
            updateBadge();
		}
	});
}

// Update badge count
function updateBadge() {
    chrome.storage.local.get(['assignments'], (result) => {
        const assignments = result.assignments || [];
        const now = new Date();
        const warningPeriod = 3 * 24 * 60 * 60 * 1000; // 3 days
        
        const dueSoonCount = assignments.filter(a => {
            if (a.completed || a.submitted) return false;
            
            const dueDate = a.dueDate ? new Date(a.dueDate) : null;
            if (!dueDate) return false;
            
            const timeDiff = dueDate.getTime() - now.getTime();
            
            // Count assignments due in the future within the warning period
            return timeDiff > 0 && timeDiff <= warningPeriod;
        }).length;
        
        if (dueSoonCount > 0) {
            chrome.action.setBadgeText({ text: dueSoonCount.toString() });
            chrome.action.setBadgeBackgroundColor({ color: '#EF4444' }); // Red-500
        } else {
            chrome.action.setBadgeText({ text: '' });
        }
    });
}

// Test notification function - can be called directly from console for debugging
// To use: Open chrome://extensions, find this extension, click "service worker" link, then in console type: testNotification()
function testNotification() {
	console.log('[Assignment Reminder] Direct test notification called');
	
	if (!chrome.notifications) {
		console.error('[Assignment Reminder] Notifications API not available');
		return;
	}
	
	chrome.notifications.create({
		type: 'basic',
		title: 'Assignment Reminder - Direct Test',
		message: 'This is a direct test notification from console.\nNotifications API is working!',
		iconUrl: chrome.runtime.getURL('icons/unnamed (2).jpg'),
		buttons: [{ title: 'Got it!' }],
		requireInteraction: false
	}, (notificationId) => {
		if (chrome.runtime.lastError) {
			console.error('[Assignment Reminder] Error:', chrome.runtime.lastError);
		} else {
			console.log('[Assignment Reminder] ✓ Notification created:', notificationId);
		}
	});
}

// Make test function available globally for console debugging
// Firefox uses globalThis in background pages, Chrome service workers use self
const globalContext = typeof globalThis !== 'undefined' ? globalThis : 
                      typeof self !== 'undefined' ? self : {};
globalContext.testNotification = testNotification;

// Run cleanup weekly
chrome.alarms.create('cleanup', {
	periodInMinutes: 10080 // Once per week
});

chrome.alarms.onAlarm.addListener((alarm) => {
	if (alarm.name === 'cleanup') {
		cleanupOldAssignments();
	}
});
