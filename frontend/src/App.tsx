import {Apply,SuperAdmin} from "@/pages/Onboarding"
import { lazy, Suspense } from "react";
import { Outlet, Route, Routes } from "react-router-dom";
import { CustomerSessionProvider, RequireCustomer } from "@/customer/session";
import RegisterPage from "@/customer/pages/RegisterPage";
import LoginPage from "@/customer/pages/LoginPage";
import AccountPage from "@/customer/pages/AccountPage";
import PasswordPage from "@/customer/pages/PasswordPage";
import OrdersPage from "@/customer/pages/OrdersPage";
import OrderPage from "@/customer/pages/OrderPage";
import { CartProvider } from "@/lib/cart";
import { StoreProvider } from "@/lib/store";
import Layout from "@/components/layout/Layout";
import HomePage from "@/pages/HomePage";
import AgencyPage from "@/pages/AgencyPage";
import CategoryPage from "@/pages/CategoryPage";
import ProductsPage from "@/pages/ProductsPage";
import ProductDetailPage from "@/pages/ProductDetailPage";
import CartPage from "@/pages/CartPage";
import CheckoutPage from "@/pages/CheckoutPage";
import OrderConfirmationPage from "@/pages/OrderConfirmationPage";
import NotFoundPage from "@/pages/NotFoundPage";

// The admin dashboard is split into its own bundle and loads only for /admin.
const AdminApp = lazy(() => import("@/admin/AdminApp"));

/** Providers and routes. Tests render this inside a MemoryRouter; main.tsx adds BrowserRouter. */
export default function App() {
  return (
    <StoreProvider>
      <CustomerSessionProvider>
      <CartProvider>
        <Routes>
          <Route path="/sell" element={<Apply/>}/><Route path="/super-admin" element={<SuperAdmin/>}/>
          <Route
            path="admin/*"
            element={
              <Suspense fallback={<div className="p-8 text-center text-sm text-muted-foreground">Loading…</div>}>
                <AdminApp />
              </Suspense>
            }
          />
          <Route element={<Layout />}>
            <Route index element={<HomePage />} />
            <Route path="account/register" element={<RegisterPage />} />
            <Route path="account/login" element={<LoginPage />} />
            <Route path="account" element={<RequireCustomer><Outlet /></RequireCustomer>}>
              <Route index element={<AccountPage />} />
              <Route path="orders" element={<OrdersPage />} />
              <Route path="orders/:id" element={<OrderPage />} />
              <Route path="password" element={<PasswordPage />} />
            </Route>
            <Route path="agencies/:slug" element={<AgencyPage />} />
            <Route path="categories/:slug" element={<CategoryPage />} />
            <Route path="categories/:slug/:subSlug" element={<CategoryPage />} />
            <Route path="products" element={<ProductsPage />} />
            <Route path="products/:id" element={<ProductDetailPage />} />
            <Route path="cart" element={<CartPage />} />
            <Route path="checkout" element={<CheckoutPage />} />
            <Route path="orders/:orderNumber" element={<OrderConfirmationPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </CartProvider>
      </CustomerSessionProvider>
    </StoreProvider>
  );
}
