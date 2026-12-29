import BillsPage from "./pages/BillsPage";
import { Navigate, Route, Routes } from "react-router-dom";
import { AdminSessionProvider, RequireAdmin } from "./session";
import { AdminLayout } from "./components/AdminLayout";
import { ToastProvider } from "./ui/Toast";
import LoginPage from "./pages/LoginPage";
import OverviewPage from "./pages/OverviewPage";
import OrdersPage from "./pages/OrdersPage";
import OrderDetailPage from "./pages/OrderDetailPage";
import CustomersPage from "./pages/CustomersPage";
import CustomerDetailPage from "./pages/CustomerDetailPage";
import ReportsPage from "./pages/ReportsPage";
import AgenciesPage from "./pages/AgenciesPage";
import BrandsPage from "./pages/BrandsPage";
import CategoriesPage from "./pages/CategoriesPage";
import ProductsPage from "./pages/ProductsPage";
import ProductEditPage from "./pages/ProductEditPage";
import VariantsPage from "./pages/VariantsPage";
import UsersPage from "./pages/UsersPage";
import DatabasePage from "./pages/DatabasePage";
import SettingsPage from "./pages/SettingsPage";

/**
 * The admin dashboard. It is loaded only when someone visits /admin, so the customer storefront
 * never downloads it. Paths are relative to /admin. Every page also enforces its role on the server.
 */
export default function AdminApp() {
  return (
    <AdminSessionProvider>
      <ToastProvider>
        <Routes>
          <Route path="login" element={<LoginPage />} />
          <Route element={<RequireAdmin><AdminLayout /></RequireAdmin>}>
            <Route index element={<OverviewPage />} />
            <Route path="agencies" element={<AgenciesPage />} />
            <Route path="brands" element={<BrandsPage />} />
            <Route path="categories" element={<CategoriesPage />} />
            <Route path="products" element={<ProductsPage />} />
            <Route path="products/new" element={<ProductEditPage />} />
            <Route path="products/:id" element={<ProductEditPage />} />
            <Route path="variants" element={<VariantsPage />} />
            <Route path="bills/:number?" element={<BillsPage />} />
            <Route path="orders" element={<OrdersPage />} />
            <Route path="orders/:id" element={<OrderDetailPage />} />
            <Route path="customers" element={<CustomersPage />} />
            <Route path="customers/:id" element={<CustomerDetailPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="users" element={<UsersPage />} />
            <Route path="database" element={<DatabasePage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Route>
        </Routes>
      </ToastProvider>
    </AdminSessionProvider>
  );
}
