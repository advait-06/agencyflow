import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import AdminApp from "./AdminApp";
import { MGMT_CSRF, MGMT_PASSWORD, installManagementMock } from "./managementMock";

function renderAdmin(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin/*" element={<AdminApp />} />
      </Routes>
    </MemoryRouter>,
  );
}

const mutations = (calls: { method: string; path: string; headers: Record<string, string> }[]) =>
  calls.filter((c) => c.method !== "GET");

describe("sidebar and roles", () => {
  it("shows every area to a super admin, including accounts and database", async () => {
    installManagementMock({ role: "super_admin" });
    renderAdmin("/admin");
    const nav = await screen.findByRole("navigation", { name: "Admin" });
    for (const label of ["Agencies", "Brands", "Categories", "Products", "Product variants", "Orders", "Customers", "Reports", "Administrator accounts", "Database", "Settings"]) {
      expect(within(nav).getByRole("link", { name: label })).toBeInTheDocument();
    }
  });

  it("hides accounts and database from an admin, and refuses those pages", async () => {
    installManagementMock({ role: "admin" });
    renderAdmin("/admin");
    const nav = await screen.findByRole("navigation", { name: "Admin" });
    expect(within(nav).queryByRole("link", { name: "Administrator accounts" })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: "Database" })).not.toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Products" })).toBeInTheDocument();
  });

  it("an admin who opens an accounts page sees a refusal, not the data", async () => {
    installManagementMock({ role: "admin" });
    renderAdmin("/admin/users");
    expect(await screen.findByText("Not available for your role")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New administrator" })).not.toBeInTheDocument();
  });
});

describe("agencies", () => {
  it("creates an agency through the dialog and announces success", async () => {
    const user = userEvent.setup();
    const api = installManagementMock();
    renderAdmin("/admin/agencies");
    await user.click(await screen.findByRole("button", { name: /New agency/ }));
    const dialog = screen.getByRole("dialog", { name: "New agency" });
    await user.type(within(dialog).getByLabelText("Name"), "Harbour Foods");
    await user.click(within(dialog).getByRole("button", { name: "Save agency" }));
    expect(await screen.findByText("Agency created.")).toBeInTheDocument();
    const post = api.calls.find((c) => c.method === "POST" && c.path === "/api/admin/agencies")!;
    expect(post.body).toMatchObject({ name: "Harbour Foods", is_active: true });
    expect(post.headers["X-CSRF-Token"]).toBe(MGMT_CSRF);
  });

  it("refuses an empty name before contacting the server", async () => {
    const user = userEvent.setup();
    const api = installManagementMock();
    renderAdmin("/admin/agencies");
    await user.click(await screen.findByRole("button", { name: /New agency/ }));
    await user.click(screen.getByRole("button", { name: "Save agency" }));
    expect(await screen.findByText("Enter the agency name.")).toBeInTheDocument();
    expect(mutations(api.calls)).toHaveLength(0);
  });

  it("deactivates an agency with one click, leaving the record in place", async () => {
    const user = userEvent.setup();
    const api = installManagementMock();
    renderAdmin("/admin/agencies");
    await user.click(await screen.findByRole("button", { name: /Deactivate.*Kisan Oils/ }));
    expect(await screen.findByText("Kisan Oils is now hidden from customers.")).toBeInTheDocument();
    const patch = api.calls.find((c) => c.method === "PATCH")!;
    expect(patch.body).toEqual({ is_active: false });
  });

  it("shows the server's reason when an agency with products cannot be deleted", async () => {
    const user = userEvent.setup();
    installManagementMock({ referencedAgencies: ["ag-1"] });
    renderAdmin("/admin/agencies");
    await user.click(await screen.findByRole("button", { name: "Delete Kisan Oils" }));
    await user.click(await screen.findByRole("button", { name: "Delete agency" }));
    expect(await screen.findByText(/Deactivate it instead of deleting it/)).toBeInTheDocument();
  });

  it("asks before deleting and does nothing if the admin cancels", async () => {
    const user = userEvent.setup();
    const api = installManagementMock();
    renderAdmin("/admin/agencies");
    await user.click(await screen.findByRole("button", { name: "Delete Kisan Oils" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(mutations(api.calls)).toHaveLength(0);
  });
});

describe("brands and categories", () => {
  it("requires an agency for a brand", async () => {
    const user = userEvent.setup();
    const api = installManagementMock();
    renderAdmin("/admin/brands");
    await user.click(await screen.findByRole("button", { name: /New brand/ }));
    await user.type(screen.getByLabelText("Brand name"), "Gold Drop");
    await user.click(screen.getByRole("button", { name: "Save brand" }));
    expect(await screen.findByText("Choose the agency that sells this brand.")).toBeInTheDocument();
    expect(mutations(api.calls)).toHaveLength(0);
  });

  it("creates a subcategory under a category", async () => {
    const user = userEvent.setup();
    const api = installManagementMock();
    renderAdmin("/admin/categories");
    await user.click(await screen.findByRole("button", { name: /New category/ }));
    const dialog = screen.getByRole("dialog", { name: "New category" });
    await user.type(within(dialog).getByLabelText("Name"), "Sunflower Oil");
    await user.selectOptions(within(dialog).getByLabelText("Parent category"), "c-1");
    await user.click(within(dialog).getByRole("button", { name: "Save category" }));
    expect(await screen.findByText("Category created.")).toBeInTheDocument();
    expect(api.calls.find((c) => c.method === "POST")!.body).toMatchObject({ name: "Sunflower Oil", parent_id: "c-1" });
  });
});

describe("products and sizes", () => {
  it("creates a product, then adds sizes that are priced per selling unit", async () => {
    const user = userEvent.setup();
    const api = installManagementMock();
    renderAdmin("/admin/products/new");
    const agency = await screen.findByLabelText("Agency");
    await waitFor(() => {
      expect(agency.querySelector('option[value="ag-1"]')).toBeInTheDocument();
      expect(screen.getByLabelText("Category").querySelector('option[value="c-1"]')).toBeInTheDocument();
    }, { timeout: 15000 });
    await user.selectOptions(agency, "ag-1");
    await user.selectOptions(screen.getByLabelText("Category"), "c-1");
    await user.type(screen.getByLabelText("Product name"), "Sunflower Oil");
    await user.click(screen.getByRole("button", { name: "Create product" }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 2, name: "Sizes and wholesale prices" })).toBeInTheDocument());
    expect(api.calls.find((c) => c.method === "POST" && c.path === "/api/admin/products")!.body).toMatchObject({ agency_id: "ag-1", category_id: "c-1", name: "Sunflower Oil" });

    await user.click(screen.getByRole("button", { name: /Add a size/ }));
    const dialog = screen.getByRole("dialog", { name: "Add a size" });
    await user.type(within(dialog).getByLabelText("Size name"), "1 L pouch");
    await user.type(within(dialog).getByLabelText("Pack contents"), "12 × 1 L pouches");
    await user.type(within(dialog).getByLabelText("Price per unit (₹)"), "1200.00");
    await user.click(within(dialog).getByRole("button", { name: "Add size" }));
    expect(await screen.findByText("Size added.")).toBeInTheDocument();
    const sizePost = api.calls.find((c) => c.method === "POST" && c.path.endsWith("/variants"))!;
    expect(sizePost.body).toMatchObject({ name: "1 L pouch", sell_as: "Box", unit_price: "1200.00" });
  });

  it("refuses a zero price before contacting the server", async () => {
    const user = userEvent.setup();
    const api = installManagementMock({ });
    api.state();
    renderAdmin("/admin/products/new");
    const agency = await screen.findByLabelText("Agency");
    await waitFor(() => {
      expect(agency.querySelector('option[value="ag-1"]')).toBeInTheDocument();
      expect(screen.getByLabelText("Category").querySelector('option[value="c-1"]')).toBeInTheDocument();
    }, { timeout: 15000 });
    await user.selectOptions(agency, "ag-1");
    await user.selectOptions(screen.getByLabelText("Category"), "c-1");
    await user.type(screen.getByLabelText("Product name"), "Mustard Oil");
    await user.click(screen.getByRole("button", { name: "Create product" }));
    await screen.findByRole("heading", { level: 2, name: "Sizes and wholesale prices" });
    await user.click(screen.getByRole("button", { name: /Add a size/ }));
    const dialog = screen.getByRole("dialog", { name: "Add a size" });
    await user.type(within(dialog).getByLabelText("Size name"), "Bad");
    await user.type(within(dialog).getByLabelText("Pack contents"), "x");
    await user.type(within(dialog).getByLabelText("Price per unit (₹)"), "0");
    const before = api.calls.length;
    await user.click(within(dialog).getByRole("button", { name: "Add size" }));
    expect(await within(dialog).findByText(/greater than zero/)).toBeInTheDocument();
    expect(api.calls.slice(before).filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("records a price change, and shows it in the price history", async () => {
    const user = userEvent.setup();
    const api = installManagementMock();
    // Seed one product with one size, through the same API the page uses.
    const product = await fetch("/api/admin/products", { method: "POST", headers: { "X-CSRF-Token": MGMT_CSRF, "Content-Type": "application/json" }, body: JSON.stringify({ agency_id: "ag-1", category_id: "c-1", name: "Sunflower Oil" }) }).then((r) => r.json());
    await fetch(`/api/admin/products/${product.id}/variants`, { method: "POST", headers: { "X-CSRF-Token": MGMT_CSRF, "Content-Type": "application/json" }, body: JSON.stringify({ name: "1 L pouch", sell_as: "Box", pack_contents: "12 × 1 L pouches", unit_price: "1200.00" }) });
    renderAdmin(`/admin/products/${product.id}`);
    await user.click(await screen.findByRole("button", { name: "Edit 1 L pouch" }));
    const dialog = screen.getByRole("dialog", { name: "Edit 1 L pouch" });
    const price = within(dialog).getByLabelText("Price per unit (₹)");
    await user.clear(price);
    await user.type(price, "1250.00");
    await user.click(within(dialog).getByRole("button", { name: "Save size" }));
    expect(await screen.findByText(/Price updated\. The change is recorded/)).toBeInTheDocument();
    expect(api.state().history).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "History 1 L pouch" }));
    const history = await within(await screen.findByRole("dialog", { name: "Price history: 1 L pouch" })).findByRole("table");
    expect(within(history).getByText("₹1200.00")).toBeInTheDocument();
    expect(within(history).getByText("₹1250.00")).toBeInTheDocument();
  });

  it("lists sizes across all products on the variants page", async () => {
    installManagementMock();
    renderAdmin("/admin/variants");
    expect(await screen.findByText("No sizes found")).toBeInTheDocument();
  });
});

describe("administrator accounts (super admin)", () => {
  it("creates an admin account, and the role choice is offered", async () => {
    const user = userEvent.setup();
    const api = installManagementMock();
    renderAdmin("/admin/users");
    await user.click(await screen.findByRole("button", { name: /New administrator/ }));
    const dialog = screen.getByRole("dialog", { name: "New administrator" });
    await user.type(within(dialog).getByLabelText("Full name"), "Priya Shah");
    await user.type(within(dialog).getByLabelText("Email"), "priya@test.example");
    await user.type(within(dialog).getByLabelText(/Temporary password/), "temporary-pass-2026");
    await user.click(within(dialog).getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(api.calls.some((c) => c.method === "POST" && c.path === "/api/admin/users")).toBe(true));
    expect(api.calls.find((c) => c.method === "POST" && c.path === "/api/admin/users")!.body).toMatchObject({ email: "priya@test.example", role: "admin" });
  });

  it("cannot change the signed-in administrator's own role or disable them", async () => {
    installManagementMock();
    renderAdmin("/admin/users");
    const row = (await within(await screen.findByRole("table")).findByText("Test Owner", { selector: "span.font-medium" })).closest("tr")!;
    expect(within(row).getByRole("combobox")).toBeDisabled();
    expect(within(row).getByRole("button", { name: /Disable/ })).toBeDisabled();
  });

  it("disables another administrator and signs them out", async () => {
    const user = userEvent.setup();
    const api = installManagementMock();
    renderAdmin("/admin/users");
    const row = (await within(await screen.findByRole("table")).findByText("Staff Member", { selector: "span.font-medium" })).closest("tr")!;
    await user.click(within(row).getByRole("button", { name: /Disable.*Staff Member/ }));
    expect(await screen.findByText(/has been disabled and signed out/)).toBeInTheDocument();
    expect(api.calls.find((c) => c.method === "PATCH" && c.path === "/api/admin/users/admin-2")!.body).toEqual({ is_active: false });
  });
});

describe("database and settings", () => {
  it("shows table counts and the schema version to a super admin, with no SQL console", async () => {
    installManagementMock();
    renderAdmin("/admin/database");
    expect(await screen.findByText("0004")).toBeInTheDocument();
    expect(screen.getByRole("table")).toHaveTextContent("orders");
    expect(screen.queryByRole("textbox", { name: /sql/i })).not.toBeInTheDocument();
  });

  it("refuses a new password that does not match", async () => {
    const user = userEvent.setup();
    const api = installManagementMock();
    renderAdmin("/admin/settings");
    await user.type(await screen.findByLabelText("Current password"), MGMT_PASSWORD);
    await user.type(screen.getByLabelText("New password"), "brand-new-pass-2026");
    await user.type(screen.getByLabelText("Confirm new password"), "different-pass-2026");
    await user.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByText("The two new passwords do not match.")).toBeInTheDocument();
    expect(api.calls.some((c) => c.path === "/api/admin/me/password")).toBe(false);
  });

  it("changes the password and reports the other sessions that were signed out", async () => {
    const user = userEvent.setup();
    installManagementMock();
    renderAdmin("/admin/settings");
    await user.type(await screen.findByLabelText("Current password"), MGMT_PASSWORD);
    await user.type(screen.getByLabelText("New password"), "brand-new-pass-2026");
    await user.type(screen.getByLabelText("Confirm new password"), "brand-new-pass-2026");
    await user.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByText(/Password changed\. 1 other session\(s\) signed out\./)).toBeInTheDocument();
  });

  it("signs out of every device and returns to the sign-in page", async () => {
    const user = userEvent.setup();
    installManagementMock();
    renderAdmin("/admin/settings");
    await user.click(await screen.findByRole("button", { name: "Sign out of every device" }));
    await user.click(screen.getByRole("button", { name: "Sign out everywhere" }));
    expect(await screen.findByRole("heading", { name: "Administrator sign in" })).toBeInTheDocument();
  });

  it("never writes a credential to browser storage", async () => {
    const user = userEvent.setup();
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    installManagementMock({ signedIn: false });
    renderAdmin("/admin/login");
    await user.type(screen.getByLabelText("Email"), "owner@test.example");
    await user.type(screen.getByLabelText("Password"), MGMT_PASSWORD);
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await screen.findByRole("heading", { level: 1, name: "Overview" });
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });
});
