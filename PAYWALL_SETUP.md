# FlatScan Pro — One-Time Purchase Setup (TestFlight & App Store)

FlatScan uses **RevenueCat** (`react-native-purchases`) for a clean **Freemium + One-Time Purchase (Non-Consumable)** model.

## Free vs. FlatScan Pro

| Feature | Free | FlatScan Pro (One-Time) |
| --- | :---: | :---: |
| Standard Camera & Gallery Import | Yes | Yes |
| Manual 4-Corner Crop & Rotation | Yes | Yes |
| Core Filters (`Original`, `B&W`, `Grayscale`, `Lighten`) | Yes | Yes |
| Single-Page PDF Export & Saved Page Preview | Yes | Yes |
| **Smart Auto-Scan (Live Edge Detection & Straightening)** | — | **Pro** |
| **AI Auto-Edge Snapping, Bent-Page Dewarping & Wrinkle Flattening** | — | **Pro** |
| Unlimited Multi-Page PDF Export (2+ pages) | — | **Pro** |
| Pro Filters (`Magic Color`, `B&W 2`, `No Shadow`, `Invert`) | — | **Pro** |
| 2-Sided ID Card 1:1 Scale A4 Scanner | — | **Pro** |
| Finger Signature Stamping & Custom Security Watermarks | — | **Pro** |

---

## 3 Steps to Enable Live Purchases for TestFlight

### Step 1 — Create the One-Time Product in App Store Connect
1. Open **App Store Connect** → your **FlatScan** app (`com.fajostech.flatscan`).
2. Go to **Monetization → In-App Purchases** → click **`+`**.
3. Choose **Non-Consumable** (one-time purchase, owned forever).
4. Set **Product ID**: `com.fajostech.flatscan.pro`
5. Set your price (e.g., **$4.99** or **$6.99**), display name (`FlatScan Pro`), and description.

*(For Google Play later, create a One-Time Product with the same ID: `com.fajostech.flatscan.pro`.)*

### Step 2 — Connect RevenueCat (Free up to $2.5k MTR)
1. Create a project in [RevenueCat](https://app.revenuecat.com/) and add your iOS app (`com.fajostech.flatscan`).
2. Under **Products**, import `com.fajostech.flatscan.pro`.
3. Under **Entitlements**, create an entitlement with identifier **`pro`** and attach `com.fajostech.flatscan.pro`.
4. Under **Offerings**, add `com.fajostech.flatscan.pro` as the **`$rc_lifetime`** package in the `default` offering.
5. Copy your **Public Apple API Key** (`appl_...`) and paste it into `mobile-expo/purchases.js` (`REVENUECAT_API_KEYS.ios`).

### Step 3 — Build & Test in TestFlight
```powershell
cd C:\Users\saintsbuilder\Documents\Projects\camscanner\mobile-expo
npx eas build --platform ios --profile production
npx eas submit --platform ios
```
In TestFlight, Apple automatically uses the **Sandbox** environment so you can test purchasing **FlatScan Pro** and **Restore Purchase** for free without being charged.

*(Until you paste your RevenueCat key, the paywall modal automatically includes a **🛠 Dev Preview: Test Pro Unlocked** toggle so you can test both Free and Pro flows immediately in Expo Go.)*
