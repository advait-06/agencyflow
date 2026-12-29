import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import AdminApp from "./AdminApp";
import App from "@/App";
import { ADMIN_EMAIL, ADMIN_PASSWORD, expectAdminCall, installAdminMock, signedInAdmin } from "./testMock";

function renderAdmin(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin/*" element={<AdminApp />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("admin sign-in", () => {
  it("rejects a wrong password with a clear message", async () => {
    const user = userEvent.setup();
    installAdminMock();
    renderAdmin("/admin/login");
    await user.type(screen.getByLabelText("Email"), ADMIN_EMAIL);
    await user.type(screen.getByLabelText("Password"), "wrong");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Email or password is incorrect")).toBeInTheDocument();
  });

  it("signs in and opens the overview, with no token kept in browser storage", async () => {
    const user = userEvent.setup();
    installAdminMock();
    renderAdmin("/admin/login");
    await user.type(screen.getByLabelText("Email"), ADMIN_EMAIL);
    await user.type(screen.getByLabelText("Password"), ADMIN_PASSWORD);
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Overview" })).toBeInTheDocument();
    expect(window.sessionStorage.length).toBe(0);
    expect(window.localStorage.getItem("amrut-admin-token")).toBeNull();
  });

  it("sends visitors without a session to the sign-in page", async () => {
    installAdminMock();
    renderAdmin("/admin/orders");
    expect(await screen.findByRole("heading", { name: "Administrator sign in" })).toBeInTheDocument();
  });

  it("ends the session and asks to sign in again when the server says it has expired", async () => {
    installAdminMock({ sessionEnded: true });
    signedInAdmin();
    renderAdmin("/admin");
    expect(await screen.findByText("Your session has ended. Please sign in again.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Administrator sign in" })).toBeInTheDocument();
  });

  it("is loaded from the main app at /admin, so the storefront stays separate", async () => {
    installAdminMock();
    render(
      <MemoryRouter initialEntries={["/admin/login"]}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { name: "Administrator sign in" })).toBeInTheDocument();
  });
});

describe("admin overview and alerts", () => {
  it("shows order counts, internal sales value and recent orders", async () => {
    installAdminMock();
    signedInAdmin();
    renderAdmin("/admin");
    expect(await screen.findByRole("heading", { level: 1, name: "Overview" })).toBeInTheDocument();
    const pendingCard = screen.getByText("Pending", { selector: "p" }).parentElement!;
    expect(within(pendingCard).getByText("1")).toBeInTheDocument();
    expect(screen.getByText("Active sales value").closest("div")!.textContent).toContain("₹14,250.00");
    expect(screen.getByText(/Admin only\. Excludes cancelled orders/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View pending orders" })).toHaveAttribute("href", "/admin/orders?status=pending");
    expect(screen.getByRole("link", { name: /ORD-000101 · Sharma General Stores/ })).toBeInTheDocument();
  });

  it("counts unread alerts and marks them read", async () => {
    const user = userEvent.setup();
    const api = installAdminMock();
    signedInAdmin();
    renderAdmin("/admin");
    const bell = await screen.findByRole("button", { name: "Notifications, 1 unread" });
    await user.click(bell);
    expect(await screen.findByRole("link", { name: "New order ORD-000101" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mark all read" }));
    await waitFor(() => expectAdminCall(api.calls, "POST", "/api/admin/notifications/read-all"));
    expect(await screen.findByRole("button", { name: "Notifications, 0 unread" })).toBeInTheDocument();
  });
});

describe("orders", () => {
  it("lists orders with internal values and filters by status and search", async () => {
    const user = userEvent.setup();
    const api = installAdminMock();
    signedInAdmin();
    renderAdmin("/admin/orders");
    expect(await screen.findByRole("link", { name: "ORD-000102" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "₹10,500.00" })).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Status"), "cancelled");
    await waitFor(() => expect(api.calls.some((c) => c.path === "/api/admin/orders" && c.query.status === "cancelled")).toBe(true));
    expect(await screen.findByRole("link", { name: "ORD-000103" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "ORD-000102" })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Status"), "");
    await user.type(screen.getByRole("searchbox", { name: "Search" }), "gupta");
    await user.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(api.calls.some((c) => c.path === "/api/admin/orders" && c.query.q === "gupta")).toBe(true));
  });

  it("shows the order's items, internal values and history, and offers the next valid steps only", async () => {
    installAdminMock();
    signedInAdmin();
    renderAdmin("/admin/orders/o-1");
    expect(await screen.findByRole("heading", { level: 1, name: "ORD-000101" })).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(within(table).getByText("₹2,400.00")).toBeInTheDocument();
    expect(within(table).getByText("2 Boxes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm order" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel order" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark dispatched" })).not.toBeInTheDocument();
    expect(screen.getByText("Order placed")).toBeInTheDocument();
  });

  it("confirms an order, records the note, and moves on to the next step", async () => {
    const user = userEvent.setup();
    const api = installAdminMock();
    signedInAdmin();
    renderAdmin("/admin/orders/o-1");
    await user.type(await screen.findByLabelText("Note for this change (optional)"), "Confirmed by phone");
    await user.click(screen.getByRole("button", { name: "Confirm order" }));

    const patch = await waitFor(() => expectAdminCall(api.calls, "PATCH", "/api/admin/orders/o-1/status"));
    expect(patch.body).toEqual({ status: "confirmed", note: "Confirmed by phone" });
    expect(await screen.findByText("ORD-000101 is now confirmed.")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Mark dispatched" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm order" })).not.toBeInTheDocument();
    expect(screen.getByText("Confirmed by phone")).toBeInTheDocument();
  });

  it("asks before cancelling and does nothing if the admin declines", async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const api = installAdminMock();
    signedInAdmin();
    renderAdmin("/admin/orders/o-1");
    await user.click(await screen.findByRole("button", { name: "Cancel order" }));
    expect(confirm).toHaveBeenCalled();
    expect(api.calls.some((c) => c.method === "PATCH")).toBe(false);
  });

  it("shows the server's reason when a change is refused", async () => {
    const user = userEvent.setup();
    installAdminMock({ statusError: "The order is already confirmed" });
    signedInAdmin();
    renderAdmin("/admin/orders/o-1");
    await user.click(await screen.findByRole("button", { name: "Confirm order" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The order is already confirmed");
  });

  it("shows no actions on a finished order", async () => {
    installAdminMock();
    signedInAdmin();
    renderAdmin("/admin/orders/o-3");
    expect(await screen.findByText(/final state/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cancel order|Confirm order/ })).not.toBeInTheDocument();
  });

  it("offers a WhatsApp message to the shop", async () => {
    installAdminMock();
    signedInAdmin();
    renderAdmin("/admin/orders/o-1");
    const link = await screen.findByRole("link", { name: /Message shop on WhatsApp/ });
    expect(link.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
  });
});

describe("customers", () => {
  it("shows one row per mobile number with totals that exclude cancelled orders", async () => {
    installAdminMock();
    signedInAdmin();
    renderAdmin("/admin/customers");
    const row = (await screen.findByRole("link", { name: "Sharma General Stores" })).closest("tr")!;
    expect(within(row).getByText("9876543210")).toBeInTheDocument();
    expect(within(row).getByText("3")).toBeInTheDocument(); // units: the cancelled order's 4 units are excluded
    expect(within(row).getByText("₹3,750.00")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Sharma|Gupta/ })).toHaveLength(2);
  });

  it("shows cumulative purchases by product and size, and every order", async () => {
    installAdminMock();
    signedInAdmin();
    renderAdmin("/admin/customers/9876543210");
    expect(await screen.findByRole("heading", { level: 1, name: "Sharma General Stores" })).toBeInTheDocument();
    const section = screen.getByRole("region", { name: "Cumulative purchases" });
    const pouch = within(section).getByText("1 L pouch").closest("tr")!;
    expect(within(pouch).getByText("2 Boxes")).toBeInTheDocument();
    expect(within(pouch).getByText("1 order")).toBeInTheDocument();
    const bottle = within(section).getByText("1 L bottle").closest("tr")!;
    expect(within(bottle).getByText("1 Box")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /ORD-000103/ })).toBeInTheDocument(); // name includes the date
  });
});

it("edits the invoice independently and can still print an unpriced slip", async () => {
  installAdminMock();
  signedInAdmin();
  const user = userEvent.setup();
  renderAdmin("/admin/orders/o-1");
  await user.click(await screen.findByRole("button",{name:"Edit invoice"}));
  const slip = document.querySelector(".invoice-preview")!;
  expect(slip).toHaveTextContent("3938.00");
  await user.selectOptions(screen.getByLabelText("Rounding"),"exact");
  expect(slip).toHaveTextContent("3937.50");
  const qty = screen.getAllByLabelText("Quantity")[0];
  const rate = screen.getAllByLabelText("Rate (₹)")[0];
  await user.clear(qty);
  expect(screen.getByRole("button",{name:"Generate & save bill"})).toBeDisabled();
  await user.type(qty,"3");
  await user.clear(rate);
  await user.type(rate,"100");
  await user.type(screen.getByLabelText("Slip note"),"Deliver before noon");
  expect(slip).toHaveTextContent("Deliver before noon");
  expect(slip).toHaveTextContent("1732.50");
  await user.click(screen.getByRole("button",{name:"Save draft"}));
  expect(await screen.findByText("Draft saved for this order.")).toBeInTheDocument();
  await user.click(screen.getByRole("checkbox", { name: /Include prices/ }));
  expect(slip).toHaveTextContent("Packing slip");
  expect(slip).not.toHaveTextContent("1732.50");
  expect(slip).not.toHaveTextContent("IFSC");
  const print = vi.spyOn(window,"print").mockImplementation(()=>{});
  await user.click(screen.getByRole("button",{name:"Print or save PDF"}));
  expect(print).toHaveBeenCalledOnce();
});
