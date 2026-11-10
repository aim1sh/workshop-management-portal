import { test, expect } from "@playwright/test"

test("dashboard renders and every navigation route resolves", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(e.message))
  await page.goto("/")
  await expect(
    page.getByRole("heading", { name: "Good morning, Hassan" }),
  ).toBeVisible()
  await expect(page.getByText("WORKSHOP AT A GLANCE", { exact: true })).toBeVisible()
  const links = await page
    .locator(".sidebar nav a")
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("href")!))
  for (const href of links) {
    await page.goto(href)
    await expect(page.locator("main")).toBeVisible()
    await expect(page.getByText("Page not found")).toHaveCount(0)
  }
  expect(errors).toEqual([])
})

test("booking form validates and creates a pending booking, not a work order", async ({
  page,
}) => {
  await page.goto("/")
  await page.getByRole("button", { name: "New Booking", exact: true }).click()
  await page
    .getByRole("button", { name: "Create booking", exact: true })
    .click()
  await expect(page.getByRole("dialog")).toBeVisible()
  await page
    .getByLabel("Customer name", { exact: true })
    .fill("Kamran Siddiqui")
  await page.getByLabel("Phone number", { exact: true }).fill("03001234567")
  await page.getByLabel("Vehicle", { exact: true }).fill("Toyota Yaris")
  await page.getByLabel("Registration", { exact: true }).fill("LEZ-1234")
  await page
    .getByRole("button", { name: "Create booking", exact: true })
    .click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await page
    .locator("nav")
    .getByRole("link", { name: /Bookings/ })
    .click()
  const row = page.getByRole("row").filter({ hasText: "Kamran Siddiqui" })
  await expect(row).toContainText("Pending")
  await row.click()
  await page.getByRole("button", { name: "Accept request" }).click()
  await expect(page.getByRole("dialog").locator(".badge")).toHaveText(
    "Confirmed",
  )
})

test("conflict keeps entered form values", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "New Booking", exact: true }).click()
  await page.getByLabel("Customer name").fill("Kamran Siddiqui")
  await page.getByLabel("Phone number").fill("03001234567")
  await page.getByLabel("Vehicle", { exact: true }).fill("Toyota Yaris")
  await page.getByLabel("Registration").fill("LEZ-1234")
  await page.getByLabel("Time · 09:00–18:00").fill("09:00")
  await page.getByRole("button", { name: "Create booking" }).click()
  await expect(page.getByRole("status")).toContainText("Scheduling conflict")
  await expect(page.getByLabel("Customer name")).toHaveValue("Kamran Siddiqui")
})

test("unapproved work cannot proceed and foreign record IDs are unavailable", async ({
  page,
}) => {
  await page.goto("/work-orders/WO-2038")
  await expect(
    page.getByRole("button", { name: "Ready to Start" }),
  ).toBeDisabled()
  await expect(
    page.getByText("Customer authorization is required.", { exact: false }),
  ).toBeVisible()
  await page.goto("/work-orders/OTHER-WORKSHOP-ID")
  await expect(
    page.getByRole("heading", { name: "Work order unavailable" }),
  ).toBeVisible()
})

test("directory search, filter and sort work", async ({ page }) => {
  await page.goto("/parts")
  await page.getByLabel("Filter by status").selectOption("Low Stock")
  await expect(page.locator("tbody tr")).toHaveCount(2)
  await page.getByLabel("Search records").fill("Toyota")
  await expect(page.locator("tbody tr")).toHaveCount(1)
  await page.getByRole("button", { name: "Part", exact: true }).click()
  await expect(page.locator("tbody")).toContainText("Toyota oil filter")
})

test("financial actions do not claim payment or customer approval", async ({
  page,
}) => {
  await page.goto("/invoices")
  await page.getByRole("button", { name: "INV-3022", exact: true }).click()
  await expect(page.getByRole("dialog")).toContainText(
    "No protected transaction can be completed",
  )
  await expect(
    page.getByRole("button", { name: /Pay now|Record payment/ }),
  ).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
})

test("work-order notes and checklists use the shared job record", async ({
  page,
}) => {
  await page.goto("/work-orders/WO-2041")
  await page
    .getByPlaceholder("Internal notes are never shared with the customer.")
    .fill("Inspect the oil leak before repair.")
  await page.getByRole("button", { name: "Inspection", exact: true }).click()
  await page.getByRole("checkbox", { name: "Engine oil level" }).check()
  await page
    .getByLabel("Engine oil level condition")
    .selectOption("Needs Attention")
  await page
    .locator("nav")
    .getByRole("link", { name: "Work Orders", exact: true })
    .click()
  await page.getByRole("link", { name: "WO-2041", exact: true }).click()
  await expect(
    page.getByPlaceholder("Internal notes are never shared with the customer."),
  ).toHaveValue("Inspect the oil leak before repair.")
  await page.getByRole("button", { name: "Inspection", exact: true }).click()
  await expect(
    page.getByRole("checkbox", { name: "Engine oil level" }),
  ).toBeChecked()
  await expect(page.getByLabel("Engine oil level condition")).toHaveValue(
    "Needs Attention",
  )
  await page.getByRole("button", { name: "Completion", exact: true }).click()
  await expect(
    page.getByRole("checkbox", { name: "Work performed verified" }),
  ).not.toBeChecked()
})

test("mobile navigation works without page overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/")
  await expect(
    page.getByRole("heading", { name: "Good morning, Hassan" }),
  ).toBeVisible()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true)
  await page.getByRole("button", { name: "Open navigation" }).click()
  await page
    .locator("nav")
    .getByRole("link", { name: "Customers", exact: true })
    .click()
  await expect(
    page.getByRole("heading", { name: "Customers", exact: true }),
  ).toBeVisible()
})

test("demo settings retain entered values across tabs and navigation", async ({
  page,
}) => {
  await page.goto("/settings")
  await page
    .getByLabel("Workshop name", { exact: true })
    .fill("AutoCare Gulberg")
  await page
    .getByRole("button", { name: "Business hours", exact: true })
    .click()
  await page
    .getByRole("button", { name: "Workshop profile", exact: true })
    .click()
  await expect(page.getByLabel("Workshop name", { exact: true })).toHaveValue(
    "AutoCare Gulberg",
  )
  await page
    .locator("nav")
    .getByRole("link", { name: "Overview", exact: true })
    .click()
  await page
    .locator(".sidebar-bottom")
    .getByRole("link", { name: "Settings", exact: true })
    .click()
  await expect(page.getByLabel("Workshop name", { exact: true })).toHaveValue(
    "AutoCare Gulberg",
  )
})
