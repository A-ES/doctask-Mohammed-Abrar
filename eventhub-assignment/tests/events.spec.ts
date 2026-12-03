import { test, expect, Page } from '@playwright/test';

/**
 * ============================================================================
 * Configuration & Credentials Setup
 * ============================================================================
 */
const BASE_URL = 'https://eventhub.rahulshettyacademy.com';

// Credentials placeholder - replace with your actual account credentials or pass via environment variables
const CREDENTIALS = {
  email: process.env.EVENTHUB_EMAIL || 'user@example.com',
  password: process.env.EVENTHUB_PASSWORD || 'Password123!',
};

/**
 * ============================================================================
 * Mock Response Objects
 * ============================================================================
 * These represent the simulated backend API responses for GET /api/events.
 * We use them with Playwright's network routing (page.route) to test how the UI
 * behaves under different data counts without relying on backend state.
 */

// SIX_EVENTS_RESPONSE — 6 event items in the data array, total = 6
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

// FOUR_EVENTS_RESPONSE — Same shape, but with only 4 event items in the data array, total = 4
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
 * Helper Function: loginAndGoToEvents
 * ============================================================================
 * Automates logging in with user credentials and landing on the /events page.
 *
 * Why register the route mock before calling this helper?
 * The mock intercepts any call to /api/events made during or immediately after
 * navigation, ensuring the events view receives the mocked response payload.
 */
async function loginAndGoToEvents(page: Page): Promise<void> {
  // Step A: Navigate to the login page of EventHub
  await page.goto(`${BASE_URL}/login`);

  // Step B: Fill the email input using locator fallback for resilient element selection
  const emailInput = page.locator('#email').or(page.getByPlaceholder(/email/i)).or(page.locator('input[type="email"]'));
  await emailInput.fill(CREDENTIALS.email);

  // Step C: Fill the password input
  const passwordInput = page.locator('#password').or(page.getByPlaceholder(/password/i)).or(page.locator('input[type="password"]'));
  await passwordInput.fill(CREDENTIALS.password);

  // Step D: Submit the login credentials
  const submitButton = page.locator('button[type="submit"]').or(page.getByRole('button', { name: /login|sign in/i }));
  await submitButton.click();

  // Step E: Wait for redirection or navigate directly to /events
  // Some apps redirect automatically to /events, but we guarantee destination by navigating to /events
  await page.waitForURL('**/events', { timeout: 10000 }).catch(async () => {
    await page.goto(`${BASE_URL}/events`);
  });
}

/**
 * ============================================================================
 * Test Suite: EventHub Mocking & Banner Visibility Verification
 * ============================================================================
 */
test.describe('EventHub Events API Mocking Tests', () => {

  /**
   * --------------------------------------------------------------------------
   * Test 1 — Banner IS visible when 6 events are returned
   * --------------------------------------------------------------------------
   */
  test('Banner IS visible when 6 events are returned', async ({ page }) => {
    // Step 1 — Set up the API mock before navigating
    // Intercept all HTTP requests matching **/api/events** using page.route()
    await page.route('**/api/events**', async (route) => {
      // In the handler, call route.fulfill() with:
      // - status: 200 (Success)
      // - contentType: 'application/json'
      // - body: stringified SIX_EVENTS_RESPONSE
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(SIX_EVENTS_RESPONSE),
      });
    });

    // Step 2 — Login and navigate to /events
    // The route mock is already active and will catch the events API call
    await loginAndGoToEvents(page);

    // Step 3 — Verify cards loaded from mock
    // Locate all event cards using the data-testid attribute
    const eventCards = page.locator('[data-testid="event-card"]');

    // Assert that the first card is visible on screen
    await expect(eventCards.first()).toBeVisible();

    // Assert that the total count of rendered event cards equals exactly 6
    await expect(eventCards).toHaveCount(6);

    // Step 4 — Verify banner is visible
    // Locate the banner using a case-insensitive text regex: /sandbox holds up to/i
    const banner = page.locator('text=/sandbox holds up to/i').or(page.getByText(/sandbox holds up to/i));

    // Assert the banner is visible
    await expect(banner).toBeVisible();

    // Assert the banner contains the expected text "9 bookings"
    await expect(banner).toContainText('9 bookings');
  });

  /**
   * --------------------------------------------------------------------------
   * Test 2 — Banner is NOT visible when 4 events are returned
   * --------------------------------------------------------------------------
   */
  test('Banner is NOT visible when 4 events are returned', async ({ page }) => {
    // Step 1 — Set up the API mock before navigating
    // Intercept all HTTP requests matching **/api/events** using page.route()
    // Fulfill with the FOUR_EVENTS_RESPONSE mock
    await page.route('**/api/events**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(FOUR_EVENTS_RESPONSE),
      });
    });

    // Step 2 — Login and navigate
    // Call the same helper function to log in and reach the /events view
    await loginAndGoToEvents(page);

    // Step 3 — Verify cards loaded from mock
    // Locate all event cards using data-testid="event-card"
    const eventCards = page.locator('[data-testid="event-card"]');

    // Assert that the first card is visible
    await expect(eventCards.first()).toBeVisible();

    // Assert that the card count equals exactly 4
    await expect(eventCards).toHaveCount(4);

    // Step 4 — Verify banner is hidden
    // Locate the banner the same way as Test 1 using the case-insensitive regex
    const banner = page.locator('text=/sandbox holds up to/i').or(page.getByText(/sandbox holds up to/i));

    // Assert that the banner is NOT visible in the DOM or hidden
    await expect(banner).not.toBeVisible();
  });

});
