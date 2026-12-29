import { createContext, useContext, useEffect, useMemo, useReducer, type ReactNode } from "react";
import { cartReducer, parseStoredCart, summarize, type CartSummary } from "./cartState";
import type { CartLine } from "./types";

export const CART_STORAGE_KEY = "amrut-cart-v1";

interface CartValue {
  lines: CartLine[];
  summary: CartSummary;
  add: (line: CartLine) => void;
  setQuantity: (variantId: string, quantity: number) => void;
  remove: (variantId: string) => void;
  clear: () => void;
}

const CartContext = createContext<CartValue | null>(null);

function readStoredCart(): CartLine[] {
  try {
    return parseStoredCart(window.localStorage.getItem(CART_STORAGE_KEY));
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, dispatch] = useReducer(cartReducer, undefined, readStoredCart);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(lines));
    } catch {
      // Storage can be full or disabled. The cart still works for this visit.
    }
  }, [lines]);

  const value = useMemo<CartValue>(
    () => ({
      lines,
      summary: summarize(lines),
      add: (line) => dispatch({ type: "add", line }),
      setQuantity: (variantId, quantity) => dispatch({ type: "set", variantId, quantity }),
      remove: (variantId) => dispatch({ type: "remove", variantId }),
      clear: () => dispatch({ type: "clear" }),
    }),
    [lines],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartValue {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside CartProvider");
  return context;
}
