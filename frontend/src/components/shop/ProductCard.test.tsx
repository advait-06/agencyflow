import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ProductCard } from "./ProductCard";
import { PRODUCTS, expectNoMoneyTotals } from "@/test/apiMock";

function renderCard(product = PRODUCTS[0]) {
  return render(
    <MemoryRouter>
      <ProductCard product={product} />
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
    expect(screen.getByRole("link", { name: /Sunflower Oil/ })).toHaveAttribute("href", "/products/p-1");
  });

  it("flags out-of-stock products", () => {
    renderCard({ ...PRODUCTS[0], is_available: false });
    expect(screen.getByText("Out of stock")).toBeInTheDocument();
  });

  it("shows a placeholder when there is no photo", () => {
    renderCard();
    expect(screen.getByRole("img", { name: /no photo available/i })).toBeInTheDocument();
  });
});
