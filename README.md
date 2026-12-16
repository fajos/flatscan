# CamScanner Pro - Cross-Platform Expo Mobile App

Run CamScanner natively on **iOS** and **Android** simultaneously using **Expo Go**—without cables, without Xcode, without a Mac, and without building APKs!

---

## ⚡ The Quickest 1-Minute Setup

### Step 1: Install the Free "Expo Go" App on Your Phone
- **iPhone / iPad**: Install **[Expo Go from the App Store](https://apps.apple.com/app/expo-go/id982107779)**.
- **Android Phone**: Install **[Expo Go from Google Play](https://play.google.com/store/apps/details?id=host.exp.exponent)**.

### Step 2: Start the Project on Your PC
Open PowerShell and run:
```powershell
cd "C:\Users\saintsbuilder\Documents\Projects\camscanner\mobile-expo"
npx expo start
```
A QR code will appear in your terminal.

### Step 3: Scan the QR Code
- **On iPhone**: Open the standard **Camera app**, point it at the QR code on your monitor, and tap **"Open in Expo Go"**.
- **On Android**: Open the **Expo Go** app, tap **"Scan QR code"**, and point at the QR code.

The app will compile and launch directly on your phone in seconds!

---

## 🚀 Features Included in the Expo App

1. **Hardware Camera Scanner**:
   - Full camera viewfinder via `expo-camera` with framing guide corners and shutter button.
2. **Interactive 4-Corner Crop**:
   - Draggable SVG circular corner handles with active touch detection.
   - "Auto Detect" and "Select All" modes.
3. **Enhancement & Filter Studio**:
   - Real-time filter carousel: **Magic Color**, **Lighten**, **B&W (Otsu)**, **B&W 2 (Sauvola)**, **Grayscale**, **No Shadow**, **Invert**, and **Original**.
   - 90° clockwise rotation.
4. **Electronic Signature Pad**:
   - Smooth finger-drawn signature canvas with ink color support and document stamping.
5. **ID Card Dual-Sided Scanner**:
   - Guided 2-step capture (Front + Back) aligned into a standard 1:1 scale printable A4 sheet.
6. **Native PDF Export & Instant Share**:
   - Uses `expo-print` and `expo-sharing`.
   - Single tap compiles all scanned pages into an A4 PDF and immediately triggers your phone's native share sheet (**AirDrop, WhatsApp, Google Drive, Gmail, or Print**).
