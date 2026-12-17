// ============================================================
// FlatScan Legal Documents & Hosted URLs (FajosTech)
// ============================================================

export const PRIVACY_POLICY_URL = 'https://fajos.github.io/flatscan/privacy-policy.html';
export const TERMS_OF_USE_URL = 'https://fajos.github.io/flatscan/terms-of-use.html';

export const LEGAL_EFFECTIVE_DATE = 'December 17, 2026';
export const SUPPORT_EMAIL = 'support@fajostech.com';

export const PRIVACY_POLICY_SECTIONS = [
  {
    heading: '1. Document Privacy & Transient Image Processing',
    body:
      'FlatScan is designed with privacy first:\n' +
      '• Smart Auto-Scan, manual cropping, filters, signatures, watermarks, PDF export, and image export run directly on your device.\n' +
      '• When you use Auto-Detect & Perspective Straightening on imported photos, camera captures, or the ID Card frame, the image is transmitted over encrypted HTTPS to our stateless image-processing service solely to detect document corners and straighten perspective in real time.\n' +
      '• Images sent for transient processing are processed strictly in memory, returned immediately to your device, and are never stored, logged, viewed by humans, shared with third parties, or used for AI model training.'
  },
  {
    heading: '2. Local On-Device Storage',
    body:
      'Your saved document pages, document titles, and preferences (such as theme mode and remaining complimentary Pro scans) are stored locally in your device’s private app storage so your scans remain available when you reopen FlatScan. Deleting a page removes its local image file immediately, and uninstalling FlatScan removes all locally stored app data.'
  },
  {
    heading: '3. Permissions We Request',
    body:
      '• Camera: Used solely to capture photos of documents and ID cards when you initiate a scan.\n' +
      '• Photo Library: Used solely to import photos you explicitly select for scanning or editing.\n' +
      'You can revoke these permissions at any time in your device Settings.'
  },
  {
    heading: '4. In-App Purchases & RevenueCat',
    body:
      'FlatScan offers a one-time purchase ("FlatScan Pro") processed securely through your device’s official app store. We use RevenueCat to validate purchase receipts and restore your Pro unlock across devices signed into the same store account. RevenueCat processes anonymous app user IDs and transaction metadata solely to manage entitlements. We do not collect or store your payment card details.'
  },
  {
    heading: '5. Data Sharing & Advertising',
    body:
      'We do not sell your personal information, do not display third-party behavioral ads, and do not track you across other apps or websites.'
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
      'FajosTech grants you a limited, non-exclusive, non-transferable, revocable license to use FlatScan on devices you own or control for personal or business document scanning, subject to the applicable app store terms.'
  },
  {
    heading: '3. Free Features, Complimentary Pro Scans & FlatScan Pro',
    body:
      '• Free Features: Manual camera/photo scanning, basic filters, rotation, local on-device storage, and unlimited PDF and Image (JPEG) exports are free to use.\n' +
      '• Complimentary Pro Scans: New users receive 3 complimentary Pro Smart Scans (Smart Auto-Scan, Auto-Detect & Perspective Straightening, or ID Card scanning) with no payment method required. Once used, the App automatically returns to Free features unless you choose to upgrade.\n' +
      '• FlatScan Pro is a one-time, non-consumable purchase (not a recurring subscription) unlocking unlimited Smart Auto-Scan, Auto-Detect & Perspective Straightening, Exact-Size ID Card scanning, Pro filters, finger signatures, and custom watermarks.\n' +
      '• Payment is charged to your app store account at confirmation of purchase. You may restore your Pro unlock at no extra charge on devices signed into the same store account using "Restore Purchase". Refunds are governed by your app store’s refund policies.'
  },
  {
    heading: '4. Your Content & Responsibility',
    body:
      'You retain 100% ownership of all documents, images, signatures, and PDFs you create with FlatScan. You are solely responsible for ensuring you have the legal right to scan, store, or share any document.'
  },
  {
    heading: '5. Disclaimer of Warranties',
    body:
      'FlatScan is provided "as is" and "as available" without warranties of any kind. While we strive for accurate scanning, straightening, and PDF/image output, you are responsible for verifying exported documents before official or legal submission.'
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
