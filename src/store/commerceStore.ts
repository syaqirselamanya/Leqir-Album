import { create } from 'zustand';
import type {
  CommerceMeResponse,
  PaymentGatewayStatus,
  PayPerExportProductConfig,
  SubscriptionPlanConfig,
  SystemSettingsRecord,
} from '../types/commerce';
import {
  fetchCommerceMe,
  fetchPublicPlansCatalog,
  markAllNotificationsReadOnServer,
  markNotificationReadOnServer,
  syncCommerceUsage,
} from '../services/commerceApiClient';

export type PublicSystemSettings = Pick<
  SystemSettingsRecord,
  | 'paymentGatewayMode'
  | 'checkoutEnabled'
  | 'paymentHoldNotice'
  | 'defaultCurrency'
  | 'timezone'
  | 'maintenanceBanner'
>;

interface CommerceStoreState {
  plans: SubscriptionPlanConfig[];
  products: PayPerExportProductConfig[];
  gateways: PaymentGatewayStatus[];
  systemSettings: PublicSystemSettings | null;
  catalogLoaded: boolean;
  catalogLoading: boolean;
  catalogError: string | null;
  me: CommerceMeResponse | null;
  loadingMe: boolean;
  error: string | null;

  fetchPublicCatalog: () => Promise<void>;
  fetchCommerceMe: (legacyPlan?: string | null) => Promise<CommerceMeResponse | null>;
  syncUsage: (snapshot: {
    activeProjectsCount?: number;
    storedFilesCount?: number;
    storageBytesUsed?: number;
  }) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  clearSession: () => void;
}

/**
 * Dynamic, zero-hardcoded-pricing client store.
 * All subscription plans, quotas, promotional pricing, and Payment Gateway Hold Mode
 * settings are loaded live from the Owner-configured backend API.
 */
export const useCommerceStore = create<CommerceStoreState>((set, get) => ({
  plans: [],
  products: [],
  gateways: [],
  systemSettings: null,
  catalogLoaded: false,
  catalogLoading: false,
  catalogError: null,
  me: null,
  loadingMe: false,
  error: null,

  fetchPublicCatalog: async () => {
    set({ catalogLoading: true, catalogError: null });
    try {
      const data = await fetchPublicPlansCatalog();
      set({
        plans: Array.isArray(data.plans) ? data.plans : [],
        products: Array.isArray(data.products) ? data.products : [],
        gateways: Array.isArray(data.gateways) ? data.gateways : [],
        systemSettings: data.systemSettings ?? get().systemSettings,
        catalogLoaded: true,
        catalogLoading: false,
      });
    } catch (err) {
      set({
        catalogLoaded: true,
        catalogLoading: false,
        catalogError: err instanceof Error ? err.message : 'Unable to load subscription catalog.',
      });
    }
  },

  fetchCommerceMe: async (legacyPlan) => {
    set({ loadingMe: true, error: null });
    try {
      const raw = await fetchCommerceMe(legacyPlan);
      if (!raw || !raw.user?.uid || !raw.entitlements) {
        throw new Error('Incomplete commercial session payload received from server.');
      }
      const me: CommerceMeResponse = {
        ...raw,
        passes: Array.isArray(raw.passes) ? raw.passes : [],
        transactions: Array.isArray(raw.transactions) ? raw.transactions : [],
        invoices: Array.isArray(raw.invoices) ? raw.invoices : [],
        aiLedger: Array.isArray(raw.aiLedger) ? raw.aiLedger : [],
        notifications: Array.isArray(raw.notifications) ? raw.notifications : [],
        gateways: Array.isArray(raw.gateways) ? raw.gateways : [],
      };
      set({
        me,
        gateways: me.gateways.length > 0 ? me.gateways : get().gateways,
        systemSettings: me.systemSettings ?? get().systemSettings,
        loadingMe: false,
      });
      return me;
    } catch (err) {
      set({
        loadingMe: false,
        error: err instanceof Error ? err.message : 'Unable to load subscription entitlements.',
      });
      return null;
    }
  },

  syncUsage: async (snapshot) => {
    try {
      const { entitlements } = await syncCommerceUsage(snapshot);
      const current = get().me;
      if (current) {
        set({ me: { ...current, entitlements } });
      }
    } catch {
      // Non-blocking usage sync
    }
  },

  markNotificationRead: async (id) => {
    const current = get().me;
    if (current) {
      set({
        me: {
          ...current,
          notifications: (current.notifications ?? []).map((n) =>
            n.id === id ? { ...n, read: true } : n
          ),
        },
      });
    }
    try {
      await markNotificationReadOnServer(id);
    } catch {
      // Ignore network hiccup
    }
  },

  markAllNotificationsRead: async () => {
    const current = get().me;
    if (current) {
      set({
        me: {
          ...current,
          notifications: (current.notifications ?? []).map((n) => ({ ...n, read: true })),
        },
      });
    }
    try {
      await markAllNotificationsReadOnServer();
    } catch {
      // Ignore
    }
  },

  clearSession: () => {
    set({ me: null, error: null, loadingMe: false });
  },
}));
