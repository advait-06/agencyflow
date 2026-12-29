import { CartProvider } from "@/lib/cart";
import userEvent from "@testing-library/user-event";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ProductCard } from "./ProductCard";
import { PRODUCTS, expectNoMoneyTotals } from "@/test/apiMock";

function renderCard(product = PRODUCTS[0]) {
  return render(
    <MemoryRouter>
      <CartProvider>
        <ProductCard product={product} />
      </CartProvider>
    </MemoryRouter>,
  );
}

describe("ProductCard", () => {
  it("shows the agency, brand and lowest individual unit price", () => {
    renderCard();
    expect(screen.getByText("Sold by Kisan Oils")).toBeInTheDocument();
    expect(screen.getByText("Kisan Gold")).toBeInTheDocument();
    expect(screen.getByText("₹1,200.00")).toBeInTheDocument();
    expect(screen.getByText(/per Box/)).toBeInTheDocument();
    expectNoMoneyTotals();
  });

  it("links to the product page", () => {
    renderCard();
    expect(screen.getByRole("link", { name: /Sunflower Oil/ })).toHaveAttribute(
      "href",
      "/products/p-1",
    );
  });

  it("flags out-of-stock products", () => {
    renderCard({ ...PRODUCTS[0], is_available: false });
    expect(screen.getByText("Out of stock")).toBeInTheDocument();
  });

  it("shows a placeholder when there is no photo", () => {
    renderCard();
    expect(
      screen.getByRole("img", { name: /no photo available/i }),
    ).toBeInTheDocument();
  });
});

it("keeps quick-add quantities separate for each wholesale pack", async () => {
  const user = userEvent.setup();
  renderCard();
  await user.click(screen.getByRole("button", { name: /Add Sunflower Oil/ }));
  await user.click(screen.getByRole("button", { name: /Add one/ }));
  expect(screen.getByRole("status")).toHaveTextContent("2");
  await user.selectOptions(screen.getByRole("combobox"), "v-2");
  expect(screen.getByText("₹2,100.00")).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: /Add Sunflower Oil/ }),
  ).toBeInTheDocument();
  await user.selectOptions(screen.getByRole("combobox"), "v-1");
  expect(screen.getByRole("status")).toHaveTextContent("2");
});
