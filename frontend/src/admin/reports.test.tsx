import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import AdminApp from "./AdminApp";
import { installAdminMock, signedInAdmin } from "./testMock";

// Orders in the mock: ORD-000102 (Kisan, 5 units, 10,500.00, confirmed, 18th-20th range)
// ORD-000103 (cancelled) and ORD-000101 (today). Ranges below are chosen so results are stable.
const RANGE = "/admin/reports?from=2026-12-18&to=2026-12-20";

function renderReports(path = RANGE) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin/*" element={<AdminApp />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("reports summary", () => {
  it("shows value, orders, units and repeat customers for the chosen range, excluding cancelled orders", async () => {
    installAdminMock();
    signedInAdmin();
    renderReports();
    expect(await screen.findByRole("heading", { level: 1, name: "Reports" })).toBeInTheDocument();
    const value = await screen.findByText("Internal order value");
    expect(value.closest("div")!.parentElement!.textContent).toContain("₹10,500.00");
    expect(screen.getByText("Active orders").closest("div")!.textContent).toContain("1");
    expect(screen.getByText("Wholesale units").closest("div")!.textContent).toContain("5");
    expect(screen.getByText("Cancelled").closest("div")!.textContent).toContain("1");
    expect(screen.getByText("Repeat customers").closest("div")!.textContent).toContain("0.0%");
  });

  it("sends the chosen range to every report", async () => {
    const api = installAdminMock();
    signedInAdmin();
    renderReports();
    await screen.findByText("Internal order value");
    await waitFor(() => {
      const reportCalls = api.calls.filter((c) => c.path.startsWith("/api/admin/reports/"));
      expect(reportCalls.length).toBeGreaterThanOrEqual(6);
      expect(reportCalls.every((c) => c.query.date_from === "2026-12-18" && c.query.date_to === "2026-12-20")).toBe(true);
    });
  });

  it("changes the range from a preset button", async () => {
    const user = userEvent.setup();
    const api = installAdminMock();
    signedInAdmin();
    renderReports();
    await screen.findByText("Internal order value");
    await user.click(screen.getByRole("button", { name: "Last 7 days" }));
    await waitFor(() => {
      const last = api.calls.filter((c) => c.path === "/api/admin/reports/summary").at(-1)!;
      const days = (Date.parse(last.query.date_to) - Date.parse(last.query.date_from)) / 86400000;
      expect(days).toBe(6);
    });
    expect(screen.getByRole("button", { name: "Last 7 days" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("sales chart and tables", () => {
  it("draws one bar per day in the range, with the same figures in a table", async () => {
    installAdminMock();
    signedInAdmin();
    renderReports();
    await screen.findByText("Internal order value");
    const bars = await screen.findAllByTestId("bar");
    expect(bars).toHaveLength(3);
    const titles = bars.map((bar) => bar.querySelector("title")?.textContent ?? "");
    expect(titles[2]).toContain("12-20: 1 order, 5 units");
    expect(titles[0]).toContain("12-18: 0 orders, 0 units");
    expect(screen.getByRole("img", { name: /Internal order value per day/ })).toBeInTheDocument();
    expect(screen.getByText("Show as a table")).toBeInTheDocument();
  });

  it("ranks products and sizes by units", async () => {
    installAdminMock();
    signedInAdmin();
    renderReports();
    const products = (await screen.findByRole("heading", { name: "Most ordered products" })).parentElement!;
    expect(await within(products).findByText("Sunflower Oil")).toBeInTheDocument();
    expect(within(products).getByText(/Kisan Oils · Kisan Gold/)).toBeInTheDocument();
    expect(within(products).getByText("5 units")).toBeInTheDocument();
    const sizes = screen.getByRole("heading", { name: "Most ordered sizes" }).parentElement!;
    expect(await within(sizes).findByText("Sunflower Oil · 5 L jar")).toBeInTheDocument();
  });

  it("shows agency performance that adds up to the total", async () => {
    installAdminMock();
    signedInAdmin();
    renderReports();
    const section = (await screen.findByRole("heading", { name: "Agency performance" })).parentElement!;
    const row = (await within(section).findByText("Kisan Oils")).closest("tr")!;
    expect(within(row).getByText("₹10,500.00")).toBeInTheDocument();
    expect(within(row).getByText("100.0%")).toBeInTheDocument();
    expect(within(section).getByText("Total")).toBeInTheDocument();
  });

  it("lists customers by how often they order, without cancelled-only shops", async () => {
    installAdminMock();
    signedInAdmin();
    renderReports();
    const section = (await screen.findByRole("heading", { name: "Customer order frequency" })).parentElement!;
    expect(await within(section).findByRole("link", { name: "Gupta Traders" })).toBeInTheDocument();
    expect(within(section).queryByText("Sharma General Stores")).not.toBeInTheDocument();
  });
});

describe("reports states", () => {
  it("shows empty results for a period with no orders", async () => {
    installAdminMock();
    signedInAdmin();
    renderReports("/admin/reports?from=2025-01-01&to=2025-01-31");
    expect(await screen.findByText("Internal order value")).toBeInTheDocument();
    expect((await screen.findAllByText("No orders in this period")).length).toBeGreaterThan(0);
    expect(screen.getByText("Active orders").closest("div")!.textContent).toContain("0");
  });

  it("offers a retry when a report fails, then recovers", async () => {
    const user = userEvent.setup();
    installAdminMock({ reportsFailures: 1 });
    signedInAdmin();
    renderReports();
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText(/trouble right now/i)).toBeInTheDocument();
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Internal order value")).toBeInTheDocument();
  });

  it("is reachable from the admin navigation", async () => {
    installAdminMock();
    signedInAdmin();
    renderReports("/admin");
    const nav = await screen.findByRole("navigation", { name: "Admin" });
    expect(within(nav).getByRole("link", { name: "Reports" })).toHaveAttribute("href", "/admin/reports");
  });
});
