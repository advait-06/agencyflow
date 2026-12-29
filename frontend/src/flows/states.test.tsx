import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import App from "@/App";
import { installApiMock } from "@/test/apiMock";

function renderApp(path = "/") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("loading, empty, error and not-found states", () => {
  it("shows a loading state first, then the agencies", async () => {
    installApiMock();
    renderApp("/");
    expect(screen.getAllByRole("status", { name: "Loading" }).length).toBeGreaterThan(0);
    expect(await within(await screen.findByRole("region", { name: "Shop by agency" })).findByRole("link", { name: /Kisan Oils/ })).toBeInTheDocument();
  });

  it("offers a retry when a section fails, and recovers", async () => {
    const user = userEvent.setup();
    installApiMock({ agencyFailures: 1 });
    renderApp("/");
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText(/trouble right now/i)).toBeInTheDocument();
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await within(await screen.findByRole("region", { name: "Shop by agency" })).findByRole("link", { name: /Kisan Oils/ })).toBeInTheDocument();
  });

  it("shows a helpful empty result for a search with no matches", async () => {
    installApiMock();
    renderApp("/products?q=zzz-no-such-product");
    expect(await screen.findByText("Nothing matched your search")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear search and filters" })).toBeInTheDocument();
  });

  it("explains an unknown agency instead of showing a blank page", async () => {
    installApiMock();
    renderApp("/agencies/does-not-exist");
    expect(await screen.findByRole("heading", { name: "Agency not found" })).toBeInTheDocument();
  });

  it("explains an unknown product", async () => {
    installApiMock();
    renderApp("/products/00000000-0000-0000-0000-000000000000");
    expect(await screen.findByRole("heading", { name: "Product not available" })).toBeInTheDocument();
  });

  it("shows an empty cart message with a way back to shopping", async () => {
    installApiMock();
    renderApp("/cart");
    expect(await screen.findByRole("heading", { name: "Your cart is empty" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse products" })).toHaveAttribute("href", "/products");
  });

  it("does not show the mobile cart bar on the cart or checkout pages", async () => {
    installApiMock();
    window.localStorage.setItem(
      "amrut-cart-v1",
      JSON.stringify([{ variantId: "v-1", productId: "p-1", productName: "Sunflower Oil", brandName: null, agencyId: "ag-1", agencyName: "Kisan Oils", agencySlug: "kisan-oils", variantName: "1 L pouch", sellAs: "Box", packContents: "x", unitPrice: "1200.00", imageUrl: null, quantity: 1 }]),
    );
    renderApp("/cart");
    await screen.findByRole("heading", { name: "Your cart" });
    expect(screen.queryByRole("link", { name: "View cart" })).not.toBeInTheDocument();
  });
});
