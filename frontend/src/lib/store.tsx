import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { catalog } from "./catalog";
import { errorMessage } from "./api";
import type { CatalogCategory, StoreConfig } from "./types";

interface StoreValue {
  config: StoreConfig | null;
  configError: string | null;
  categories: CatalogCategory[];
  categoriesLoading: boolean;
  categoriesError: string | null;
  retryCategories: () => void;
}

const StoreContext = createContext<StoreValue | null>(null);

/** Store-wide data from the API: the store name and the category navigation. Nothing is hardcoded. */
export function StoreProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<StoreConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    catalog
      .config(controller.signal)
      .then(data => { setConfig(data); document.title = data.store_name; })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setConfigError(errorMessage(error));
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setCategoriesLoading(true);
    setCategoriesError(null);
    catalog
      .categories(controller.signal)
      .then((data) => {
        setCategories(data);
        setCategoriesLoading(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setCategoriesError(errorMessage(error));
        setCategoriesLoading(false);
      });
    return () => controller.abort();
  }, [attempt]);

  const value = useMemo<StoreValue>(
    () => ({
      config,
      configError,
      categories,
      categoriesLoading,
      categoriesError,
      retryCategories: () => setAttempt((n) => n + 1),
    }),
    [config, configError, categories, categoriesLoading, categoriesError],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const context = useContext(StoreContext);
  if (!context) throw new Error("useStore must be used inside StoreProvider");
  return context;
}
export function useSellers(){return useContext(StoreContext)?.config?.sellers}
