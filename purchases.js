import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Purchases from 'react-native-purchases';

// ============================================================
// FlatScan Pro — One-Time Purchase Configuration (RevenueCat)
// ============================================================
// 1. Create a Non-Consumable IAP in App Store Connect / Google Play:
//    Product ID: com.fajostech.flatscan.pro
// 2. Link it to an Entitlement named "pro" in RevenueCat Dashboard.
// 3. Replace the placeholder API keys below with your RevenueCat
//    public SDK keys (safe to ship in mobile apps).
export const PRO_ENTITLEMENT_ID = 'pro';
export const PRO_PRODUCT_ID = 'com.fajostech.flatscan.pro';
export const DEFAULT_PRO_PRICE = '$4.99';

// Development-only RevenueCat Test Store key (NEVER used in preview/production builds)
const IS_DEV_ENV =
  (typeof __DEV__ !== 'undefined' && __DEV__) ||
  process.env.EXPO_PUBLIC_APP_ENV === 'development';

const REVENUECAT_DEV_TEST_KEY = 'test_kJnplnUKCMTEEbrDOAPAKJiOtyr';

// Production RevenueCat Public SDK keys (used in preview / TestFlight / App Store builds)
const REVENUECAT_PROD_KEYS = {
  ios: process.env.EXPO_PUBLIC_RC_IOS_KEY || 'appl_fBHNNqNokYfBDLshjWAlXynxXrb',
  android: process.env.EXPO_PUBLIC_RC_ANDROID_KEY || 'goog_REPLACE_WITH_YOUR_REVENUECAT_ANDROID_KEY'
};

const getActiveRevenueCatKey = () => {
  if (IS_DEV_ENV) {
    return REVENUECAT_DEV_TEST_KEY;
  }
  return Platform.OS === 'ios' ? REVENUECAT_PROD_KEYS.ios : REVENUECAT_PROD_KEYS.android;
};

const STORAGE_PRO_KEY = '@flatscan_pro_unlocked_v1';

export const isRevenueCatConfigured = () => {
  const key = getActiveRevenueCatKey();
  return Boolean(Purchases && key && !key.includes('REPLACE_WITH_YOUR'));
};

export async function initPurchases() {
  if (globalThis.__flatscanPurchasesConfigured) return;
  if (!isRevenueCatConfigured()) return;

  try {
    if (typeof Purchases.isConfigured === 'function') {
      const alreadyConfigured = await Purchases.isConfigured();
      if (alreadyConfigured) {
        globalThis.__flatscanPurchasesConfigured = true;
        return;
      }
    }
    const apiKey = getActiveRevenueCatKey();
    Purchases.configure({ apiKey });
    globalThis.__flatscanPurchasesConfigured = true;
  } catch (e) {
    console.warn('RevenueCat init warning:', e?.message || e);
  }
}

export async function checkProStatus() {
  try {
    if (isRevenueCatConfigured()) {
      await initPurchases();
      const customerInfo = await Purchases.getCustomerInfo();
      const active = Boolean(customerInfo?.entitlements?.active?.[PRO_ENTITLEMENT_ID]);
      await AsyncStorage.setItem(STORAGE_PRO_KEY, active ? 'true' : 'false');
      return active;
    }
  } catch (e) {
    console.warn('RevenueCat status check fallback:', e?.message || e);
  }

  // Fallback to locally cached entitlement (or Dev Preview toggle)
  try {
    const cached = await AsyncStorage.getItem(STORAGE_PRO_KEY);
    return cached === 'true';
  } catch (e) {
    return false;
  }
}

export async function fetchProOffering() {
  if (!isRevenueCatConfigured()) {
    return { priceString: DEFAULT_PRO_PRICE, pkg: null };
  }

  try {
    await initPurchases();
    const offerings = await Purchases.getOfferings();
    const current = offerings?.current;
    if (current && current.availablePackages && current.availablePackages.length > 0) {
      const lifetimePkg =
        current.lifetime ||
        current.availablePackages.find(
          (p) => p.product?.identifier === PRO_PRODUCT_ID || p.packageType === 'LIFETIME'
        ) ||
        current.availablePackages[0];
      return {
        priceString: lifetimePkg?.product?.priceString || DEFAULT_PRO_PRICE,
        pkg: lifetimePkg
      };
    }
  } catch (e) {
    console.warn('Fetch offering warning:', e?.message || e);
  }
  return { priceString: DEFAULT_PRO_PRICE, pkg: null };
}

export async function purchasePro() {
  if (!isRevenueCatConfigured()) {
    return {
      success: false,
      needsConfig: true,
      message: 'RevenueCat production API key is not configured for this build yet.'
    };
  }

  try {
    await initPurchases();
    const { pkg } = await fetchProOffering();
    let customerInfo;

    if (pkg) {
      const res = await Purchases.purchasePackage(pkg);
      customerInfo = res.customerInfo;
    } else {
      const res = await Purchases.purchaseProduct(PRO_PRODUCT_ID);
      customerInfo = res.customerInfo;
    }

    const active = Boolean(customerInfo?.entitlements?.active?.[PRO_ENTITLEMENT_ID]);
    if (active) {
      await AsyncStorage.setItem(STORAGE_PRO_KEY, 'true');
    }
    return { success: active, cancelled: false };
  } catch (e) {
    if (e?.userCancelled) {
      return { success: false, cancelled: true };
    }
    return {
      success: false,
      cancelled: false,
      message: e?.message || 'Purchase could not be completed. Please try again.'
    };
  }
}

export async function restoreProPurchases() {
  if (!isRevenueCatConfigured()) {
    const cached = await AsyncStorage.getItem(STORAGE_PRO_KEY);
    return {
      success: cached === 'true',
      needsConfig: true,
      message: cached === 'true'
        ? 'FlatScan Pro is already unlocked on this device.'
        : 'No previous FlatScan Pro purchase could be restored right now.'
    };
  }

  try {
    await initPurchases();
    const customerInfo = await Purchases.restorePurchases();
    const active = Boolean(customerInfo?.entitlements?.active?.[PRO_ENTITLEMENT_ID]);
    await AsyncStorage.setItem(STORAGE_PRO_KEY, active ? 'true' : 'false');
    return {
      success: active,
      message: active
        ? 'Your FlatScan Pro purchase has been restored!'
        : 'No previous FlatScan Pro purchase was found for this account.'
    };
  } catch (e) {
    return {
      success: false,
      message: e?.message || 'Unable to restore purchases right now.'
    };
  }
}

export async function setDevProStatus(enabled) {
  try {
    await AsyncStorage.setItem(STORAGE_PRO_KEY, enabled ? 'true' : 'false');
  } catch (e) {
    // ignore
  }
  return enabled;
}
