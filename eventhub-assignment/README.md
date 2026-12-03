# EventHub Playwright Mocking Assignment

This project implements the automated tests for **Rahul Shetty Academy EventHub** using Playwright network interception and API mocking.

---

## 🎯 Assignment Goals
1. Intercept backend requests to `**/api/events**` using Playwright's `page.route()`.
2. Fulfill intercepted requests with custom mock data (`SIX_EVENTS_RESPONSE` and `FOUR_EVENTS_RESPONSE`).
3. Verify that the UI reflects the mocked data correctly (`[data-testid="event-card"]` count).
4. Assert dynamic banner behavior based on event capacity/thresholds (`/sandbox holds up to/i`).

---

## 📁 Directory Structure
```
eventhub-assignment/
├── package.json
├── playwright.config.ts
├── tests/
│   ├── events.spec.ts   # TypeScript implementation with detailed step-by-step comments
│   └── events.spec.js   # JavaScript implementation
└── README.md
```

---

## 🔑 Environment Variables & Credentials
Provide your EventHub login credentials via environment variables or directly inside the test constants:

```bash
export EVENTHUB_EMAIL="your_email@example.com"
export EVENTHUB_PASSWORD="your_password"
```

---

## 🚀 How to Run the Tests

From the `eventhub-assignment` directory:

```bash
# Install dependencies
npm install

# Run tests in headless mode
npx playwright test

# Run tests in headed browser mode
npx playwright test --headed

# Run in Playwright Interactive UI mode
npx playwright test --ui

# View HTML Test Report
npx playwright show-report
```

---

## 💡 Key Playwright Concepts Used

### 1. Network Interception with `page.route()`
```typescript
await page.route('**/api/events**', async (route) => {
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(MOCK_DATA),
  });
});
```
- **Crucial Rule**: The route handler must be declared **before** triggering the navigation/action that initiates the network request.

### 2. Element Assertions with `expect()`
- `expect(eventCards.first()).toBeVisible()`: Ensures mock data has rendered before checking counts.
- `expect(eventCards).toHaveCount(N)`: Asserts exact card count in the DOM.
- `expect(banner).toBeVisible()` / `expect(banner).not.toBeVisible()`: Asserts conditional visibility.
- `expect(banner).toContainText('9 bookings')`: Asserts substring match inside the banner.
