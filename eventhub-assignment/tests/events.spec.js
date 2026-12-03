// @ts-check
const { test, expect } = require('@playwright/test');

/**
 * ============================================================================
 * Configuration & Credentials Setup
 * ============================================================================
 */
const BASE_URL = 'https://eventhub.rahulshettyacademy.com';

// Credentials placeholder - update with your credentials or pass via environment variables
const CREDENTIALS = {
  email: process.env.EVENTHUB_EMAIL || 'user@example.com',
  password: process.env.EVENTHUB_PASSWORD || 'Password123!',
};

/**
 * ============================================================================
 * Mock Response Objects
 * ============================================================================
 */

// SIX_EVENTS_RESPONSE — JSON object with data array of 6 event objects and pagination (total: 6)
const SIX_EVENTS_RESPONSE = {
  data: [
    { id: 1, title: 'Tech Summit 2025', category: 'Conference', eventDate: '2025-06-01T10:00:00.000Z', venue: 'HICC', city: 'Hyderabad', price: '999', totalSeats: 200, availableSeats: 150, imageUrl: null, isStatic: false },
    { id: 2, title: 'Rock Night Live',  category: 'Concert',    eventDate: '2025-06-05T18:00:00.000Z', venue: 'Palace Grounds', city: 'Bangalore', price: '1500', totalSeats: 500, availableSeats: 300, imageUrl: null, isStatic: false },
    { id: 3, title: 'IPL Finals',       category: 'Sports',     eventDate: '2025-06-10T19:30:00.000Z', venue: 'Chinnaswamy', city: 'Bangalore', price: '2000', totalSeats: 800, availableSeats: 50, imageUrl: null, isStatic: false },
    { id: 4, title: 'UX Design Workshop', category: 'Workshop', eventDate: '2025-06-15T09:00:00.000Z', venue: 'WeWork', city: 'Mumbai', price: '500', totalSeats: 50, availableSeats: 20, imageUrl: null, isStatic: false },
    { id: 5, title: 'Lollapalooza India', category: 'Festival', eventDate: '2025-06-20T12:00:00.000Z', venue: 'Mahalaxmi Racecourse', city: 'Mumbai', price: '3000', totalSeats: 5000, availableSeats: 2000, imageUrl: null, isStatic: false },
    { id: 6, title: 'AI & ML Expo',    category: 'Conference',  eventDate: '2025-06-25T10:00:00.000Z', venue: 'Bangalore International Exhibition Centre', city: 'Bangalore', price: '750', totalSeats: 300, availableSeats: 180, imageUrl: null, isStatic: false },
  ],
  pagination: { page: 1, totalPages: 1, total: 6, limit: 12 },
};

// FOUR_EVENTS_RESPONSE — same shape but only 4 events in data (total: 4)
const FOUR_EVENTS_RESPONSE = {
  data: [
    { id: 1, title: 'Tech Summit 2025', category: 'Conference', eventDate: '2025-06-01T10:00:00.000Z', venue: 'HICC', city: 'Hyderabad', price: '999', totalSeats: 200, availableSeats: 150, imageUrl: null, isStatic: false },
    { id: 2, title: 'Rock Night Live',  category: 'Concert',    eventDate: '2025-06-05T18:00:00.000Z', venue: 'Palace Grounds', city: 'Bangalore', price: '1500', totalSeats: 500, availableSeats: 300, imageUrl: null, isStatic: false },
    { id: 3, title: 'IPL Finals',       category: 'Sports',     eventDate: '2025-06-10T19:30:00.000Z', venue: 'Chinnaswamy', city: 'Bangalore', price: '2000', totalSeats: 800, availableSeats: 50, imageUrl: null, isStatic: false },
    { id: 4, title: 'UX Design Workshop', category: 'Workshop', eventDate: '2025-06-15T09:00:00.000Z', venue: 'WeWork', city: 'Mumbai', price: '500', totalSeats: 50, availableSeats: 20, imageUrl: null, isStatic: false },
  ],
  pagination: { page: 1, totalPages: 1, total: 4, limit: 12 },
};

/**
 * ============================================================================
 * Helper Function: loginAndGoToEvents(page)
 * ============================================================================
 * Logs in with user credentials and navigates to /events
 */
async function loginAndGoToEvents(page) {
  // Step A: Navigate to login page
  await page.goto(`${BASE_URL}/login`);

  // Step B: Enter user email
  const emailInput = page.locator('#email').or(page.getByPlaceholder(/email/i)).or(page.locator('input[type="email"]'));
  await emailInput.fill(CREDENTIALS.email);

  // Step C: Enter user password
  const passwordInput = page.locator('#password').or(page.getByPlaceholder(/password/i)).or(page.locator('input[type="password"]'));
  await passwordInput.fill(CREDENTIALS.password);

  // Step D: Click login / submit button
  const submitButton = page.locator('button[type="submit"]').or(page.getByRole('button', { name: /login|sign in/i }));
  await submitButton.click();

  // Step E: Navigate to /events if not automatically redirected
  await page.waitForURL('**/events', { timeout: 10000 }).catch(async () => {
    await page.goto(`${BASE_URL}/events`);
  });
}

/**
 * ============================================================================
 * Test Suite
 * ============================================================================
 */
test.describe('EventHub Banner Visibility - API Mocking Tests', () => {

  /**
   * --------------------------------------------------------------------------
   * Test 1 — Banner IS visible when 6 events are returned
   * --------------------------------------------------------------------------
   */
  test('Banner IS visible when 6 events are returned', async ({ page }) => {
    // Step 1 — Set up the API mock before navigation
    // Intercept all requests matching **/api/events** using page.route()
    await page.route('**/api/events**', async (route) => {
      // In the handler, call route.fulfill() with status 200, content type application/json,
      // and body set to JSON.stringify(SIX_EVENTS_RESPONSE)
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(SIX_EVENTS_RESPONSE),
      });
    });

    // Step 2 — Login and navigate using helper
    await loginAndGoToEvents(page);

    // Step 3 — Verify cards loaded from mock
    // Get all event cards by data-testid="event-card"
    const eventCards = page.locator('[data-testid="event-card"]');

    // Assert first card is visible
    await expect(eventCards.first()).toBeVisible();

    // Assert card count equals exactly 6
    await expect(eventCards).toHaveCount(6);

    // Step 4 — Verify banner is visible
    // Locate the banner using a case-insensitive text regex: /sandbox holds up to/i
    const banner = page.locator('text=/sandbox holds up to/i').or(page.getByText(/sandbox holds up to/i));

    // Assert it is visible
    await expect(banner).toBeVisible();

    // Assert it contains text "9 bookings"
    await expect(banner).toContainText('9 bookings');
  });

  /**
   * --------------------------------------------------------------------------
   * Test 2 — Banner is NOT visible when 4 events are returned
   * --------------------------------------------------------------------------
   */
  test('Banner is NOT visible when 4 events are returned', async ({ page }) => {
    // Step 1 — Set up the API mock with FOUR_EVENTS_RESPONSE before navigation
    await page.route('**/api/events**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(FOUR_EVENTS_RESPONSE),
      });
    });

    // Step 2 — Login and navigate using helper
    await loginAndGoToEvents(page);

    // Step 3 — Verify cards loaded from mock
    const eventCards = page.locator('[data-testid="event-card"]');

    // Assert first card is visible
    await expect(eventCards.first()).toBeVisible();

    // Assert card count equals exactly 4
    await expect(eventCards).toHaveCount(4);

    // Step 4 — Verify banner is hidden
    // Locate the banner the same way as Test 1
    const banner = page.locator('text=/sandbox holds up to/i').or(page.getByText(/sandbox holds up to/i));

    // Assert it is not visible
    await expect(banner).not.toBeVisible();
  });

});

module.exports = {
  loginAndGoToEvents,
  SIX_EVENTS_RESPONSE,
  FOUR_EVENTS_RESPONSE,
};
