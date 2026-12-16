// ============================================================
// FlatScan Legal Documents & Hosted URLs (FajosTech)
// ============================================================
// Once you host mobile-expo/legal/privacy-policy.html and
// mobile-expo/legal/terms-of-use.html (e.g. on fajostech.com,
// Vercel, or GitHub Pages), paste the live HTTPS URLs below
// if you prefer opening them in Safari/Chrome. Leaving them
// empty displays the built-in offline legal reader inside the app.

export const PRIVACY_POLICY_URL = 'https://fajos.github.io/flatscan/privacy-policy.html';
export const TERMS_OF_USE_URL = 'https://fajos.github.io/flatscan/terms-of-use.html';

export const LEGAL_EFFECTIVE_DATE = 'December 16, 2026';
export const SUPPORT_EMAIL = 'support@fajostech.com';

export const PRIVACY_POLICY_SECTIONS = [
  {
    heading: '1. On-Device Document Privacy',
    body:
      'FlatScan is designed with privacy first. All document scanning, edge detection, cropping, filters, signatures, watermarks, and PDF generation happen directly on your device. FajosTech does not upload, view, store, or retain copies of your scanned documents on external servers.'
  },
  {
    heading: '2. Permissions We Request',
    body:
      '• Camera: Used solely to capture photos of documents and ID cards when you initiate a scan.\n' +
      '• Photo Library: Used solely to import photos you explicitly select for scanning or editing.\n' +
      'You can revoke these permissions at any time in your device Settings.'
  },
  {
    heading: '3. In-App Purchases & RevenueCat',
    body:
      'FlatScan offers a one-time purchase ("FlatScan Pro") processed securely by Apple App Store or Google Play. We use RevenueCat to validate purchase receipts and restore your Pro unlock across devices signed into the same store account. RevenueCat processes anonymous app user IDs and transaction metadata solely to manage entitlements. We do not collect or store your payment card details.'
  },
  {
    heading: '4. Data Sharing & Advertising',
    body:
      'We do not sell your personal information, do not display third-party behavioral ads, and do not track you across other apps or websites.'
  },
  {
    heading: '5. Data Retention & Deletion',
    body:
      'Your scanned pages remain only in your device memory/cache until you export, share, delete them, or uninstall FlatScan. Uninstalling the app removes all locally stored app data.'
  },
  {
    heading: '6. Children’s Privacy',
    body:
      'FlatScan does not knowingly collect personal information from children under 13 (or the applicable age of digital consent in your region).'
  },
  {
    heading: '7. Contact Us',
    body:
      `If you have questions about this Privacy Policy, contact FajosTech at ${SUPPORT_EMAIL}.`
  }
];

export const TERMS_OF_USE_SECTIONS = [
  {
    heading: '1. Acceptance of Terms',
    body:
      'By downloading or using FlatScan ("the App"), developed by FajosTech, you agree to these Terms of Use. If you do not agree, please do not use the App.'
  },
  {
    heading: '2. License Grant',
    body:
      'FajosTech grants you a limited, non-exclusive, non-transferable, revocable license to use FlatScan on devices you own or control for personal or business document scanning, subject to Apple App Store and Google Play terms.'
  },
  {
    heading: '3. FlatScan Pro (One-Time Purchase)',
    body:
      '• FlatScan Pro is a one-time, non-consumable purchase (not a recurring subscription).\n' +
      '• Payment is charged to your Apple ID or Google Play account at confirmation of purchase.\n' +
      '• You may restore your Pro unlock at no extra charge on devices signed into the same Apple ID or Google account using "Restore Purchase".\n' +
      '• Refunds are governed by Apple App Store or Google Play refund policies.'
  },
  {
    heading: '4. Your Content & Responsibility',
    body:
      'You retain 100% ownership of all documents, images, signatures, and PDFs you create with FlatScan. You are solely responsible for ensuring you have the legal right to scan, store, or share any document.'
  },
  {
    heading: '5. Disclaimer of Warranties',
    body:
      'FlatScan is provided "as is" and "as available" without warranties of any kind. While we strive for accurate scanning and PDF output, you are responsible for verifying exported documents before official or legal submission.'
  },
  {
    heading: '6. Limitation of Liability',
    body:
      'To the maximum extent permitted by law, FajosTech shall not be liable for any indirect, incidental, or consequential damages arising from your use of the App or loss of locally stored scans.'
  },
  {
    heading: '7. Changes & Contact',
    body:
      `We may update these Terms from time to time. Continued use of FlatScan constitutes acceptance of updated Terms. For support or inquiries, contact ${SUPPORT_EMAIL}.`
  }
];
