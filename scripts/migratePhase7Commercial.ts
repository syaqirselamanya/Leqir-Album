/**
 * Phase 7 Commercial Migration Utility (Idempotent)
 *
 * Ensures default MYR subscription plans (Free, Personal, Creator, Studio) and
 * Pay-per-Export add-on products exist, and safely maps any legacy Phase 1-6 user
 * records (`personal` | `studio` | `atelier`) into Phase 7 commercial subscriptions
 * WITHOUT deleting existing projects or locking users out of existing album data.
 *
 * Usage: npx tsx scripts/migratePhase7Commercial.ts
 */
import { commerceStore } from '../server/commerceStore';
import { mapLegacyPlanToPhase7PlanId } from '../src/features/commerce/planDefaults';

export interface LegacyUserMigrationInput {
  uid: string;
  email: string;
  displayName?: string;
  studioName?: string | null;
  legacyPlan?: string | null;
  existingProjectCount?: number;
  existingFileCount?: number;
  existingStorageBytes?: number;
}

export function migrateLegacyUsersIdempotently(legacyUsers: LegacyUserMigrationInput[]) {
  const migrated: Array<{ uid: string; email: string; fromPlan: string; toPlan: string }> = [];

  for (const u of legacyUsers) {
    const targetPlan = mapLegacyPlanToPhase7PlanId(u.legacyPlan);
    commerceStore.ensureUserInitialized({
      uid: u.uid,
      email: u.email,
      displayName: u.displayName,
      studioName: u.studioName ?? null,
      legacyPlan: u.legacyPlan ?? 'personal',
    });

    if (
      typeof u.existingProjectCount === 'number' ||
      typeof u.existingFileCount === 'number' ||
      typeof u.existingStorageBytes === 'number'
    ) {
      commerceStore.syncUsageSnapshot(u.uid, {
        activeProjectsCount: u.existingProjectCount,
        storedFilesCount: u.existingFileCount,
        storageBytesUsed: u.existingStorageBytes,
      });
    }

    migrated.push({
      uid: u.uid,
      email: u.email,
      fromPlan: u.legacyPlan ?? 'personal',
      toPlan: targetPlan,
    });
  }

  return {
    plansReady: commerceStore.listPlans(true).length,
    productsReady: commerceStore.listProducts(true).length,
    migratedCount: migrated.length,
    migrated,
  };
}

// Direct CLI execution
if (import.meta.url === `file://${process.argv[1]}`) {
  const plans = commerceStore.listPlans(true);
  const products = commerceStore.listProducts(true);
  console.log(
    `[Phase 7 Migration] Verified ${plans.length} subscription plans and ${products.length} pay-per-export products in commercial store.`
  );
  console.log(
    '[Phase 7 Migration] Legacy users are also automatically migrated on first authenticated /api/commerce/me request without affecting existing album projects.'
  );
}
