import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  Image,
  ScrollView,
  StatusBar,
  Dimensions,
  Alert,
  Modal,
  TextInput,
  PanResponder,
  ActivityIndicator,
  NativeModules,
  TurboModuleRegistry,
  Linking,
  useColorScheme
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import {
  DEFAULT_PRO_PRICE,
  isRevenueCatConfigured,
  initPurchases,
  checkProStatus,
  fetchProOffering,
  purchasePro,
  restoreProPurchases
} from './purchases';
import {
  PRIVACY_POLICY_URL,
  TERMS_OF_USE_URL,
  LEGAL_EFFECTIVE_DATE,
  PRIVACY_POLICY_SECTIONS,
  TERMS_OF_USE_SECTIONS
} from './legal';
import {
  detectDocumentCornersFromUri,
  applyColorMatrixToJpegBase64
} from './edgeDetector';
import Svg, {
  Defs,
  Filter,
  FeColorMatrix,
  Image as SvgImage,
  Polygon,
  Line,
  Polyline,
  Rect,
  Path
} from 'react-native-svg';

// Safe dynamic check for native on-device Document Scanner (VisionKit on iOS / ML Kit on Android)
// Available in Expo Development Builds and TestFlight / Production builds; safely skipped in Expo Go.
let NativeDocumentScanner = null;
const HAS_NATIVE_SCANNER = Boolean(
  NativeModules.DocumentScanner ||
  NativeModules.RNDocumentScannerPlugin ||
  (TurboModuleRegistry && TurboModuleRegistry.get && TurboModuleRegistry.get('DocumentScanner'))
);
if (HAS_NATIVE_SCANNER) {
  try {
    const mod = require('react-native-document-scanner-plugin');
    NativeDocumentScanner = mod.default || mod;
  } catch (e) {
    NativeDocumentScanner = null;
  }
}

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

// Optional HTTPS OpenCV Cloud API (e.g., free Hugging Face Space: https://<user>-flatscan-api.hf.space)
// Set EXPO_PUBLIC_API_URL in .env (for Expo Go) and eas.json (for TestFlight / App Store).
// When unset or offline, FlatScan automatically falls back to 100% on-device detection & cropping.
const CLOUD_API_URL = (process.env.EXPO_PUBLIC_API_URL || '').trim().replace(/\/$/, '');

// Available FlatScan Filters (Pro filters unlocked via One-Time Purchase)
const FILTERS = [
  { id: 'original', name: 'Original', icon: '📷', pro: false },
  { id: 'magic', name: 'Magic Color', icon: '✨', pro: true },
  { id: 'lighten', name: 'Lighten', icon: '☀️', pro: false },
  { id: 'bw', name: 'B&W', icon: '📄', pro: false },
  { id: 'bw2', name: 'B&W 2', icon: '📑', pro: true },
  { id: 'grayscale', name: 'Grayscale', icon: '🩶', pro: false },
  { id: 'no_shadow', name: 'No Shadow', icon: '💡', pro: true },
  { id: 'invert', name: 'Invert', icon: '🔄', pro: true }
];

// Exact 4x5 SVG ColorMatrix values shared by Enhance preview, PDF export, and JPEG image export
const FILTER_COLOR_MATRICES = {
  magic: '1.45 0 0 0 -0.12  0 1.45 0 0 -0.12  0 0 1.45 0 -0.12  0 0 0 1 0',
  bw: '2.6 2.6 2.6 0 -2.2  2.6 2.6 2.6 0 -2.2  2.6 2.6 2.6 0 -2.2  0 0 0 1 0',
  bw2: '1.8 1.8 1.8 0 -1.2  1.8 1.8 1.8 0 -1.2  1.8 1.8 1.8 0 -1.2  0 0 0 1 0',
  grayscale: '0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0 0 0 1 0',
  lighten: '1.22 0 0 0 0.14  0 1.22 0 0 0.14  0 0 1.22 0 0.14  0 0 0 1 0',
  no_shadow: '1.35 0 0 0 0.18  0 1.35 0 0 0.18  0 0 1.35 0 0.18  0 0 0 1 0',
  invert: '-1 0 0 0 1  0 -1 0 0 1  0 0 -1 0 1  0 0 0 1 0'
};

// Lightweight crisp vector padlock icon (zero extra bundle overhead)
function LockIcon({ size = 11, color = '#FBBF24' }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="4" y="11" width="16" height="10" rx="2.5" stroke={color} strokeWidth="2.5" />
      <Path d="M8 11V7a4 4 0 0 1 8 0v4" stroke={color} strokeWidth="2.5" strokeLinecap="round" />
    </Svg>
  );
}

// Reusable crisp vector Lock badge for locked Pro features
function ProLockBadge({ compact = false }) {
  if (compact) {
    return (
      <View
        style={{
          backgroundColor: 'rgba(245, 158, 11, 0.2)',
          borderColor: 'rgba(245, 158, 11, 0.55)',
          borderWidth: 1,
          borderRadius: 99,
          padding: 3,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <LockIcon size={10} color="#FBBF24" />
      </View>
    );
  }
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: 'rgba(15, 23, 42, 0.72)',
        borderColor: 'rgba(251, 191, 36, 0.65)',
        borderWidth: 1,
        borderRadius: 99,
        paddingHorizontal: 8,
        paddingVertical: 3
      }}
    >
      <LockIcon size={11} color="#FBBF24" />
      <Text style={{ color: '#FBBF24', fontSize: 10, fontWeight: '800', letterSpacing: 0.4 }}>
        PRO
      </Text>
    </View>
  );
}

const THEME_STORAGE_KEY = '@flatscan_theme_v1';
const SAVED_DOC_STORAGE_KEY = '@flatscan_saved_doc_v1';
const FREE_PRO_SCANS_KEY = '@flatscan_free_pro_scans_used_v1';
const FREE_PRO_SCANS_KEYCHAIN_KEY = 'flatscan_free_pro_scans_used_v1';
const FREE_PRO_SCANS_LIMIT = 3;
const PAGES_DIR = FileSystem.documentDirectory
  ? `${FileSystem.documentDirectory}flatscan_pages/`
  : null;

const THEMES = {
  dark: {
    mode: 'dark',
    statusBar: 'light-content',
    bg: '#0F172A',
    surface: '#1E293B',
    surfaceAlt: '#334155',
    inputBg: '#0F172A',
    border: '#1E293B',
    borderStrong: '#334155',
    text: '#FFFFFF',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
    textSubtle: '#64748B',
    secondaryBtnBg: '#334155',
    secondaryBtnText: '#FFFFFF',
    accent: '#10B981',
    accentDark: '#059669',
    modalBackdrop: 'rgba(0,0,0,0.75)',
    cardShadow: 0
  },
  light: {
    mode: 'light',
    statusBar: 'dark-content',
    bg: '#F8FAFC',
    surface: '#FFFFFF',
    surfaceAlt: '#E2E8F0',
    inputBg: '#F1F5F9',
    border: '#E2E8F0',
    borderStrong: '#CBD5E1',
    text: '#0F172A',
    textSecondary: '#334155',
    textMuted: '#475569',
    textSubtle: '#64748B',
    secondaryBtnBg: '#E2E8F0',
    secondaryBtnText: '#0F172A',
    accent: '#059669',
    accentDark: '#047857',
    modalBackdrop: 'rgba(15,23,42,0.48)',
    cardShadow: 0.08
  }
};

export default function App() {
  const systemScheme = useColorScheme();
  const [themeMode, setThemeMode] = useState(systemScheme === 'light' ? 'light' : 'dark');

  useEffect(() => {
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(THEME_STORAGE_KEY);
        if (saved === 'light' || saved === 'dark') {
          setThemeMode(saved);
        }
      } catch (e) {
        // ignore
      }
    })();
  }, []);

  const toggleTheme = async () => {
    const next = themeMode === 'dark' ? 'light' : 'dark';
    setThemeMode(next);
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, next);
    } catch (e) {
      // ignore
    }
  };

  const theme = THEMES[themeMode] || THEMES.dark;

  return (
    <SafeAreaProvider style={{ flex: 1 }}>
      <StatusBar barStyle={theme.statusBar} backgroundColor={theme.bg} />
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <CamScannerMain theme={theme} onToggleTheme={toggleTheme} />
      </View>
    </SafeAreaProvider>
  );
}

function CamScannerMain({ theme, onToggleTheme }) {
  const styles = useMemo(() => createStyles(theme), [theme]);
  // Navigation State: 'home' | 'camera' | 'crop' | 'enhance'
  const [currentScreen, setCurrentScreen] = useState('home');
  const [docTitle, setDocTitle] = useState('Document_001');
  const [pages, setPages] = useState([]);
  const storageHydratedRef = useRef(false);

  // Permanently save any scanned image (file URI or base64 data URI) into
  // FileSystem.documentDirectory so iOS/Android never wipes it between restarts.
  const persistImageFile = async (uri, base64, prefix = 'page') => {
    if (!PAGES_DIR) return uri;
    if (uri && uri.startsWith(PAGES_DIR)) return uri;
    try {
      await FileSystem.makeDirectoryAsync(PAGES_DIR, { intermediates: true });
      const fileName = `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.jpg`;
      const destUri = `${PAGES_DIR}${fileName}`;
      const b64Source =
        (base64 && base64.length > 32 ? base64 : null) ||
        (uri && uri.startsWith('data:') ? uri : null);
      if (b64Source) {
        const cleanB64 = b64Source.includes(',') ? b64Source.split(',')[1] : b64Source;
        await FileSystem.writeAsStringAsync(destUri, cleanB64, {
          encoding: FileSystem.EncodingType.Base64
        });
        return destUri;
      }
      if (uri && uri.startsWith('file://')) {
        await FileSystem.copyAsync({ from: uri, to: destUri });
        return destUri;
      }
      if (uri && uri.startsWith('http')) {
        const dl = await FileSystem.downloadAsync(uri, destUri);
        return dl.uri;
      }
      return uri;
    } catch (e) {
      return uri;
    }
  };

  // Hydrate saved document title, pages & free Pro scan count (Keychain + AsyncStorage) on startup
  useEffect(() => {
    (async () => {
      try {
        let keychainUsed = 0;
        let asyncUsed = 0;
        try {
          const kcRaw = await SecureStore.getItemAsync(FREE_PRO_SCANS_KEYCHAIN_KEY);
          if (kcRaw !== null) {
            const n = parseInt(kcRaw, 10);
            if (!Number.isNaN(n) && n >= 0) keychainUsed = n;
          }
        } catch (e) {
          // SecureStore unavailable on web or simulator fallback
        }
        const usedRaw = await AsyncStorage.getItem(FREE_PRO_SCANS_KEY);
        if (usedRaw !== null) {
          const n = parseInt(usedRaw, 10);
          if (!Number.isNaN(n) && n >= 0) asyncUsed = n;
        }
        const highestUsed = Math.min(FREE_PRO_SCANS_LIMIT, Math.max(keychainUsed, asyncUsed));
        if (highestUsed > 0) {
          setFreeProScansUsed(highestUsed);
          // Sync both stores so reinstalls preserve the exact count
          SecureStore.setItemAsync(FREE_PRO_SCANS_KEYCHAIN_KEY, String(highestUsed)).catch(() => {});
          AsyncStorage.setItem(FREE_PRO_SCANS_KEY, String(highestUsed)).catch(() => {});
        }
        const raw = await AsyncStorage.getItem(SAVED_DOC_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.docTitle && typeof parsed.docTitle === 'string') {
            setDocTitle(parsed.docTitle);
          }
          if (Array.isArray(parsed?.pages) && parsed.pages.length > 0) {
            const validPages = [];
            for (const p of parsed.pages) {
              if (!p?.uri) continue;
              if (p.uri.startsWith('file://')) {
                try {
                  const info = await FileSystem.getInfoAsync(p.uri);
                  if (!info.exists) continue;
                } catch (e) {
                  continue;
                }
              }
              validPages.push(p);
            }
            if (validPages.length > 0) {
              setPages(validPages);
            }
          }
        }
      } catch (e) {
        // ignore storage read error
      } finally {
        storageHydratedRef.current = true;
      }
    })();
  }, []);

  // Automatically persist pages metadata & docTitle whenever they change
  useEffect(() => {
    if (!storageHydratedRef.current) return;
    (async () => {
      try {
        const lightweightPages = pages.map((p) => ({
          ...p,
          base64: null,
          backBase64: null
        }));
        await AsyncStorage.setItem(
          SAVED_DOC_STORAGE_KEY,
          JSON.stringify({ docTitle, pages: lightweightPages })
        );
      } catch (e) {
        // ignore storage write error
      }
    })();
  }, [pages, docTitle]);

  // Active editing image & base64 representation
  const [rawImageUri, setRawImageUri] = useState(null);
  const [rawImageBase64, setRawImageBase64] = useState(null);
  const [rawImageSize, setRawImageSize] = useState({ width: 1000, height: 1400 });
  const [currentImageSize, setCurrentImageSize] = useState({ width: 1000, height: 1400 });
  const [enhanceBoxSize, setEnhanceBoxSize] = useState({ width: Math.round(SCREEN_WIDTH - 32), height: Math.round(Math.min(SCREEN_HEIGHT * 0.58, 480)) });
  const [flattenedImageUri, setFlattenedImageUri] = useState(null);
  const [flattenedImageBase64, setFlattenedImageBase64] = useState(null);
  const [currentImageUri, setCurrentImageUri] = useState(null);
  const [currentImageBase64, setCurrentImageBase64] = useState(null);
  const [imageLoading, setImageLoading] = useState(false);
  const [isAiProcessing, setIsAiProcessing] = useState(false);
  const [aiStatusText, setAiStatusText] = useState('');
  const [currentFilter, setCurrentFilter] = useState('original');
  const [filterAppliedOnServer, setFilterAppliedOnServer] = useState(false);
  const [rotationAngle, setRotationAngle] = useState(0);

  // FlatScan Pro (One-Time Purchase) + 3 Free Pro Scans Trial State
  const [isPro, setIsPro] = useState(false);
  const [freeProScansUsed, setFreeProScansUsed] = useState(0);
  const freeProScansLeft = Math.max(0, FREE_PRO_SCANS_LIMIT - freeProScansUsed);
  const hasProScanAccess = isPro || freeProScansLeft > 0;
  const pendingFreeProScanRef = useRef(false);
  const [proPrice, setProPrice] = useState(DEFAULT_PRO_PRICE);
  const [showPaywallModal, setShowPaywallModal] = useState(false);
  const [paywallFeature, setPaywallFeature] = useState('');
  const [isPurchasing, setIsPurchasing] = useState(false);
  const [paywallLegalView, setPaywallLegalView] = useState(null);
  const [standaloneLegalView, setStandaloneLegalView] = useState(null);

  // Watermark state with editable font size, opacity, rotation, color
  const [showWatermarkModal, setShowWatermarkModal] = useState(false);
  const [watermarkText, setWatermarkText] = useState('');
  const [watermarkFontSize, setWatermarkFontSize] = useState(38);
  const [watermarkOpacity, setWatermarkOpacity] = useState(0.25);
  const [watermarkRotation, setWatermarkRotation] = useState(-35);
  const [watermarkColor, setWatermarkColor] = useState('#FFFFFF');

  // Signature state with multi-stroke polyline
  const [showSignatureModal, setShowSignatureModal] = useState(false);
  const [signatureStrokes, setSignatureStrokes] = useState([]);
  const [currentStroke, setCurrentStroke] = useState([]);
  const [activeSignature, setActiveSignature] = useState(null);
  const [sigColor, setSigColor] = useState('#001F54');
  const currentStrokeRef = useRef([]);

  // Camera state
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraFacing, setCameraFacing] = useState('back');
  const [cameraFlash, setCameraFlash] = useState('off');
  const cameraRef = useRef(null);

  // 4-Corner Crop Canvas dimensions (Strictly bounded pixel dimensions)
  const CROP_BOX_W = Math.round(SCREEN_WIDTH - 32);
  const CROP_BOX_H = Math.round(Math.min(SCREEN_HEIGHT * 0.58, 480));

  const [corners, setCorners] = useState([
    { x: 30, y: 30 },
    { x: CROP_BOX_W - 30, y: 30 },
    { x: CROP_BOX_W - 30, y: CROP_BOX_H - 30 },
    { x: 30, y: CROP_BOX_H - 30 }
  ]);
  const cornersRef = useRef(corners);
  cornersRef.current = corners;

  const [activeHandle, setActiveHandle] = useState(-1);
  const startCornersRef = useRef(corners);
  const cornersDetectedRef = useRef(false);

  // ID Card Dual-Sided state
  const [idCaptureSide, setIdCaptureSide] = useState('front');
  const [isCapturingId, setIsCapturingId] = useState(false);
  const [idFrontUri, setIdFrontUri] = useState(null);
  const [idFrontBase64, setIdFrontBase64] = useState(null);
  const [idBackUri, setIdBackUri] = useState(null);
  const [idBackBase64, setIdBackBase64] = useState(null);

  // Exact ISO/IEC 7810 ID-1 Card Cutout Geometry (85.6mm x 53.98mm = 1.5858:1)
  const ID_CARD_RATIO = 85.6 / 53.98;
  const ID_FRAME_W = Math.round(SCREEN_WIDTH - 40);
  const ID_FRAME_H = Math.round(ID_FRAME_W / ID_CARD_RATIO);
  const ID_FRAME_X = Math.round((SCREEN_WIDTH - ID_FRAME_W) / 2);
  const ID_FRAME_Y = Math.round((SCREEN_HEIGHT - ID_FRAME_H) / 2);

  const [isExporting, setIsExporting] = useState(false);
  const [previewPageIndex, setPreviewPageIndex] = useState(null);
  const [editingPageIndex, setEditingPageIndex] = useState(null);

  // ==========================================
  // Helper: Reliable Base64 Retrieval (Triple Fallback)
  // ==========================================
  const getBase64ForUri = async (uri, fallbackBase64) => {
    if (fallbackBase64) {
      return fallbackBase64.startsWith('data:')
        ? fallbackBase64
        : `data:image/jpeg;base64,${fallbackBase64}`;
    }
    if (!uri) return '';
    if (uri.startsWith('data:')) return uri;

    try {
      let targetUri = uri;
      if (uri.startsWith('http://') || uri.startsWith('https://')) {
        if (FileSystem.cacheDirectory) {
          const tempPath = `${FileSystem.cacheDirectory}flatscan_b64_${Date.now()}.jpg`;
          const dl = await FileSystem.downloadAsync(uri, tempPath);
          targetUri = dl.uri;
        }
      }
      const b64 = await FileSystem.readAsStringAsync(targetUri, {
        encoding: FileSystem.EncodingType.Base64
      });
      return `data:image/jpeg;base64,${b64}`;
    } catch (e1) {
      return uri;
    }
  };

  // ==========================================
  // Purchases & Coordinate Mapping
  // ==========================================
  useEffect(() => {
    // Non-blocking warm-up ping for HTTPS OpenCV Space (never hits local network)
    if (CLOUD_API_URL && CLOUD_API_URL.startsWith('https://')) {
      fetch(`${CLOUD_API_URL}/api/mobile/health`).catch(() => {});
    }
    (async () => {
      await initPurchases();
      const unlocked = await checkProStatus();
      setIsPro(unlocked);
      const offering = await fetchProOffering();
      if (offering?.priceString) {
        setProPrice(offering.priceString);
      }
    })();
  }, []);

  const openPaywall = (featureLabel = '') => {
    setPaywallFeature(featureLabel);
    setPaywallLegalView(null);
    setShowPaywallModal(true);
  };

  const handleOpenLegal = async (docType, insidePaywall = false) => {
    const url = docType === 'privacy' ? PRIVACY_POLICY_URL : TERMS_OF_USE_URL;
    if (url && url.startsWith('http')) {
      try {
        await Linking.openURL(url);
        return;
      } catch (e) {
        // Fallback to built-in offline legal reader
      }
    }
    if (insidePaywall) {
      setPaywallLegalView(docType);
    } else {
      setStandaloneLegalView(docType);
    }
  };

  const consumeFreeProScan = () => {
    if (isPro) return;
    setFreeProScansUsed((prev) => {
      const next = Math.min(FREE_PRO_SCANS_LIMIT, prev + 1);
      SecureStore.setItemAsync(FREE_PRO_SCANS_KEYCHAIN_KEY, String(next)).catch(() => {});
      AsyncStorage.setItem(FREE_PRO_SCANS_KEY, String(next)).catch(() => {});
      return next;
    });
  };

  const requirePro = (featureLabel, onAllowed) => {
    if (isPro) {
      onAllowed();
    } else {
      openPaywall(featureLabel);
    }
  };

  const requireProOrFreeScan = (featureLabel, onAllowed) => {
    if (hasProScanAccess) {
      onAllowed();
    } else {
      openPaywall(featureLabel);
    }
  };

  const handlePurchasePro = async () => {
    setIsPurchasing(true);
    try {
      const res = await purchasePro();
      if (res.success) {
        setIsPro(true);
        setShowPaywallModal(false);
        Alert.alert('Welcome to FlatScan Pro!', 'All Pro features are now unlocked forever.');
      } else if (!res.cancelled && res.message) {
        Alert.alert('FlatScan Pro', res.message);
      }
    } finally {
      setIsPurchasing(false);
    }
  };

  const handleRestorePurchases = async () => {
    setIsPurchasing(true);
    try {
      const res = await restoreProPurchases();
      if (res.success) {
        setIsPro(true);
        setShowPaywallModal(false);
      }
      if (res.message) {
        Alert.alert('Restore Purchases', res.message);
      }
    } finally {
      setIsPurchasing(false);
    }
  };

  // Compute exact displayed image rectangle inside CROP_BOX_W x CROP_BOX_H for resizeMode="contain"
  const getRenderedImageRect = (imgW, imgH) => {
    const safeW = imgW || CROP_BOX_W;
    const safeH = imgH || CROP_BOX_H;
    const scale = Math.min(CROP_BOX_W / safeW, CROP_BOX_H / safeH);
    const drawW = safeW * scale;
    const drawH = safeH * scale;
    const offsetX = (CROP_BOX_W - drawW) / 2;
    const offsetY = (CROP_BOX_H - drawH) / 2;
    return { offsetX, offsetY, drawW, drawH };
  };

  const applyNormalizedCorners = (normCorners, imgW, imgH) => {
    const { offsetX, offsetY, drawW, drawH } = getRenderedImageRect(imgW, imgH);
    const mapped = normCorners.map(([nx, ny]) => ({
      x: Math.round(Math.max(8, Math.min(CROP_BOX_W - 8, offsetX + nx * drawW))),
      y: Math.round(Math.max(8, Math.min(CROP_BOX_H - 8, offsetY + ny * drawH)))
    }));
    setCorners(mapped);
  };

  const getNormalizedCornersFromBox = (boxCorners, imgW, imgH) => {
    const { offsetX, offsetY, drawW, drawH } = getRenderedImageRect(imgW, imgH);
    return boxCorners.map((pt) => [
      Math.max(0, Math.min(1, (pt.x - offsetX) / Math.max(drawW, 1))),
      Math.max(0, Math.min(1, (pt.y - offsetY) / Math.max(drawH, 1)))
    ]);
  };

  const runOnDeviceAutoDetect = async (uri, imgW, imgH) => {
    const w = imgW || rawImageSize.width;
    const h = imgH || rawImageSize.height;
    cornersDetectedRef.current = false;
    resetCropCorners(w, h, 0.04);

    try {
      let localUri = uri;
      if (localUri && localUri.startsWith('http') && FileSystem.cacheDirectory) {
        const dlPath = `${FileSystem.cacheDirectory}flatscan_det_${Date.now()}.jpg`;
        const dl = await FileSystem.downloadAsync(localUri, dlPath);
        localUri = dl.uri;
      }
      if (!localUri) return;
      setIsAiProcessing(true);
      setAiStatusText('Auto-detecting document edges...');

      // 1. Primary: HTTPS OpenCV Cloud API (Hugging Face Space) if configured
      if (CLOUD_API_URL && CLOUD_API_URL.startsWith('https://')) {
        try {
          const compact = await ImageManipulator.manipulateAsync(
            localUri,
            [{ resize: { width: 900 } }],
            { compress: 0.82, format: ImageManipulator.SaveFormat.JPEG, base64: true }
          );
          if (compact?.base64) {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 20000);
            const res = await fetch(`${CLOUD_API_URL}/api/mobile/detect`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ image: `data:image/jpeg;base64,${compact.base64}` }),
              signal: controller.signal
            });
            clearTimeout(timer);
            const json = await res.json();
            if (json && json.success && Array.isArray(json.normalized_corners) && json.normalized_corners.length === 4) {
              const detW = json.width || w;
              const detH = json.height || h;
              setRawImageSize({ width: detW, height: detH });
              setCurrentImageSize({ width: detW, height: detH });
              cornersDetectedRef.current = true;
              applyNormalizedCorners(json.normalized_corners, detW, detH);
              return;
            }
          }
        } catch (cloudErr) {
          // Seamless fallback to on-device detector below if offline or waking up
        }
      }

      // 2. Fallback: 100% On-Device Pure-JS Edge Detector (offline)
      const detected = await detectDocumentCornersFromUri(localUri, ImageManipulator);
      if (detected && detected.length === 4) {
        cornersDetectedRef.current = true;
        applyNormalizedCorners(detected, w, h);
      }
    } catch (e) {
      // Keep clean default 4% frame if detection fails
    } finally {
      setIsAiProcessing(false);
      setAiStatusText('');
    }
  };

  const openImageInCropEditor = (uri, base64, width, height) => {
    const w = width || 1000;
    const h = height || 1400;
    cornersDetectedRef.current = false;
    pendingFreeProScanRef.current = false;
    setRawImageUri(uri);
    setRawImageBase64(base64 || null);
    setRawImageSize({ width: w, height: h });
    setCurrentImageSize({ width: w, height: h });
    setFlattenedImageUri(null);
    setFlattenedImageBase64(null);
    setCurrentImageUri(uri);
    setCurrentImageBase64(base64 || null);
    setFilterAppliedOnServer(false);
    setActiveSignature(null);
    setEditingPageIndex(null);
    setCurrentScreen('crop');
    // Smart auto-detection runs automatically by default for Pro & 3 Free Pro Scans
    if (hasProScanAccess) {
      runOnDeviceAutoDetect(uri, w, h);
    } else {
      resetCropCorners(w, h, 0.04);
    }
  };

  // Option 2: Native On-Device Scanner (Apple VisionKit on iOS / Google ML Kit on Android)
  const handleSmartOnDeviceScan = async () => {
    if (!NativeDocumentScanner || !NativeDocumentScanner.scanDocument) {
      Alert.alert(
        'Smart Auto-Scan',
        'On-device Smart Auto-Scan is available in the standalone app build. You can use "Open Camera" to scan right now.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Camera', onPress: handleLaunchNativeCamera }
        ]
      );
      return;
    }

    try {
      const camPerm = await ImagePicker.requestCameraPermissionsAsync();
      if (!camPerm.granted) {
        Alert.alert(
          'Camera Permission Needed',
          'FlatScan needs camera access to scan documents. Please enable Camera in Settings.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: () => Linking.openSettings() }
          ]
        );
        return;
      }

      const { scannedImages, status } = await NativeDocumentScanner.scanDocument({
        maxNumPages: 1,
        letUserAdjustCrop: true,
        responseType: 'imageFilePath'
      });

      if (status === 'success' && scannedImages && scannedImages.length > 0) {
        if (scannedImages.length === 1) {
          pendingFreeProScanRef.current = !isPro;
          const scannedUri = scannedImages[0];
          Image.getSize(
            scannedUri,
            (w, h) => {
              setRawImageSize({ width: w, height: h });
              setCurrentImageSize({ width: w, height: h });
            },
            () => {}
          );
          const b64DataUri = await getBase64ForUri(scannedUri, null);
          setRawImageUri(scannedUri);
          setRawImageBase64(b64DataUri);
          setFlattenedImageUri(scannedUri);
          setFlattenedImageBase64(b64DataUri);
          setCurrentImageUri(scannedUri);
          setCurrentImageBase64(b64DataUri);
          setFilterAppliedOnServer(false);
          setCurrentFilter('original');
          setRotationAngle(0);
          setActiveSignature(null);
          setEditingPageIndex(null);
          setCurrentScreen('enhance');
        } else {
          // User scanned multiple pages in one Smart Auto-Scan session -> persist & add all pages
          const newPages = await Promise.all(
            scannedImages.map(async (uri, idx) => {
              const savedUri = await persistImageFile(uri, null, `scan_${idx}`);
              return {
                id: `page_${Date.now()}_${idx}`,
                uri: savedUri,
                base64: null,
                filter: 'original',
                filterBaked: false,
                rotation: 0,
                watermark: ''
              };
            })
          );
          setPages((prev) => [...prev, ...newPages]);
          consumeFreeProScan();
          setCurrentScreen('home');
          Alert.alert(
            'Pages Added',
            `Added ${newPages.length} scanned pages to your document.`
          );
        }
      }
    } catch (err) {
      Alert.alert('Scanner Error', err.message || 'Unable to launch native document scanner.');
    }
  };

  // ==========================================
  // Camera & Image Acquisition
  // ==========================================
  const handleStartInAppCamera = async () => {
    try {
      if (!permission?.granted) {
        const res = await requestPermission();
        if (!res.granted) {
          Alert.alert(
            'Camera Permission',
            'In-app camera permission was not granted. Opening the native system camera instead.',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Open System Camera', onPress: handleLaunchNativeCamera }
            ]
          );
          return;
        }
      }
      setCurrentScreen('camera');
    } catch (e) {
      handleLaunchNativeCamera();
    }
  };

  const handleLaunchNativeCamera = async () => {
    try {
      const camPerm = await ImagePicker.requestCameraPermissionsAsync();
      if (!camPerm.granted) {
        Alert.alert(
          'Camera Permission Needed',
          'FlatScan needs camera access to scan documents. Please enable Camera in Settings.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: () => Linking.openSettings() }
          ]
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.92,
        base64: true
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        openImageInCropEditor(asset.uri, asset.base64 || null, asset.width, asset.height);
      }
    } catch (err) {
      Alert.alert('Camera Error', err.message || 'Unable to open camera.');
    }
  };

  const handleCapturePhoto = async () => {
    if (cameraRef.current) {
      try {
        const photo = await cameraRef.current.takePictureAsync({
          quality: 0.92,
          skipProcessing: false,
          base64: true
        });
        if (photo && photo.uri) {
          openImageInCropEditor(photo.uri, photo.base64 || null, photo.width, photo.height);
        }
      } catch (err) {
        Alert.alert('Capture Issue', 'Switching to high-resolution system camera.', [
          { text: 'OK', onPress: handleLaunchNativeCamera }
        ]);
      }
    } else {
      handleLaunchNativeCamera();
    }
  };

  const handlePickFromGallery = async () => {
    try {
      const libPerm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!libPerm.granted) {
        Alert.alert(
          'Photo Library Permission Needed',
          'FlatScan needs photo library access to import documents. Please enable Photos in Settings.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: () => Linking.openSettings() }
          ]
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.92,
        base64: true
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        openImageInCropEditor(asset.uri, asset.base64 || null, asset.width, asset.height);
      }
    } catch (err) {
      Alert.alert('Gallery Error', err.message || 'Unable to open photo library.');
    }
  };

  const loadSampleDocument = () => {
    const sampleUri =
      'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=1200&q=80';
    openImageInCropEditor(sampleUri, null, 1200, 800);
  };

  // ==========================================
  // 4-Corner Draggable Crop Handles
  // ==========================================
  const resetCropCorners = (imgW, imgH, insetFrac = 0) => {
    const w = imgW || rawImageSize.width;
    const h = imgH || rawImageSize.height;
    const { offsetX, offsetY, drawW, drawH } = getRenderedImageRect(w, h);
    const padX = Math.round(drawW * insetFrac);
    const padY = Math.round(drawH * insetFrac);
    const x0 = Math.max(4, Math.round(offsetX + padX));
    const x1 = Math.min(CROP_BOX_W - 4, Math.round(offsetX + drawW - padX));
    const y0 = Math.max(4, Math.round(offsetY + padY));
    const y1 = Math.min(CROP_BOX_H - 4, Math.round(offsetY + drawH - padY));
    setCorners([
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 }
    ]);
  };

  const handleSelectAllCrop = () => {
    resetCropCorners(rawImageSize.width, rawImageSize.height, 0);
  };

  const createPanResponder = (index) =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        setActiveHandle(index);
        startCornersRef.current = JSON.parse(JSON.stringify(cornersRef.current));
      },
      onPanResponderMove: (evt, gestureState) => {
        const start = startCornersRef.current[index];
        if (!start) return;
        const newX = Math.max(8, Math.min(CROP_BOX_W - 8, start.x + gestureState.dx));
        const newY = Math.max(8, Math.min(CROP_BOX_H - 8, start.y + gestureState.dy));
        setCorners((prev) => {
          const next = [...prev];
          next[index] = { x: Math.round(newX), y: Math.round(newY) };
          return next;
        });
      },
      onPanResponderRelease: () => {
        setActiveHandle(-1);
      }
    });

  const panResponders = [
    useRef(createPanResponder(0)).current,
    useRef(createPanResponder(1)).current,
    useRef(createPanResponder(2)).current,
    useRef(createPanResponder(3)).current
  ];

  const handleConfirmCrop = async () => {
    setRotationAngle(0);
    const sourceUri = rawImageUri || currentImageUri;
    const sourceB64 = rawImageBase64 || currentImageBase64;
    const normCorners = getNormalizedCornersFromBox(
      cornersRef.current,
      rawImageSize.width,
      rawImageSize.height
    );

    // 1. Primary (Pro / Free Pro Scan): HTTPS OpenCV Cloud API for true 4-point straightening + dewarp
    try {
      setIsAiProcessing(true);
      setAiStatusText(hasProScanAccess && CLOUD_API_URL ? 'Straightening document...' : 'Cropping document...');
      let localUri = sourceUri;
      if (localUri && localUri.startsWith('http') && FileSystem.cacheDirectory) {
        const dlPath = `${FileSystem.cacheDirectory}flatscan_src_${Date.now()}.jpg`;
        const dl = await FileSystem.downloadAsync(localUri, dlPath);
        localUri = dl.uri;
      }

      if (localUri) {
        if (hasProScanAccess && CLOUD_API_URL && CLOUD_API_URL.startsWith('https://')) {
          try {
            const prepared = await ImageManipulator.manipulateAsync(
              localUri,
              [{ resize: { width: 1600 } }],
              { compress: 0.9, format: ImageManipulator.SaveFormat.JPEG, base64: true }
            );
            if (prepared?.base64) {
              const controller = new AbortController();
              const timer = setTimeout(() => controller.abort(), 22000);
              const res = await fetch(`${CLOUD_API_URL}/api/mobile/process`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  image: `data:image/jpeg;base64,${prepared.base64}`,
                  normalized_corners: normCorners,
                  dewarp: true,
                  deskew: true,
                  flatten_wrinkles: false,
                  filter: 'original'
                }),
                signal: controller.signal
              });
              clearTimeout(timer);
              const json = await res.json();
              if (json && json.success && json.image) {
                pendingFreeProScanRef.current = !isPro;
                if (json.width && json.height) {
                  setCurrentImageSize({ width: json.width, height: json.height });
                }
                setFlattenedImageUri(json.image);
                setFlattenedImageBase64(json.image);
                setCurrentImageUri(json.image);
                setCurrentImageBase64(json.image);
                setCurrentFilter('original');
                setFilterAppliedOnServer(false);
                setCurrentScreen('enhance');
                return;
              }
            }
          } catch (cloudErr) {
            // Seamless fallback to on-device crop below if offline
          }
        }

        // 2. Fallback: Real on-device pixel crop to the user's 4-corner selection (100% offline)
        const upright = await ImageManipulator.manipulateAsync(localUri, [], {
          compress: 1,
          format: ImageManipulator.SaveFormat.JPEG
        });

        const xs = normCorners.map((c) => c[0]);
        const ys = normCorners.map((c) => c[1]);
        const minX = Math.max(0, Math.min(...xs));
        const maxX = Math.min(1, Math.max(...xs));
        const minY = Math.max(0, Math.min(...ys));
        const maxY = Math.min(1, Math.max(...ys));

        const originX = Math.round(minX * upright.width);
        const originY = Math.round(minY * upright.height);
        const cropW = Math.max(40, Math.min(upright.width - originX, Math.round((maxX - minX) * upright.width)));
        const cropH = Math.max(40, Math.min(upright.height - originY, Math.round((maxY - minY) * upright.height)));

        const cropped = await ImageManipulator.manipulateAsync(
          upright.uri,
          [{ crop: { originX, originY, width: cropW, height: cropH } }],
          {
            compress: 0.94,
            format: ImageManipulator.SaveFormat.JPEG,
            base64: true
          }
        );

        const croppedB64 = cropped.base64 ? `data:image/jpeg;base64,${cropped.base64}` : null;
        setCurrentImageSize({ width: cropped.width, height: cropped.height });
        setFlattenedImageUri(cropped.uri);
        setFlattenedImageBase64(croppedB64);
        setCurrentImageUri(cropped.uri);
        setCurrentImageBase64(croppedB64);
        setCurrentFilter('original');
        setFilterAppliedOnServer(false);
        setCurrentScreen('enhance');
        return;
      }
    } catch (cropErr) {
      // Fallback if crop fails on an unusual URI
    } finally {
      setIsAiProcessing(false);
      setAiStatusText('');
    }

    setFlattenedImageUri(sourceUri);
    setFlattenedImageBase64(sourceB64);
    setCurrentImageUri(sourceUri);
    setCurrentImageBase64(sourceB64);
    setCurrentFilter('original');
    setFilterAppliedOnServer(false);
    setCurrentScreen('enhance');
  };

  const handleSelectFilter = (filterId) => {
    const filterDef = FILTERS.find((f) => f.id === filterId);
    if (filterDef?.pro && !isPro) {
      openPaywall(`${filterDef.name} Filter`);
      return;
    }

    setCurrentFilter(filterId);
    setFilterAppliedOnServer(false);
    if (flattenedImageUri) {
      setCurrentImageUri(flattenedImageUri);
      setCurrentImageBase64(flattenedImageBase64);
    }
  };

  // ==========================================
  // Enhancement Studio & Page Management
  // ==========================================
  const handleSavePage = async () => {
    const savedUri = await persistImageFile(currentImageUri, currentImageBase64, 'page');
    const pageData = {
      id: editingPageIndex !== null && pages[editingPageIndex] ? pages[editingPageIndex].id : 'page_' + Date.now(),
      uri: savedUri,
      base64: null,
      width: currentImageSize.width,
      height: currentImageSize.height,
      filter: currentFilter,
      filterBaked: filterAppliedOnServer,
      rotation: rotationAngle,
      watermark: watermarkText,
      watermarkFontSize,
      watermarkOpacity,
      watermarkRotation,
      watermarkColor,
      signature: activeSignature ? [...activeSignature] : null,
      sigColor
    };

    if (editingPageIndex !== null) {
      setPages((prev) => prev.map((item, i) => (i === editingPageIndex ? pageData : item)));
      setEditingPageIndex(null);
      setCurrentScreen('home');
      Alert.alert('Page Updated', 'Your changes have been saved on-device.');
    } else {
      if (pendingFreeProScanRef.current) {
        consumeFreeProScan();
        pendingFreeProScanRef.current = false;
      }
      setPages((prev) => [...prev, pageData]);
      setCurrentScreen('home');
      Alert.alert('Page Saved', 'Document page has been saved on-device.');
    }
  };

  const handleEditSavedPage = (index) => {
    const page = pages[index];
    if (!page || page.isIdCard || page.isIdCardA4) return;
    setCurrentImageUri(page.uri);
    setCurrentImageBase64(page.base64 || null);
    setCurrentFilter(page.filter || 'magic');
    setRotationAngle(page.rotation || 0);
    setWatermarkText(page.watermark || '');
    setWatermarkFontSize(page.watermarkFontSize || 38);
    setWatermarkOpacity(page.watermarkOpacity ?? 0.25);
    setWatermarkRotation(page.watermarkRotation ?? -35);
    setWatermarkColor(page.watermarkColor || '#FFFFFF');
    setActiveSignature(page.signature ? [...page.signature] : null);
    setSignatureStrokes(page.signature ? [...page.signature] : []);
    setSigColor(page.sigColor || '#001F54');
    setEditingPageIndex(index);
    setPreviewPageIndex(null);
    setCurrentScreen('enhance');
  };

  const handleDeletePage = (index) => {
    const toRemove = pages[index];
    if (toRemove && PAGES_DIR) {
      if (toRemove.uri && toRemove.uri.startsWith(PAGES_DIR)) {
        FileSystem.deleteAsync(toRemove.uri, { idempotent: true }).catch(() => {});
      }
      if (toRemove.backUri && toRemove.backUri.startsWith(PAGES_DIR)) {
        FileSystem.deleteAsync(toRemove.backUri, { idempotent: true }).catch(() => {});
      }
    }
    setPages((prev) => {
      const next = prev.filter((_, i) => i !== index);
      if (previewPageIndex !== null) {
        if (next.length === 0) {
          setPreviewPageIndex(null);
        } else if (previewPageIndex >= next.length) {
          setPreviewPageIndex(next.length - 1);
        }
      }
      return next;
    });
  };

  // ==========================================
  // ID Card Exact-Dimension Scanner (ISO ID-1: 85.6 x 54 mm)
  // ==========================================
  const pickIdCardSide = async (side, forceFrameBox = false) => {
    setIdCaptureSide(side);

    const camPerm = await ImagePicker.requestCameraPermissionsAsync();
    if (!camPerm.granted) {
      Alert.alert(
        'Camera Permission Needed',
        'FlatScan needs camera access to scan your ID card. Please enable Camera in Settings.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Settings', onPress: () => Linking.openSettings() }
        ]
      );
      return;
    }

    // 1. In standalone/TestFlight builds, launch native on-device Smart Scanner directly
    //    (No React Native Modal is open, so iOS UIKit never deadlocks!)
    if (!forceFrameBox && NativeDocumentScanner && NativeDocumentScanner.scanDocument) {
      try {
        const { scannedImages, status } = await NativeDocumentScanner.scanDocument({
          maxNumPages: 2,
          letUserAdjustCrop: true,
          responseType: 'imageFilePath'
        });

        if (status === 'success' && scannedImages && scannedImages.length > 0) {
          if (scannedImages.length >= 2 && side === 'front') {
            const frontB64 = await getBase64ForUri(scannedImages[0], null);
            const backB64 = await getBase64ForUri(scannedImages[1], null);
            setIdFrontUri(scannedImages[0]);
            setIdFrontBase64(frontB64);
            setIdBackUri(scannedImages[1]);
            setIdBackBase64(backB64);
          } else {
            const uri = scannedImages[0];
            const b64 = await getBase64ForUri(uri, null);
            if (side === 'front') {
              setIdFrontUri(uri);
              setIdFrontBase64(b64);
            } else {
              setIdBackUri(uri);
              setIdBackBase64(b64);
            }
          }
        }
      } catch (err) {
        Alert.alert('Scanner Error', err.message || 'Unable to scan ID card.');
      }
      return;
    }

    // 2. Fallback / Frame Box mode: open exact-dimension ID cutout viewfinder
    setCurrentScreen('idcamera');
  };

  const handleCaptureIdCard = async () => {
    if (!cameraRef.current || isCapturingId) return;
    setIsCapturingId(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.95,
        skipProcessing: false
      });

      if (!photo || !photo.uri) {
        setIsCapturingId(false);
        return;
      }

      // 1. Normalize EXIF orientation first so upright portrait always has height > width
      const upright = await ImageManipulator.manipulateAsync(photo.uri, [], {
        compress: 1,
        format: ImageManipulator.SaveFormat.JPEG
      });

      // 2. Compute exact crop box in upright photo coordinates matching the on-screen cutout
      const photoW = upright.width || photo.width || 3024;
      const photoH = upright.height || photo.height || 4032;
      const scale = Math.max(SCREEN_WIDTH / photoW, SCREEN_HEIGHT / photoH);
      const displayedW = photoW * scale;
      const displayedH = photoH * scale;
      const offsetX = (displayedW - SCREEN_WIDTH) / 2;
      const offsetY = (displayedH - SCREEN_HEIGHT) / 2;

      const originX = Math.max(0, Math.round((ID_FRAME_X + offsetX) / scale));
      const originY = Math.max(0, Math.round((ID_FRAME_Y + offsetY) / scale));
      const cropW = Math.max(50, Math.min(photoW - originX, Math.round(ID_FRAME_W / scale)));
      const cropH = Math.max(50, Math.min(photoH - originY, Math.round(ID_FRAME_H / scale)));

      let finalUri = null;
      let finalB64 = null;

      // 3. Primary: Send padded cutout region to Azure OpenCV API to auto-detect the
      // exact 4 corners of the ID card, remove desk margins, and perspective-straighten it
      if (CLOUD_API_URL && CLOUD_API_URL.startsWith('https://')) {
        try {
          const padX = Math.round(cropW * 0.14);
          const padY = Math.round(cropH * 0.22);
          const pOriginX = Math.max(0, originX - padX);
          const pOriginY = Math.max(0, originY - padY);
          const pCropW = Math.max(80, Math.min(photoW - pOriginX, cropW + padX * 2));
          const pCropH = Math.max(80, Math.min(photoH - pOriginY, cropH + padY * 2));

          const padded = await ImageManipulator.manipulateAsync(
            upright.uri,
            [
              { crop: { originX: pOriginX, originY: pOriginY, width: pCropW, height: pCropH } },
              { resize: { width: 1200 } }
            ],
            {
              compress: 0.9,
              format: ImageManipulator.SaveFormat.JPEG,
              base64: true
            }
          );

          if (padded?.base64) {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 22000);
            const res = await fetch(`${CLOUD_API_URL}/api/mobile/process`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                image: `data:image/jpeg;base64,${padded.base64}`,
                dewarp: false,
                deskew: true,
                flatten_wrinkles: false,
                filter: 'original'
              }),
              signal: controller.signal
            });
            clearTimeout(timer);
            const json = await res.json();
            if (json && json.success && json.image && json.width && json.height) {
              const aspect = json.width / Math.max(json.height, 1);
              // Sanity check: valid landscape ID card proportions (~1.586:1)
              if (aspect >= 1.2 && aspect <= 2.1) {
                finalUri = json.image;
                finalB64 = json.image;
              }
            }
          }
        } catch (cloudErr) {
          // Seamless fallback to exact guided-frame crop below if offline
        }
      }

      // 4. Fallback: Exact guided green-frame crop (100% offline)
      if (!finalUri) {
        const cropped = await ImageManipulator.manipulateAsync(
          upright.uri,
          [{ crop: { originX, originY, width: cropW, height: cropH } }],
          {
            compress: 0.94,
            format: ImageManipulator.SaveFormat.JPEG,
            base64: true
          }
        );
        finalUri = cropped.uri;
        finalB64 = cropped.base64 ? `data:image/jpeg;base64,${cropped.base64}` : null;
      }

      if (idCaptureSide === 'front') {
        setIdFrontUri(finalUri);
        setIdFrontBase64(finalB64);
      } else {
        setIdBackUri(finalUri);
        setIdBackBase64(finalB64);
      }

      setCurrentScreen('idcard');
    } catch (err) {
      Alert.alert('Capture Error', err.message || 'Could not capture ID card. Please try again.');
    } finally {
      setIsCapturingId(false);
    }
  };

  const handleSmartScanIdCard = async () => {
    if (!NativeDocumentScanner || !NativeDocumentScanner.scanDocument) {
      Alert.alert(
        'Smart Auto-Scan',
        'Align your ID card inside the green frame and tap the shutter button to capture.'
      );
      return;
    }

    try {
      const camPerm = await ImagePicker.requestCameraPermissionsAsync();
      if (!camPerm.granted) {
        Alert.alert(
          'Camera Permission Needed',
          'FlatScan needs camera access to scan documents. Please enable Camera in Settings.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: () => Linking.openSettings() }
          ]
        );
        return;
      }

      const { scannedImages, status } = await NativeDocumentScanner.scanDocument({
        maxNumPages: 1,
        letUserAdjustCrop: true,
        responseType: 'imageFilePath'
      });

      if (status === 'success' && scannedImages && scannedImages.length > 0) {
        const uri = scannedImages[0];
        const b64 = await getBase64ForUri(uri, null);
        if (idCaptureSide === 'front') {
          setIdFrontUri(uri);
          setIdFrontBase64(b64);
        } else {
          setIdBackUri(uri);
          setIdBackBase64(b64);
        }
        setCurrentScreen('idcard');
      }
    } catch (err) {
      Alert.alert('Scanner Error', err.message || 'Unable to launch Smart Auto-Scan.');
    }
  };

  const handleSaveIdCard = async () => {
    if (!idFrontUri) {
      Alert.alert('Scan Front Side', 'Please scan at least the Front side of the ID card.');
      return;
    }

    const savedFrontUri = await persistImageFile(idFrontUri, idFrontBase64, 'id_front');
    const savedBackUri = idBackUri
      ? await persistImageFile(idBackUri, idBackBase64, 'id_back')
      : null;

    const idCardPage = {
      id: 'idcard_' + Date.now(),
      uri: savedFrontUri,
      base64: null,
      backUri: savedBackUri,
      backBase64: null,
      isIdCard: true,
      filter: 'original'
    };

    consumeFreeProScan();
    setPages((prev) => [...prev, idCardPage]);
    setIdFrontUri(null);
    setIdFrontBase64(null);
    setIdBackUri(null);
    setIdBackBase64(null);
    setCurrentScreen('home');
    Alert.alert(
      'ID Card Saved',
      'Saved on-device at exact ID card dimensions.'
    );
  };

  // ==========================================
  // Signature Pad Drawing (Multi-stroke Polyline)
  // ==========================================
  const sigPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        currentStrokeRef.current = [{ x: Math.round(locationX), y: Math.round(locationY) }];
        setCurrentStroke([...currentStrokeRef.current]);
      },
      onPanResponderMove: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        currentStrokeRef.current.push({ x: Math.round(locationX), y: Math.round(locationY) });
        setCurrentStroke([...currentStrokeRef.current]);
      },
      onPanResponderRelease: () => {
        if (currentStrokeRef.current.length > 0) {
          const completed = [...currentStrokeRef.current];
          setSignatureStrokes((prev) => [...prev, completed]);
          currentStrokeRef.current = [];
          setCurrentStroke([]);
        }
      }
    })
  ).current;

  const handleApplySignature = () => {
    if (signatureStrokes.length === 0) {
      Alert.alert('No Signature', 'Please sign on the pad first.');
      return;
    }
    setActiveSignature([...signatureStrokes]);
    setShowSignatureModal(false);
  };

  // ==========================================
  // Export as High-Res Image (JPEG) — Save to Photos / Share
  // ==========================================
  const handleExportImage = async (targetIndex = null) => {
    if (pages.length === 0) {
      Alert.alert('No Pages', 'Please scan or add at least one page to export an image.');
      return;
    }

    // If multi-page and called from Home bar without a specific page index, let user pick which page
    if (targetIndex === null && pages.length > 1) {
      const buttons = pages.slice(0, 6).map((_, idx) => ({
        text: `Page ${idx + 1}`,
        onPress: () => handleExportImage(idx)
      }));
      buttons.push({ text: 'Cancel', style: 'cancel' });
      Alert.alert(
        'Export Page as Image',
        'Choose a page to save to Photos or share as JPEG (or tap any page thumbnail to preview & export).',
        buttons
      );
      return;
    }

    const idx = targetIndex !== null ? targetIndex : 0;
    const page = pages[idx];
    if (!page) return;

    setIsExporting(true);
    try {
      let localUri = page.uri;
      if (localUri && localUri.startsWith('http') && FileSystem.cacheDirectory) {
        const dlPath = `${FileSystem.cacheDirectory}flatscan_img_${Date.now()}.jpg`;
        const dl = await FileSystem.downloadAsync(localUri, dlPath);
        localUri = dl.uri;
      }

      const actions = [];
      const rot = ((page.rotation || 0) % 360 + 360) % 360;
      if (rot !== 0) {
        actions.push({ rotate: rot });
      }

      const filterMatrix =
        page.filter && page.filter !== 'original' && !page.filterAppliedOnServer
          ? FILTER_COLOR_MATRICES[page.filter]
          : null;

      // Resize slightly only when baking a pure-JS ColorMatrix filter for fast <300ms encoding
      if (filterMatrix) {
        actions.push({ resize: { width: 1400 } });
      }

      const manipulated = await ImageManipulator.manipulateAsync(localUri, actions, {
        compress: 0.94,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: Boolean(filterMatrix)
      });

      const safeTitle = (docTitle || 'FlatScan_Document').replace(/[^a-zA-Z0-9_\- ]/g, '').trim() || 'FlatScan_Document';
      const suffix = pages.length > 1 ? `_Page${idx + 1}` : '';
      let finalUri = manipulated.uri;

      if (FileSystem.cacheDirectory) {
        const namedPath = `${FileSystem.cacheDirectory}${safeTitle}${suffix}.jpg`;
        if (filterMatrix && manipulated.base64) {
          const filteredB64 = applyColorMatrixToJpegBase64(manipulated.base64, filterMatrix, 92);
          if (filteredB64) {
            await FileSystem.writeAsStringAsync(namedPath, filteredB64, {
              encoding: FileSystem.EncodingType.Base64
            });
            finalUri = namedPath;
          }
        } else {
          try {
            await FileSystem.deleteAsync(namedPath, { idempotent: true });
            await FileSystem.copyAsync({ from: manipulated.uri, to: namedPath });
            finalUri = namedPath;
          } catch (copyErr) {
            finalUri = manipulated.uri;
          }
        }
      }

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(finalUri, {
          mimeType: 'image/jpeg',
          dialogTitle: `Save or Share ${safeTitle}${suffix}.jpg`,
          UTI: 'public.jpeg'
        });
      } else {
        Alert.alert('Image Ready', `Saved to: ${finalUri}`);
      }
    } catch (err) {
      Alert.alert('Image Export Error', err.message || 'Failed to export image.');
    } finally {
      setIsExporting(false);
    }
  };

  // Quick direct Share helper (opens native Share Sheet directly)
  const handleQuickShareDocument = () => {
    if (pages.length === 0) {
      Alert.alert('No Pages', 'Scan or add at least one page to share.');
      return;
    }
    Alert.alert(
      `Share ${docTitle || 'Document'}`,
      'Choose how you want to share directly:',
      [
        { text: '📄 Share as PDF', onPress: handleExportPDF },
        { text: '🖼️ Share as Image', onPress: () => handleExportImage(pages.length === 1 ? 0 : null) },
        { text: 'Cancel', style: 'cancel' }
      ]
    );
  };

  // ==========================================
  // Multi-Page PDF Generation & Sharing (Base64 Inline)
  // ==========================================
  const handleExportPDF = async () => {
    if (pages.length === 0) {
      Alert.alert('No Pages', 'Please scan or add at least one page to export a PDF.');
      return;
    }

    setIsExporting(true);
    try {
      // Convert all images to Base64 so iOS WKWebView can reliably render them in PDF
      const processedPages = await Promise.all(
        pages.map(async (p, idx) => {
          const mainBase64 = await getBase64ForUri(p.uri, p.base64);
          let backBase64 = '';
          if ((p.isIdCard || p.isIdCardA4) && p.backUri) {
            backBase64 = await getBase64ForUri(p.backUri, p.backBase64);
          }

          return {
            ...p,
            base64Uri: mainBase64,
            base64BackUri: backBase64
          };
        })
      );

      const allPagesAreIdCards = processedPages.every((p) => p.isIdCard || p.isIdCardA4);
      const pdfW = allPagesAreIdCards ? 486 : 595;
      const pdfH = allPagesAreIdCards ? 306 : 842;

      // Flatten into individual PDF slides so page-break-after is NEVER added on the final slide
      const slides = [];
      processedPages.forEach((p, idx) => {
        if (p.isIdCard || p.isIdCardA4) {
          slides.push(`
            <div class="pdf-page" style="width: ${pdfW}px; height: ${pdfH}px; margin: 0; padding: 0; overflow: hidden; background: #FFFFFF; display: flex; align-items: center; justify-content: center;">
              <img src="${p.base64Uri}" style="width: ${pdfW}px; height: ${pdfH}px; display: block; object-fit: contain;" />
            </div>`);
          if (p.base64BackUri) {
            slides.push(`
            <div class="pdf-page" style="width: ${pdfW}px; height: ${pdfH}px; margin: 0; padding: 0; overflow: hidden; background: #FFFFFF; display: flex; align-items: center; justify-content: center;">
              <img src="${p.base64BackUri}" style="width: ${pdfW}px; height: ${pdfH}px; display: block; object-fit: contain;" />
            </div>`);
          }
          return;
        }

        let filterCss = 'none';
        if (!p.filterBaked) {
          if (p.filter === 'magic') {
            filterCss = 'contrast(140%) brightness(108%) saturate(130%)';
          } else if (p.filter === 'bw') {
            filterCss = 'grayscale(100%) contrast(300%) brightness(110%)';
          } else if (p.filter === 'bw2') {
            filterCss = 'grayscale(100%) contrast(500%) brightness(95%)';
          } else if (p.filter === 'grayscale') {
            filterCss = 'grayscale(100%) contrast(125%)';
          } else if (p.filter === 'lighten') {
            filterCss = 'brightness(135%) contrast(115%)';
          } else if (p.filter === 'invert') {
            filterCss = 'invert(100%)';
          } else if (p.filter === 'no_shadow') {
            filterCss = 'brightness(120%) contrast(135%)';
          }
        }

        // Embedded Vector SVG Signature
        let signatureHtml = '';
        if (p.signature && p.signature.length > 0) {
          const polylines = p.signature
            .map(
              (stroke) =>
                `<polyline points="${stroke.map((pt) => `${pt.x},${pt.y}`).join(' ')}" stroke="${p.sigColor || '#001F54'}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none" />`
            )
            .join('');
          signatureHtml = `
            <svg style="position: absolute; bottom: 48px; right: 36px; width: 160px; height: 80px; z-index: 20; pointer-events: none;" viewBox="0 0 320 160">
              ${polylines}
            </svg>
          `;
        }

        const rot = ((p.rotation || 0) % 360 + 360) % 360;
        const isSideways = rot === 90 || rot === 270;
        const innerW = pdfW - 40;
        const innerH = pdfH - 40;
        const imgMaxW = isSideways ? innerH : innerW;
        const imgMaxH = isSideways ? innerW : innerH;

        slides.push(`
          <div class="pdf-page" style="width: ${pdfW}px; height: ${pdfH}px; padding: 20px; box-sizing: border-box; display: flex; align-items: center; justify-content: center; position: relative; background: #FFFFFF; overflow: hidden;">
            <img src="${p.base64Uri}" style="max-width: ${imgMaxW}px; max-height: ${imgMaxH}px; object-fit: contain; filter: ${filterCss}; transform: rotate(${rot}deg);" />
            ${
              p.watermark
                ? `<div style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%) rotate(${p.watermarkRotation || -35}deg); font-size: ${p.watermarkFontSize || 44}px; font-weight: 800; color: ${p.watermarkColor || '#64748B'}; opacity: ${p.watermarkOpacity || 0.25}; font-family: -apple-system, BlinkMacSystemFont, sans-serif; pointer-events: none; text-transform: uppercase; white-space: nowrap; z-index: 10;">${p.watermark}</div>`
                : ''
            }
            ${signatureHtml}
            <div style="position: absolute; bottom: 10px; right: 20px; font-size: 10px; color: #94A3B8; font-family: sans-serif;">Page ${idx + 1} of ${processedPages.length}</div>
          </div>`);
      });

      const pageElements = slides
        .map((html, i) =>
          i < slides.length - 1
            ? html.replace('class="pdf-page"', 'class="pdf-page page-break"')
            : html
        )
        .join('');

      const htmlContent = `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8" />
            <meta name="viewport" content="width=${pdfW}, initial-scale=1.0, maximum-scale=1.0" />
            <title>${docTitle}</title>
            <style>
              * { margin: 0; padding: 0; box-sizing: border-box; }
              html, body { width: ${pdfW}px; margin: 0; padding: 0; background: #FFFFFF; overflow: hidden; }
              @page { size: ${pdfW}px ${pdfH}px; margin: 0; }
              .pdf-page { width: ${pdfW}px; height: ${pdfH}px; overflow: hidden; page-break-inside: avoid; }
              .page-break { page-break-after: always; }
            </style>
          </head>
          <body>
            ${pageElements}
          </body>
        </html>
      `;

      const { uri: rawPdfUri } = await Print.printToFileAsync({
        html: htmlContent,
        base64: false,
        width: pdfW,
        height: pdfH,
        margins: { top: 0, bottom: 0, left: 0, right: 0 }
      });

      const safeTitle = (docTitle || 'FlatScan_Document')
        .trim()
        .replace(/[^a-zA-Z0-9._-]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'FlatScan_Document';
      let pdfUri = rawPdfUri;
      if (FileSystem.cacheDirectory) {
        const namedPdfUri = `${FileSystem.cacheDirectory}${safeTitle}.pdf`;
        try {
          await FileSystem.copyAsync({ from: rawPdfUri, to: namedPdfUri });
          pdfUri = namedPdfUri;
        } catch (renameErr) {
          pdfUri = rawPdfUri;
        }
      }

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(pdfUri, {
          mimeType: 'application/pdf',
          dialogTitle: `Share ${safeTitle}.pdf`,
          UTI: 'com.adobe.pdf'
        });
      } else {
        Alert.alert('PDF Created', `Saved to: ${pdfUri}`);
      }
    } catch (err) {
      Alert.alert('Export Error', err.message);
    } finally {
      setIsExporting(false);
    }
  };

  // ==========================================
  // RENDER: FlatScan Pro One-Time Paywall Modal
  // ==========================================
  const renderLegalContent = (docType, onBack, backLabel) => {
    const isPrivacy = docType === 'privacy';
    const title = isPrivacy ? 'Privacy Policy' : 'Terms of Use';
    const sections = isPrivacy ? PRIVACY_POLICY_SECTIONS : TERMS_OF_USE_SECTIONS;

    return (
        <View style={[styles.modalCard, { maxHeight: SCREEN_HEIGHT * 0.82, borderWidth: 1, borderColor: theme.borderStrong }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <Text style={[styles.modalTitle, { marginBottom: 0 }]}>{title}</Text>
            <TouchableOpacity onPress={onBack}>
              <Text style={{ color: theme.accent, fontSize: 14, fontWeight: '700' }}>{backLabel}</Text>
            </TouchableOpacity>
          </View>
          <Text style={{ color: theme.textSubtle, fontSize: 12, marginBottom: 12 }}>
            Effective Date: {LEGAL_EFFECTIVE_DATE} • FlatScan by FajosTech
          </Text>
          <ScrollView style={{ maxHeight: SCREEN_HEIGHT * 0.58 }} showsVerticalScrollIndicator>
            {sections.map((sec, idx) => (
              <View key={idx} style={{ marginBottom: 14 }}>
                <Text style={{ color: theme.accent, fontSize: 14, fontWeight: '700', marginBottom: 4 }}>
                  {sec.heading}
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 13, lineHeight: 19 }}>
                  {sec.body}
                </Text>
              </View>
            ))}
          </ScrollView>
        </View>
    );
  };

  const renderPaywallModal = () => (
    <Modal
      visible={showPaywallModal}
      animationType="slide"
      transparent
      onRequestClose={() => {
        if (paywallLegalView) {
          setPaywallLegalView(null);
        } else {
          setShowPaywallModal(false);
        }
      }}
    >
      <View style={styles.modalBackdrop}>
        {paywallLegalView ? (
          renderLegalContent(paywallLegalView, () => setPaywallLegalView(null), '← Back')
        ) : (
        <View style={[styles.modalCard, { borderWidth: 1, borderColor: theme.borderStrong }]}>
          {/* Header Logo + Badge */}
          <View style={{ alignItems: 'center', marginBottom: 14 }}>
            <Image
              source={require('./assets/icon.png')}
              style={{ width: 64, height: 64, borderRadius: 14, marginBottom: 10 }}
              resizeMode="contain"
            />
            <View
              style={{
                backgroundColor: 'rgba(245, 158, 11, 0.18)',
                borderColor: '#F59E0B',
                borderWidth: 1,
                paddingHorizontal: 10,
                paddingVertical: 3,
                borderRadius: 12,
                marginBottom: 8
              }}
            >
              <Text style={{ color: '#FBBF24', fontSize: 11, fontWeight: '800' }}>
                PAY ONCE • OWN FOREVER • NO SUBSCRIPTION
              </Text>
            </View>
            <Text style={[styles.modalTitle, { textAlign: 'center', fontSize: 22 }]}>
              {isPro ? 'FlatScan Pro Unlocked' : 'Upgrade to FlatScan Pro'}
            </Text>
            {paywallFeature && !isPro ? (
              <Text style={{ color: '#10B981', fontSize: 13, fontWeight: '600', textAlign: 'center' }}>
                Unlock {paywallFeature} + all Pro tools
              </Text>
            ) : (
              <Text style={[styles.modalSub, { textAlign: 'center', marginBottom: 4 }]}>
                {isPro
                  ? 'Thank you for supporting FlatScan! Every Pro feature is permanently unlocked.'
                  : 'One simple purchase unlocks every professional scanning feature forever.'}
              </Text>
            )}
          </View>

          {/* Feature Checklist */}
          <View
            style={{
              backgroundColor: theme.inputBg,
              borderRadius: 12,
              padding: 14,
              gap: 10,
              marginBottom: 16
            }}
          >
            {[
              '✨ Smart Auto-Scan (Live Edge Detection & Straightening)',
              '📐 Auto-Detect & Perspective Straightening on Photos',
              '🪪 Exact-Size ID Card Scanner (Front & Back)',
              '🎨 Pro Filters (Magic Color, B&W 2, No Shadow & Invert)',
              '✍️ Finger Signatures & Custom Security Watermarks',
              '🚫 No Recurring Fees — Yours Forever'
            ].map((item, i) => (
              <Text key={i} style={{ color: theme.textSecondary, fontSize: 13, fontWeight: '500' }}>
                {item}
              </Text>
            ))}
          </View>

          {/* Primary Purchase CTA */}
          {!isPro && (
            <TouchableOpacity
              style={{
                backgroundColor: '#10B981',
                paddingVertical: 15,
                borderRadius: 12,
                alignItems: 'center',
                marginBottom: 10
              }}
              disabled={isPurchasing}
              onPress={handlePurchasePro}
              activeOpacity={0.85}
            >
              {isPurchasing ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '800' }}>
                  👑 Unlock Pro Forever — {proPrice}
                </Text>
              )}
            </TouchableOpacity>
          )}

          {/* Restore Purchases (Required by Apple App Store Review) */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <TouchableOpacity
              style={styles.modalCancelBtn}
              disabled={isPurchasing}
              onPress={handleRestorePurchases}
            >
              <Text style={{ color: '#94A3B8', fontSize: 13, fontWeight: '600' }}>
                Restore Purchase
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalCancelBtn}
              onPress={() => setShowPaywallModal(false)}
            >
              <Text style={{ color: theme.textSecondary, fontSize: 13, fontWeight: '600' }}>
                {isPro ? 'Done' : 'Maybe Later'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Privacy Policy & Terms of Use Links (Required for App Store Review) */}
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'center',
              alignItems: 'center',
              gap: 10,
              marginTop: 8,
              paddingTop: 10,
              borderTopWidth: 1,
              borderTopColor: theme.borderStrong
            }}
          >
            <TouchableOpacity onPress={() => handleOpenLegal('privacy', true)}>
              <Text style={{ color: theme.textMuted, fontSize: 12, textDecorationLine: 'underline' }}>
                Privacy Policy
              </Text>
            </TouchableOpacity>
            <Text style={{ color: theme.textSubtle, fontSize: 12 }}>•</Text>
            <TouchableOpacity onPress={() => handleOpenLegal('terms', true)}>
              <Text style={{ color: theme.textMuted, fontSize: 12, textDecorationLine: 'underline' }}>
                Terms of Use
              </Text>
            </TouchableOpacity>
          </View>
        </View>
        )}
      </View>
    </Modal>
  );

  // ==========================================
  // RENDER: Screen 1 - Home Dashboard
  // ==========================================
  if (currentScreen === 'home') {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
        {/* Header Bar */}
        <View style={styles.header}>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, marginRight: 8 }}>
            <Image
              source={require('./assets/icon.png')}
              style={{ width: 38, height: 38, borderRadius: 9 }}
              resizeMode="contain"
            />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <TextInput
                  style={styles.headerTitleInput}
                  value={docTitle}
                  onChangeText={setDocTitle}
                  placeholder="Document Title"
                  placeholderTextColor="#94A3B8"
                />
                <Text style={{ color: '#64748B', fontSize: 12 }}>✏️</Text>
              </View>
              <Text style={styles.headerSub}>FlatScan • Smart Document Scanner</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TouchableOpacity
              style={[
                styles.badgeCount,
                {
                  borderWidth: 1,
                  borderColor: theme.borderStrong,
                  paddingHorizontal: 9,
                  paddingVertical: 5
                }
              ]}
              onPress={onToggleTheme}
              accessibilityLabel="Toggle Light or Dark Mode"
            >
              <Text style={{ fontSize: 13 }}>
                {theme.mode === 'dark' ? '☀️' : '🌙'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.badgeCount,
                {
                  backgroundColor: isPro ? 'rgba(245, 158, 11, 0.18)' : 'rgba(16, 185, 129, 0.15)',
                  borderWidth: 1,
                  borderColor: isPro ? '#F59E0B' : theme.accent
                }
              ]}
              onPress={() => openPaywall('')}
            >
              <Text
                style={{
                  color: isPro ? '#D97706' : theme.accent,
                  fontSize: 11,
                  fontWeight: '700'
                }}
              >
                {isPro ? '👑 PRO' : '⚡ Upgrade'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* Quick Action Banner */}
          <View style={styles.bannerCard}>
            <Text style={styles.bannerTitle}>Smart Document Capture</Text>
            <Text style={styles.bannerDesc}>
              Auto-edge detection, perspective straightening, exact-size ID scanning, and PDF or Image export.
            </Text>

            {/* Free Pro Scans Trial Pill (visible for Free users) */}
            {!isPro && (
              <TouchableOpacity
                onPress={() => openPaywall('Unlimited Smart Scans & Pro Tools')}
                activeOpacity={0.8}
                style={{
                  backgroundColor:
                    freeProScansLeft > 0
                      ? 'rgba(16, 185, 129, 0.14)'
                      : 'rgba(245, 158, 11, 0.14)',
                  borderColor:
                    freeProScansLeft > 0
                      ? 'rgba(16, 185, 129, 0.45)'
                      : 'rgba(245, 158, 11, 0.45)',
                  borderWidth: 1,
                  borderRadius: 8,
                  paddingVertical: 7,
                  paddingHorizontal: 10,
                  marginBottom: 10,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <Text
                  style={{
                    color: freeProScansLeft > 0 ? '#10B981' : '#F59E0B',
                    fontSize: 12,
                    fontWeight: '700'
                  }}
                >
                  {freeProScansLeft > 0
                    ? `🎁 ${freeProScansLeft} of ${FREE_PRO_SCANS_LIMIT} Free Pro Smart Scans Left`
                    : '⚡ Free Pro Scans Used — Tap to Unlock Unlimited Forever'}
                </Text>
              </TouchableOpacity>
            )}

            {/* Native On-Device Smart Scanner CTA (Pro Selling Point) */}
            <TouchableOpacity
              style={{
                backgroundColor: '#10B981',
                paddingVertical: 14,
                paddingHorizontal: 14,
                borderRadius: 10,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                marginBottom: 10
              }}
              onPress={() =>
                requireProOrFreeScan(
                  'Smart Auto-Scan (Auto-Edge & Straightening)',
                  handleSmartOnDeviceScan
                )
              }
              activeOpacity={0.85}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: 'bold', fontSize: 15 }}>
                ✨ Smart Auto-Scan
              </Text>
              {!hasProScanAccess && <ProLockBadge />}
            </TouchableOpacity>

            {/* Primary Action Buttons */}
            <View style={styles.actionGrid}>
              <TouchableOpacity
                style={styles.primaryActionBtn}
                onPress={handleLaunchNativeCamera}
                activeOpacity={0.8}
              >
                <Text style={styles.primaryActionBtnText}>📷 Open Camera</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.secondaryActionBtn}
                onPress={handlePickFromGallery}
                activeOpacity={0.8}
              >
                <Text style={styles.secondaryActionBtnText}>🖼️ Choose Photo</Text>
              </TouchableOpacity>
            </View>

            {/* Secondary Action Pills */}
            <View style={styles.secondaryRow}>
              <TouchableOpacity
                style={[
                  styles.pillBtn,
                  { flexDirection: 'row', justifyContent: 'center', gap: 5 },
                  !hasProScanAccess && { borderWidth: 1, borderColor: 'rgba(245, 158, 11, 0.35)' }
                ]}
                onPress={() =>
                  requireProOrFreeScan('Exact-Size ID Card Scanner', () => setCurrentScreen('idcard'))
                }
              >
                <Text style={styles.pillBtnText}>🪪 ID Card</Text>
                {!hasProScanAccess && <ProLockBadge compact />}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.pillBtn}
                onPress={loadSampleDocument}
              >
                <Text style={styles.pillBtnText}>📄 Try Sample</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Scanned Pages Section Header + Direct Share Button */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 12
            }}
          >
            <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>
              Document Pages ({pages.length})
            </Text>
            {pages.length > 0 && (
              <TouchableOpacity
                onPress={handleQuickShareDocument}
                disabled={isExporting}
                activeOpacity={0.8}
                style={{
                  backgroundColor: 'rgba(16, 185, 129, 0.14)',
                  borderColor: 'rgba(16, 185, 129, 0.45)',
                  borderWidth: 1,
                  borderRadius: 99,
                  paddingHorizontal: 12,
                  paddingVertical: 5
                }}
              >
                <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '700' }}>
                  📤 Share
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {pages.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>📄</Text>
              <Text style={styles.emptyTitle}>No Scanned Pages Yet</Text>
              <Text style={styles.emptySub}>
                Tap "Open Camera" to snap your first document, or choose a photo from your gallery.
              </Text>
            </View>
          ) : (
            <View style={styles.pagesGrid}>
              {pages.map((p, idx) => (
                <View key={p.id} style={styles.pageCard}>
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => setPreviewPageIndex(idx)}
                  >
                    <Image source={{ uri: p.uri }} style={styles.pageThumb} resizeMode="contain" />
                    <View
                      style={{
                        position: 'absolute',
                        bottom: 8,
                        right: 8,
                        backgroundColor: 'rgba(15, 23, 42, 0.8)',
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                        borderRadius: 6
                      }}
                    >
                      <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '600' }}>
                        👁 Preview
                      </Text>
                    </View>
                  </TouchableOpacity>
                  <View style={styles.pageCardFooter}>
                    <TouchableOpacity onPress={() => setPreviewPageIndex(idx)}>
                      <Text style={styles.pageNum}>Page {idx + 1}</Text>
                    </TouchableOpacity>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <TouchableOpacity
                        disabled={isExporting}
                        onPress={() => handleExportImage(idx)}
                      >
                        <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '700' }}>
                          Share
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => handleDeletePage(idx)}>
                        <Text style={styles.pageDelText}>Delete</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              ))}
            </View>
          )}
          {/* Legal Footer Links */}
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'center',
              alignItems: 'center',
              gap: 12,
              marginTop: 28,
              marginBottom: 12
            }}
          >
            <TouchableOpacity onPress={() => handleOpenLegal('privacy', false)}>
              <Text style={{ color: '#64748B', fontSize: 12, textDecorationLine: 'underline' }}>
                Privacy Policy
              </Text>
            </TouchableOpacity>
            <Text style={{ color: '#334155', fontSize: 12 }}>•</Text>
            <TouchableOpacity onPress={() => handleOpenLegal('terms', false)}>
              <Text style={{ color: '#64748B', fontSize: 12, textDecorationLine: 'underline' }}>
                Terms of Use
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>

        {/* Sticky Export Bar: Export as Image & Export as PDF */}
        <View style={[styles.bottomBar, { flexDirection: 'row', gap: 10 }]}>
          <TouchableOpacity
            style={[
              styles.exportBtn,
              {
                flex: 1,
                backgroundColor: theme.secondaryBtnBg,
                borderWidth: 1,
                borderColor: theme.borderStrong
              },
              pages.length === 0 && styles.btnDisabled
            ]}
            disabled={pages.length === 0 || isExporting}
            onPress={() => handleExportImage(null)}
          >
            {isExporting ? (
              <ActivityIndicator color={theme.secondaryBtnText} />
            ) : (
              <Text style={[styles.exportBtnText, { color: theme.secondaryBtnText, fontSize: 13 }]}>
                🖼️ Export as Image
              </Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.exportBtn, { flex: 1 }, pages.length === 0 && styles.btnDisabled]}
            disabled={pages.length === 0 || isExporting}
            onPress={handleExportPDF}
          >
            {isExporting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={[styles.exportBtnText, { fontSize: 13 }]}>
                📥 Export as PDF
              </Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Full-Screen Saved Page Preview Modal */}
        <Modal
          visible={previewPageIndex !== null && !!pages[previewPageIndex]}
          animationType="fade"
          onRequestClose={() => setPreviewPageIndex(null)}
        >
          {previewPageIndex !== null && pages[previewPageIndex] && (() => {
            const page = pages[previewPageIndex];
            const filterInfo = FILTERS.find((f) => f.id === page.filter);
            return (
              <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
                <StatusBar barStyle={theme.statusBar} backgroundColor={theme.bg} />

                {/* Preview Header */}
                <View style={styles.editorHeader}>
                  <TouchableOpacity onPress={() => setPreviewPageIndex(null)}>
                    <Text style={styles.editorNavText}>Close</Text>
                  </TouchableOpacity>
                  <Text style={styles.editorTitle}>
                    Page {previewPageIndex + 1} of {pages.length}
                  </Text>
                  {!(page.isIdCard || page.isIdCardA4) ? (
                    <TouchableOpacity onPress={() => handleEditSavedPage(previewPageIndex)}>
                      <Text style={styles.editorDoneText}>Edit</Text>
                    </TouchableOpacity>
                  ) : (
                    <View style={{ width: 40 }} />
                  )}
                </View>

                {/* Preview Viewport */}
                <View
                  style={styles.enhancePreviewBox}
                  onLayout={(e) => {
                    const { width, height } = e.nativeEvent.layout;
                    if (width > 0 && height > 0) {
                      setEnhanceBoxSize({ width, height });
                    }
                  }}
                >
                  {page.isIdCard || page.isIdCardA4 ? (
                    <ScrollView
                      contentContainerStyle={{
                        flexGrow: 1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: 16,
                        gap: 16
                      }}
                    >
                      <Text style={{ color: '#94A3B8', fontSize: 12, fontWeight: '600' }}>
                        FRONT SIDE (85.6 × 54 mm)
                      </Text>
                      <Image
                        source={{ uri: page.uri }}
                        style={{
                          width: SCREEN_WIDTH - 48,
                          aspectRatio: 85.6 / 53.98,
                          borderRadius: 10
                        }}
                        resizeMode="cover"
                      />
                      {page.backUri ? (
                        <>
                          <Text style={{ color: '#94A3B8', fontSize: 12, fontWeight: '600', marginTop: 8 }}>
                            BACK SIDE (85.6 × 54 mm)
                          </Text>
                          <Image
                            source={{ uri: page.backUri }}
                            style={{
                              width: SCREEN_WIDTH - 48,
                              aspectRatio: 85.6 / 53.98,
                              borderRadius: 10
                            }}
                            resizeMode="cover"
                          />
                        </>
                      ) : null}
                    </ScrollView>
                  ) : (() => {
                    const pRot = ((page.rotation || 0) % 360 + 360) % 360;
                    const pSideways = pRot === 90 || pRot === 270;
                    const pSvgW = pSideways ? enhanceBoxSize.height : enhanceBoxSize.width;
                    const pSvgH = pSideways ? enhanceBoxSize.width : enhanceBoxSize.height;
                    return (
                    <View style={{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
                      <Svg
                        width={pSvgW}
                        height={pSvgH}
                        style={{
                          transform: [{ rotate: `${pRot}deg` }]
                        }}
                        viewBox={`0 0 ${pSvgW} ${pSvgH}`}
                      >
                        <Defs>
                          <Filter id="preview_magic" colorInterpolationFilters="sRGB">
                            <FeColorMatrix
                              type="matrix"
                              values="1.45 0 0 0 -0.12  0 1.45 0 0 -0.12  0 0 1.45 0 -0.12  0 0 0 1 0"
                            />
                          </Filter>
                          <Filter id="preview_bw" colorInterpolationFilters="sRGB">
                            <FeColorMatrix
                              type="matrix"
                              values="2.6 2.6 2.6 0 -2.2  2.6 2.6 2.6 0 -2.2  2.6 2.6 2.6 0 -2.2  0 0 0 1 0"
                            />
                          </Filter>
                          <Filter id="preview_bw2" colorInterpolationFilters="sRGB">
                            <FeColorMatrix
                              type="matrix"
                              values="3.6 3.6 3.6 0 -3.1  3.6 3.6 3.6 0 -3.1  3.6 3.6 3.6 0 -3.1  0 0 0 1 0"
                            />
                          </Filter>
                          <Filter id="preview_grayscale" colorInterpolationFilters="sRGB">
                            <FeColorMatrix
                              type="matrix"
                              values="0.299 0.587 0.114 0 0  0.299 0.587 0.114 0 0  0.299 0.587 0.114 0 0  0 0 0 1 0"
                            />
                          </Filter>
                          <Filter id="preview_lighten" colorInterpolationFilters="sRGB">
                            <FeColorMatrix
                              type="matrix"
                              values="1.28 0 0 0 0.16  0 1.28 0 0 0.16  0 0 1.28 0 0.16  0 0 0 1 0"
                            />
                          </Filter>
                          <Filter id="preview_invert" colorInterpolationFilters="sRGB">
                            <FeColorMatrix
                              type="matrix"
                              values="-1 0 0 0 1  0 -1 0 0 1  0 0 -1 0 1  0 0 0 1 0"
                            />
                          </Filter>
                          <Filter id="preview_no_shadow" colorInterpolationFilters="sRGB">
                            <FeColorMatrix
                              type="matrix"
                              values="1.35 -0.15 -0.15 0 0.1  -0.15 1.35 -0.15 0 0.1  -0.15 -0.15 1.35 0 0.1  0 0 0 1 0"
                            />
                          </Filter>
                        </Defs>

                        <SvgImage
                          href={page.uri}
                          width={pSvgW}
                          height={pSvgH}
                          preserveAspectRatio="xMidYMid meet"
                          filter={page.filterBaked || !page.filter || page.filter === 'original' ? undefined : `url(#preview_${page.filter})`}
                        />
                      </Svg>

                      {page.watermark ? (
                        <View
                          pointerEvents="none"
                          style={[
                            styles.watermarkOverlay,
                            {
                              transform: [{ rotate: `${page.watermarkRotation ?? -35}deg` }],
                              opacity: page.watermarkOpacity ?? 0.25
                            }
                          ]}
                        >
                          <Text
                            style={[
                              styles.watermarkText,
                              {
                                fontSize: page.watermarkFontSize || 38,
                                color: page.watermarkColor || '#FFFFFF'
                              }
                            ]}
                          >
                            {page.watermark}
                          </Text>
                        </View>
                      ) : null}

                      {page.signature && page.signature.length > 0 && (
                        <View style={styles.signatureStampOverlay} pointerEvents="none">
                          <Svg width={140} height={70} viewBox="0 0 320 160">
                            {page.signature.map((stroke, i) => (
                              <Polyline
                                key={i}
                                points={stroke.map((pt) => `${pt.x},${pt.y}`).join(' ')}
                                stroke={page.sigColor || '#001F54'}
                                strokeWidth="4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                fill="none"
                              />
                            ))}
                          </Svg>
                        </View>
                      )}

                      {filterInfo && (
                        <View style={styles.filterBadge} pointerEvents="none">
                          <Text style={styles.filterBadgeText}>
                            {filterInfo.icon} {filterInfo.name}
                          </Text>
                        </View>
                      )}
                    </View>
                    );
                  })()}
                </View>

                {/* Preview Bottom Navigation & Export Image Bar */}
                <View style={styles.cropBottomBar}>
                  <TouchableOpacity
                    style={[styles.cropActionBtn, previewPageIndex === 0 && styles.btnDisabled]}
                    disabled={previewPageIndex === 0}
                    onPress={() => setPreviewPageIndex((prev) => Math.max(0, prev - 1))}
                  >
                    <Text style={styles.cropActionText}>◀ Prev</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.cropActionBtn, { backgroundColor: '#059669' }]}
                    disabled={isExporting}
                    onPress={() => handleExportImage(previewPageIndex)}
                  >
                    <Text style={[styles.cropActionText, { color: '#FFFFFF' }]}>📤 Share</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.cropActionBtn, { backgroundColor: '#7F1D1D' }]}
                    onPress={() => handleDeletePage(previewPageIndex)}
                  >
                    <Text style={[styles.cropActionText, { color: '#FFFFFF' }]}>Delete</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.cropActionBtn,
                      previewPageIndex >= pages.length - 1 && styles.btnDisabled
                    ]}
                    disabled={previewPageIndex >= pages.length - 1}
                    onPress={() =>
                      setPreviewPageIndex((prev) => Math.min(pages.length - 1, prev + 1))
                    }
                  >
                    <Text style={styles.cropActionText}>Next ▶</Text>
                  </TouchableOpacity>
                </View>
              </SafeAreaView>
            );
          })()}
        </Modal>

        {renderPaywallModal()}

        {/* Standalone Legal Reader Modal (from Home footer) */}
        <Modal
          visible={standaloneLegalView !== null}
          animationType="slide"
          transparent
          onRequestClose={() => setStandaloneLegalView(null)}
        >
          <View style={styles.modalBackdrop}>
            {standaloneLegalView &&
              renderLegalContent(standaloneLegalView, () => setStandaloneLegalView(null), 'Close')}
          </View>
        </Modal>
      </SafeAreaView>
    );
  }

  // ==========================================
  // RENDER: Screen 2A - Dedicated ID Card Scanner Workspace (No Modal Deadlock!)
  // ==========================================
  if (currentScreen === 'idcard') {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
        <StatusBar barStyle={theme.statusBar} backgroundColor={theme.bg} />

        {/* Header */}
        <View style={styles.editorHeader}>
          <TouchableOpacity onPress={() => setCurrentScreen('home')}>
            <Text style={styles.editorNavText}>Back</Text>
          </TouchableOpacity>
          <Text style={styles.editorTitle}>ID Card Scanner</Text>
          <TouchableOpacity
            disabled={!idFrontUri}
            style={!idFrontUri ? styles.btnDisabled : null}
            onPress={handleSaveIdCard}
          >
            <Text style={styles.editorDoneText}>Save ✓</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
          <Text style={[styles.modalSub, { marginBottom: 4 }]}>
            Scan the front (and optional back) of your card. Exported at exact ISO ID card dimensions (85.6 × 54 mm) with zero extra borders.
          </Text>

          {/* Front Side Card Slot */}
          <View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={styles.controlLabel}>FRONT SIDE (85.6 × 54 mm)</Text>
              <TouchableOpacity onPress={() => pickIdCardSide('front', true)}>
                <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '600' }}>
                  Use Frame Box
                </Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              style={{
                width: '100%',
                aspectRatio: 85.6 / 53.98,
                backgroundColor: theme.surface,
                borderRadius: 12,
                borderWidth: 1.5,
                borderColor: idFrontUri ? theme.accent : theme.borderStrong,
                borderStyle: idFrontUri ? 'solid' : 'dashed',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden'
              }}
              onPress={() => pickIdCardSide('front', false)}
              activeOpacity={0.85}
            >
              {idFrontUri ? (
                <Image source={{ uri: idFrontUri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
              ) : (
                <View style={{ alignItems: 'center', gap: 6 }}>
                  <Text style={{ fontSize: 28 }}>🪪</Text>
                  <Text style={styles.idSlotText}>Tap to Scan Front Side</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>

          {/* Back Side Card Slot */}
          <View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={styles.controlLabel}>BACK SIDE (OPTIONAL)</Text>
              <TouchableOpacity onPress={() => pickIdCardSide('back', true)}>
                <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '600' }}>
                  Use Frame Box
                </Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              style={{
                width: '100%',
                aspectRatio: 85.6 / 53.98,
                backgroundColor: theme.surface,
                borderRadius: 12,
                borderWidth: 1.5,
                borderColor: idBackUri ? theme.accent : theme.borderStrong,
                borderStyle: idBackUri ? 'solid' : 'dashed',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden'
              }}
              onPress={() => pickIdCardSide('back', false)}
              activeOpacity={0.85}
            >
              {idBackUri ? (
                <Image source={{ uri: idBackUri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
              ) : (
                <View style={{ alignItems: 'center', gap: 6 }}>
                  <Text style={{ fontSize: 28 }}>🪪</Text>
                  <Text style={styles.idSlotText}>Tap to Scan Back Side</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.exportBtn, !idFrontUri && styles.btnDisabled, { marginTop: 8 }]}
            disabled={!idFrontUri}
            onPress={handleSaveIdCard}
          >
            <Text style={styles.exportBtnText}>Save ID Card</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ==========================================
  // RENDER: Screen 2B - Dedicated Exact-Dimension ID Card Scanner
  // ==========================================
  if (currentScreen === 'idcamera') {
    return (
      <View style={{ flex: 1, backgroundColor: '#000000', width: SCREEN_WIDTH, height: SCREEN_HEIGHT }}>
        <StatusBar hidden />

        {/* Live Camera Feed */}
        <CameraView
          ref={cameraRef}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: SCREEN_WIDTH,
            height: SCREEN_HEIGHT
          }}
          facing="back"
          flash={cameraFlash}
        />

        {/* Dark Translucent Mask Around the Exact ID Card Box */}
        <View
          pointerEvents="none"
          style={{ position: 'absolute', top: 0, left: 0, right: 0, height: ID_FRAME_Y, backgroundColor: 'rgba(0,0,0,0.74)' }}
        />
        <View
          pointerEvents="none"
          style={{ position: 'absolute', top: ID_FRAME_Y + ID_FRAME_H, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.74)' }}
        />
        <View
          pointerEvents="none"
          style={{ position: 'absolute', top: ID_FRAME_Y, left: 0, width: ID_FRAME_X, height: ID_FRAME_H, backgroundColor: 'rgba(0,0,0,0.74)' }}
        />
        <View
          pointerEvents="none"
          style={{ position: 'absolute', top: ID_FRAME_Y, left: ID_FRAME_X + ID_FRAME_W, right: 0, height: ID_FRAME_H, backgroundColor: 'rgba(0,0,0,0.74)' }}
        />

        {/* Top Bar */}
        <View
          style={{
            position: 'absolute',
            top: 54,
            left: 20,
            right: 20,
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            zIndex: 30
          }}
        >
          <TouchableOpacity
            style={styles.camIconBtn}
            onPress={() => {
              setCurrentScreen('idcard');
            }}
          >
            <Text style={styles.camIconText}>✕</Text>
          </TouchableOpacity>

          <View
            style={{
              backgroundColor: 'rgba(16, 185, 129, 0.2)',
              borderColor: '#10B981',
              borderWidth: 1,
              paddingHorizontal: 14,
              paddingVertical: 6,
              borderRadius: 99
            }}
          >
            <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>
              {idCaptureSide === 'front' ? '🪪 FRONT OF ID CARD' : '🪪 BACK OF ID CARD'}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.camIconBtn}
            onPress={() => setCameraFlash((prev) => (prev === 'off' ? 'on' : 'off'))}
          >
            <Text style={styles.camIconText}>{cameraFlash === 'on' ? '⚡' : '🚫'}</Text>
          </TouchableOpacity>
        </View>

        {/* Exact ISO ID-1 Card Cutout Box (85.6 x 53.98 mm) */}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: ID_FRAME_Y,
            left: ID_FRAME_X,
            width: ID_FRAME_W,
            height: ID_FRAME_H,
            borderWidth: 2,
            borderColor: 'rgba(16, 185, 129, 0.9)',
            borderRadius: 12,
            zIndex: 25
          }}
        >
          <View style={styles.frameCornerTL} />
          <View style={styles.frameCornerTR} />
          <View style={styles.frameCornerBL} />
          <View style={styles.frameCornerBR} />
        </View>

        {/* Instruction Label directly below the Card Box */}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: ID_FRAME_Y + ID_FRAME_H + 18,
            left: 24,
            right: 24,
            alignItems: 'center',
            zIndex: 25
          }}
        >
          <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '600', textAlign: 'center' }}>
            Fit the {idCaptureSide === 'front' ? 'front' : 'back'} of your ID card exactly inside the frame
          </Text>
          <Text style={{ color: '#94A3B8', fontSize: 12, marginTop: 4, textAlign: 'center' }}>
            Only the area inside the box will be saved (85.6 × 54 mm)
          </Text>
        </View>

        {/* Bottom Controls: Smart Auto-Scan Pill + Shutter Button */}
        <View
          style={{
            position: 'absolute',
            bottom: 36,
            left: 0,
            right: 0,
            alignItems: 'center',
            gap: 16,
            zIndex: 30
          }}
        >
          {HAS_NATIVE_SCANNER && (
            <TouchableOpacity
              style={{
                backgroundColor: 'rgba(16, 185, 129, 0.22)',
                borderColor: '#10B981',
                borderWidth: 1,
                paddingHorizontal: 18,
                paddingVertical: 9,
                borderRadius: 99
              }}
              onPress={handleSmartScanIdCard}
              disabled={isCapturingId}
              activeOpacity={0.8}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>
                ✨ Smart Auto-Detect Card
              </Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[styles.shutterOuter, isCapturingId && { opacity: 0.5 }]}
            onPress={handleCaptureIdCard}
            disabled={isCapturingId}
            activeOpacity={0.7}
          >
            {isCapturingId ? (
              <ActivityIndicator color="#10B981" />
            ) : (
              <View style={styles.shutterInner} />
            )}
          </TouchableOpacity>
        </View>

        {/* Processing Overlay centered directly on top of the green ID Card Frame */}
        {isCapturingId && (
          <View
            style={[
              StyleSheet.absoluteFillObject,
              {
                backgroundColor: 'rgba(15, 23, 42, 0.72)',
                zIndex: 100
              }
            ]}
          >
            <View
              style={{
                position: 'absolute',
                top: ID_FRAME_Y,
                left: ID_FRAME_X,
                width: ID_FRAME_W,
                height: ID_FRAME_H,
                backgroundColor: 'rgba(15, 23, 42, 0.92)',
                borderColor: '#10B981',
                borderWidth: 2,
                borderRadius: 12,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 20
              }}
            >
              <ActivityIndicator size="large" color="#10B981" />
              <Text
                style={{
                  color: '#FFFFFF',
                  fontSize: 16,
                  fontWeight: '700',
                  marginTop: 12,
                  textAlign: 'center'
                }}
              >
                Straightening ID Card...
              </Text>
              <Text
                style={{
                  color: '#94A3B8',
                  fontSize: 12,
                  marginTop: 4,
                  textAlign: 'center'
                }}
              >
                Detecting edges & aligning exact card dimensions
              </Text>
            </View>
          </View>
        )}
      </View>
    );
  }

  // ==========================================
  // RENDER: Screen 2 - Live Camera Scanner
  // ==========================================
  if (currentScreen === 'camera') {
    return (
      <View style={{ flex: 1, backgroundColor: '#000000', width: SCREEN_WIDTH, height: SCREEN_HEIGHT }}>
        <StatusBar hidden />

        {/* 1. Fullscreen CameraView with Explicit Dimensions */}
        <CameraView
          ref={cameraRef}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: SCREEN_WIDTH,
            height: SCREEN_HEIGHT
          }}
          facing={cameraFacing}
          flash={cameraFlash}
        />

        {/* 2. Top Controls Bar */}
        <View
          style={{
            position: 'absolute',
            top: 54,
            left: 20,
            right: 20,
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            zIndex: 30
          }}
        >
          <TouchableOpacity
            style={styles.camIconBtn}
            onPress={() => setCurrentScreen('home')}
          >
            <Text style={styles.camIconText}>✕</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.camIconBtn, { width: 'auto', paddingHorizontal: 16 }]}
            onPress={handleLaunchNativeCamera}
          >
            <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: 'bold' }}>📸 System Cam</Text>
          </TouchableOpacity>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TouchableOpacity
              style={styles.camIconBtn}
              onPress={() =>
                setCameraFacing((prev) => (prev === 'back' ? 'front' : 'back'))
              }
            >
              <Text style={styles.camIconText}>🔄</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.camIconBtn}
              onPress={() =>
                setCameraFlash((prev) => (prev === 'off' ? 'on' : 'off'))
              }
            >
              <Text style={styles.camIconText}>
                {cameraFlash === 'on' ? '⚡' : '🚫'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 3. Center Framing Guide */}
        <View
          style={{
            position: 'absolute',
            top: 130,
            left: 24,
            right: 24,
            bottom: 170,
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            zIndex: 20
          }}
        >
          <View style={styles.frameCornerTL} />
          <View style={styles.frameCornerTR} />
          <View style={styles.frameCornerBL} />
          <View style={styles.frameCornerBR} />
          <Text style={styles.frameHelpText}>Align document inside the frame</Text>
        </View>

        {/* 4. Bottom Shutter Controls */}
        <View
          style={{
            position: 'absolute',
            bottom: 36,
            left: 0,
            right: 0,
            alignItems: 'center',
            zIndex: 30
          }}
        >
          <TouchableOpacity
            style={styles.shutterOuter}
            onPress={handleCapturePhoto}
            activeOpacity={0.7}
          >
            <View style={styles.shutterInner} />
          </TouchableOpacity>
          <Text style={{ color: '#94A3B8', fontSize: 12, marginTop: 8 }}>Tap shutter to snap</Text>
        </View>
      </View>
    );
  }

  // ==========================================
  // RENDER: Screen 3 - 4-Corner Crop Editor
  // ==========================================
  if (currentScreen === 'crop') {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
        <StatusBar barStyle={theme.statusBar} backgroundColor={theme.bg} />

        {/* Header */}
        <View style={styles.editorHeader}>
          <TouchableOpacity
            onPress={() => {
              pendingFreeProScanRef.current = false;
              setCurrentScreen('home');
            }}
          >
            <Text style={styles.editorNavText}>Cancel</Text>
          </TouchableOpacity>
          <Text style={styles.editorTitle}>Adjust Corners</Text>
          <TouchableOpacity onPress={handleConfirmCrop}>
            <Text style={styles.editorDoneText}>Next →</Text>
          </TouchableOpacity>
        </View>

        {/* Bounded Document Crop Viewport */}
        <View style={styles.cropCenterArea}>
          <View
            style={{
              width: CROP_BOX_W,
              height: CROP_BOX_H,
              backgroundColor: theme.inputBg,
              borderRadius: 12,
              overflow: 'hidden',
              position: 'relative'
            }}
          >
            {/* 1. The Document Image with EXPLICIT pixel width & height */}
            {currentImageUri ? (
              <Image
                source={{ uri: currentImageUri }}
                style={{
                  width: CROP_BOX_W,
                  height: CROP_BOX_H,
                  position: 'absolute',
                  top: 0,
                  left: 0
                }}
                resizeMode="contain"
                onLoadStart={() => setImageLoading(true)}
                onLoad={(e) => {
                  const src = e?.nativeEvent?.source;
                  if (src && src.width > 0 && src.height > 0 && !cornersDetectedRef.current) {
                    setRawImageSize({ width: src.width, height: src.height });
                    setCurrentImageSize({ width: src.width, height: src.height });
                    resetCropCorners(src.width, src.height, 0);
                  }
                }}
                onLoadEnd={() => setImageLoading(false)}
              />
            ) : null}

            {imageLoading && (
              <View style={[StyleSheet.absoluteFillObject, { alignItems: 'center', justifyContent: 'center' }]}>
                <ActivityIndicator size="large" color="#10B981" />
              </View>
            )}

            {/* 2. SVG Polygon overlay directly over the document */}
            <View
              style={{
                width: CROP_BOX_W,
                height: CROP_BOX_H,
                position: 'absolute',
                top: 0,
                left: 0
              }}
              pointerEvents="none"
            >
              <Svg width={CROP_BOX_W} height={CROP_BOX_H}>
                <Polygon
                  points={`${corners[0].x},${corners[0].y} ${corners[1].x},${corners[1].y} ${corners[2].x},${corners[2].y} ${corners[3].x},${corners[3].y}`}
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="3"
                />
              </Svg>
            </View>

            {/* 3. 4 Draggable Handles with touch feedback */}
            {corners.map((pt, i) => (
              <View
                key={i}
                {...panResponders[i].panHandlers}
                style={[
                  styles.cropHandle,
                  {
                    left: pt.x - 22,
                    top: pt.y - 22,
                    backgroundColor: activeHandle === i ? '#047857' : '#10B981'
                  }
                ]}
              >
                <View style={styles.handleInnerDot} />
              </View>
            ))}
          </View>
        </View>

        {/* Bottom Actions: Pro Auto-Detect (included in 3 Free Pro Scans) + Manual Crop Controls */}
        <View style={styles.cropBottomBar}>
          <TouchableOpacity
            style={[
              styles.cropActionBtn,
              { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
              hasProScanAccess
                ? { backgroundColor: 'rgba(16, 185, 129, 0.16)', borderWidth: 1, borderColor: '#10B981' }
                : { borderWidth: 1, borderColor: 'rgba(245, 158, 11, 0.45)' }
            ]}
            onPress={() =>
              requireProOrFreeScan('Smart Auto-Detect & Straightening', () =>
                runOnDeviceAutoDetect(
                  rawImageUri || currentImageUri,
                  rawImageSize.width,
                  rawImageSize.height
                )
              )
            }
            disabled={isAiProcessing}
          >
            <Text style={[styles.cropActionText, hasProScanAccess && { color: '#10B981' }]}>
              ✨ Auto Detect
            </Text>
            {!hasProScanAccess && <ProLockBadge compact />}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.cropActionBtn}
            onPress={() => {
              cornersDetectedRef.current = true;
              resetCropCorners(rawImageSize.width, rawImageSize.height, 0.04);
            }}
            disabled={isAiProcessing}
          >
            <Text style={styles.cropActionText}>↺ Reset</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.cropActionBtn}
            onPress={() => {
              cornersDetectedRef.current = true;
              handleSelectAllCrop();
            }}
            disabled={isAiProcessing}
          >
            <Text style={styles.cropActionText}>⛶ Select All</Text>
          </TouchableOpacity>
        </View>

        {isAiProcessing && (
          <View
            style={[
              StyleSheet.absoluteFillObject,
              {
                backgroundColor: 'rgba(15, 23, 42, 0.78)',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 100
              }
            ]}
          >
            <ActivityIndicator size="large" color="#10B981" />
            <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '600', marginTop: 12 }}>
              {aiStatusText || 'Processing document...'}
            </Text>
          </View>
        )}

        {renderPaywallModal()}
      </SafeAreaView>
    );
  }

  // ==========================================
  // RENDER: Screen 4 - Enhancement & Filter Studio
  // ==========================================
  if (currentScreen === 'enhance') {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
        <StatusBar barStyle={theme.statusBar} backgroundColor={theme.bg} />

        {/* Header */}
        <View style={styles.editorHeader}>
          <TouchableOpacity
            onPress={() => {
              if (rawImageUri) {
                setCurrentImageUri(rawImageUri);
                setCurrentImageBase64(rawImageBase64);
                setFilterAppliedOnServer(false);
              }
              setCurrentScreen('crop');
            }}
          >
            <Text style={styles.editorNavText}>Re-Crop</Text>
          </TouchableOpacity>
          <Text style={styles.editorTitle}>Enhance Page</Text>
          <TouchableOpacity onPress={handleSavePage}>
            <Text style={styles.editorDoneText}>Save ✓</Text>
          </TouchableOpacity>
        </View>

        {/* Document Preview Viewport with Real-time Filter Processing */}
        <View
          style={styles.enhancePreviewBox}
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            if (width > 0 && height > 0) {
              setEnhanceBoxSize({ width, height });
            }
          }}
        >
          {currentImageUri && (() => {
            const eRot = ((rotationAngle || 0) % 360 + 360) % 360;
            const eSideways = eRot === 90 || eRot === 270;
            const eSvgW = eSideways ? enhanceBoxSize.height : enhanceBoxSize.width;
            const eSvgH = eSideways ? enhanceBoxSize.width : enhanceBoxSize.height;
            return (
            <View style={{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
              {/* Native SVG Filter Pipeline */}
              <Svg
                width={eSvgW}
                height={eSvgH}
                style={{
                  transform: [{ rotate: `${eRot}deg` }]
                }}
                viewBox={`0 0 ${eSvgW} ${eSvgH}`}
              >
                <Defs>
                  {/* Magic Color Filter: Removes background yellowing, sharpens dark text, boosts saturation */}
                  <Filter id="magic" colorInterpolationFilters="sRGB">
                    <FeColorMatrix
                      type="matrix"
                      values="
                        1.45  0     0     0  -0.12
                        0     1.45  0     0  -0.12
                        0     0     1.45  0  -0.12
                        0     0     0     1   0"
                    />
                  </Filter>

                  {/* B&W Filter: High-contrast document thresholding */}
                  <Filter id="bw" colorInterpolationFilters="sRGB">
                    <FeColorMatrix
                      type="matrix"
                      values="
                        2.6  2.6  2.6  0  -2.2
                        2.6  2.6  2.6  0  -2.2
                        2.6  2.6  2.6  0  -2.2
                        0    0    0    1   0"
                    />
                  </Filter>

                  {/* B&W 2 Filter: Deep black ink enhancement */}
                  <Filter id="bw2" colorInterpolationFilters="sRGB">
                    <FeColorMatrix
                      type="matrix"
                      values="
                        3.6  3.6  3.6  0  -3.1
                        3.6  3.6  3.6  0  -3.1
                        3.6  3.6  3.6  0  -3.1
                        0    0    0    1   0"
                    />
                  </Filter>

                  {/* Grayscale Filter: Neutral 256-level luminance */}
                  <Filter id="grayscale" colorInterpolationFilters="sRGB">
                    <FeColorMatrix
                      type="matrix"
                      values="
                        0.299  0.587  0.114  0  0
                        0.299  0.587  0.114  0  0
                        0.299  0.587  0.114  0  0
                        0      0      0      1  0"
                    />
                  </Filter>

                  {/* Lighten Filter: Lifts shadows and brightens background */}
                  <Filter id="lighten" colorInterpolationFilters="sRGB">
                    <FeColorMatrix
                      type="matrix"
                      values="
                        1.28  0     0     0   0.16
                        0     1.28  0     0   0.16
                        0     0     1.28  0   0.16
                        0     0     0     1   0"
                    />
                  </Filter>

                  {/* Invert Filter: Dark mode inverse */}
                  <Filter id="invert" colorInterpolationFilters="sRGB">
                    <FeColorMatrix
                      type="matrix"
                      values="
                        -1   0   0  0  1
                         0  -1   0  0  1
                         0   0  -1  0  1
                         0   0   0  1  0"
                    />
                  </Filter>

                  {/* No Shadow Filter: Peripheral shadow reduction */}
                  <Filter id="no_shadow" colorInterpolationFilters="sRGB">
                    <FeColorMatrix
                      type="matrix"
                      values="
                        1.35 -0.15 -0.15 0  0.1
                       -0.15  1.35 -0.15 0  0.1
                       -0.15 -0.15  1.35 0  0.1
                        0     0     0    1  0"
                    />
                  </Filter>
                </Defs>

                <SvgImage
                  href={currentImageUri}
                  width={eSvgW}
                  height={eSvgH}
                  preserveAspectRatio="xMidYMid meet"
                  filter={filterAppliedOnServer || currentFilter === 'original' ? undefined : `url(#${currentFilter})`}
                />
              </Svg>

              {/* Watermark Overlay Preview */}
              {watermarkText ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.watermarkOverlay,
                    {
                      transform: [{ rotate: `${watermarkRotation}deg` }],
                      opacity: watermarkOpacity
                    }
                  ]}
                >
                  <Text
                    style={[
                      styles.watermarkText,
                      {
                        fontSize: watermarkFontSize,
                        color: watermarkColor
                      }
                    ]}
                  >
                    {watermarkText}
                  </Text>
                </View>
              ) : null}

              {/* Active Signature Stamp Preview */}
              {activeSignature && activeSignature.length > 0 && (
                <View style={styles.signatureStampOverlay}>
                  <Svg width={140} height={70} viewBox="0 0 320 160">
                    {activeSignature.map((stroke, i) => (
                      <Polyline
                        key={i}
                        points={stroke.map((p) => `${p.x},${p.y}`).join(' ')}
                        stroke={sigColor}
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                      />
                    ))}
                  </Svg>
                  <TouchableOpacity
                    style={styles.sigRemoveBtn}
                    onPress={() => setActiveSignature(null)}
                  >
                    <Text style={styles.sigRemoveText}>✕</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Active Filter Pill Badge */}
              <View style={styles.filterBadge} pointerEvents="none">
                <Text style={styles.filterBadgeText}>
                  {FILTERS.find((f) => f.id === currentFilter)?.icon}{' '}
                  {FILTERS.find((f) => f.id === currentFilter)?.name}
                </Text>
              </View>
            </View>
            );
          })()}
        </View>

        {/* Tools Row: Rotate, Signature, Watermark (100% On-Device) */}
        <View style={styles.toolsRow}>
          <TouchableOpacity
            style={styles.toolBtn}
            onPress={() => setRotationAngle((prev) => (prev + 90) % 360)}
          >
            <Text style={styles.toolBtnText}>🔄 Rotate</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.toolBtn,
              { flexDirection: 'row', alignItems: 'center', gap: 5 },
              activeSignature && styles.toolBtnActive,
              !isPro && { borderWidth: 1, borderColor: 'rgba(245, 158, 11, 0.35)' }
            ]}
            onPress={() => requirePro('Finger Signature Stamping', () => setShowSignatureModal(true))}
          >
            <Text style={styles.toolBtnText}>
              ✍️ Sign {activeSignature ? '✓' : ''}
            </Text>
            {!isPro && <ProLockBadge compact />}
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.toolBtn,
              { flexDirection: 'row', alignItems: 'center', gap: 5 },
              watermarkText ? styles.toolBtnActive : null,
              !isPro && { borderWidth: 1, borderColor: 'rgba(245, 158, 11, 0.35)' }
            ]}
            onPress={() => requirePro('Custom Security Watermarks', () => setShowWatermarkModal(true))}
          >
            <Text style={styles.toolBtnText}>
              💧 Mark {watermarkText ? '✓' : ''}
            </Text>
            {!isPro && <ProLockBadge compact />}
          </TouchableOpacity>
        </View>

        {/* Filter Carousel */}
        <View style={styles.filterCarousel}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {FILTERS.map((f) => (
              <TouchableOpacity
                key={f.id}
                style={[
                  styles.filterCard,
                  currentFilter === f.id && styles.filterCardActive
                ]}
                onPress={() => handleSelectFilter(f.id)}
                disabled={isAiProcessing}
              >
                <View style={styles.filterCardIcon}>
                  <Text style={{ fontSize: 20 }}>{f.icon}</Text>
                </View>
                <Text
                  style={[
                    styles.filterName,
                    currentFilter === f.id && styles.filterNameActive
                  ]}
                >
                  {f.name}
                </Text>
                {f.pro && !isPro && (
                  <View style={{ position: 'absolute', top: 4, right: 4 }}>
                    <ProLockBadge compact />
                  </View>
                )}
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {isAiProcessing && (
          <View
            style={[
              StyleSheet.absoluteFillObject,
              {
                backgroundColor: 'rgba(15, 23, 42, 0.78)',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 100
              }
            ]}
          >
            <ActivityIndicator size="large" color="#10B981" />
            <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '600', marginTop: 12 }}>
              {aiStatusText || 'Enhancing document...'}
            </Text>
          </View>
        )}

        {/* Watermark Editor Modal (Fully Customizable) */}
        <Modal visible={showWatermarkModal} animationType="slide" transparent>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Security Watermark</Text>
              <Text style={styles.modalSub}>
                Customize watermark text, font size, opacity, and angle.
              </Text>

              {/* Text Input */}
              <Text style={styles.controlLabel}>Watermark Text</Text>
              <TextInput
                style={styles.watermarkInput}
                value={watermarkText}
                onChangeText={setWatermarkText}
                placeholder="e.g. CONFIDENTIAL / OFFICIAL USE"
                placeholderTextColor="#64748B"
              />

              {/* Font Size Selector */}
              <Text style={styles.controlLabel}>Font Size ({watermarkFontSize}px)</Text>
              <View style={styles.pillRow}>
                {[24, 34, 44, 56, 70].map((sz) => (
                  <TouchableOpacity
                    key={sz}
                    style={[
                      styles.choicePill,
                      watermarkFontSize === sz && styles.choicePillActive
                    ]}
                    onPress={() => setWatermarkFontSize(sz)}
                  >
                    <Text
                      style={[
                        styles.choicePillText,
                        watermarkFontSize === sz && styles.choicePillTextActive
                      ]}
                    >
                      {sz}px
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Opacity Selector */}
              <Text style={styles.controlLabel}>
                Opacity ({Math.round(watermarkOpacity * 100)}%)
              </Text>
              <View style={styles.pillRow}>
                {[0.15, 0.25, 0.4, 0.65].map((op) => (
                  <TouchableOpacity
                    key={op}
                    style={[
                      styles.choicePill,
                      watermarkOpacity === op && styles.choicePillActive
                    ]}
                    onPress={() => setWatermarkOpacity(op)}
                  >
                    <Text
                      style={[
                        styles.choicePillText,
                        watermarkOpacity === op && styles.choicePillTextActive
                      ]}
                    >
                      {Math.round(op * 100)}%
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Rotation Selector */}
              <Text style={styles.controlLabel}>Angle ({watermarkRotation}°)</Text>
              <View style={styles.pillRow}>
                {[-45, -30, 0, 45].map((ang) => (
                  <TouchableOpacity
                    key={ang}
                    style={[
                      styles.choicePill,
                      watermarkRotation === ang && styles.choicePillActive
                    ]}
                    onPress={() => setWatermarkRotation(ang)}
                  >
                    <Text
                      style={[
                        styles.choicePillText,
                        watermarkRotation === ang && styles.choicePillTextActive
                      ]}
                    >
                      {ang === 0 ? '0° Flat' : `${ang}°`}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Live Mini Preview inside Modal */}
              <View style={styles.watermarkMiniPreview}>
                <Text
                  style={{
                    color: watermarkColor,
                    fontSize: Math.min(watermarkFontSize * 0.55, 26),
                    fontWeight: 'bold',
                    opacity: watermarkOpacity,
                    transform: [{ rotate: `${watermarkRotation}deg` }],
                    textTransform: 'uppercase'
                  }}
                  numberOfLines={1}
                >
                  {watermarkText || 'SAMPLE WATERMARK'}
                </Text>
              </View>

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.modalCancelBtn}
                  onPress={() => {
                    setWatermarkText('');
                    setShowWatermarkModal(false);
                  }}
                >
                  <Text style={styles.modalCancelText}>Remove</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.modalConfirmBtn}
                  onPress={() => setShowWatermarkModal(false)}
                >
                  <Text style={styles.modalConfirmText}>Apply Watermark</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        {/* Signature Pad Modal (Smooth Multi-stroke Polyline) */}
        <Modal
          visible={showSignatureModal}
          animationType="slide"
          transparent
          onRequestClose={() => setShowSignatureModal(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { width: SCREEN_WIDTH - 24 }]}>
              <Text style={styles.modalTitle}>Sign with Finger</Text>
              <Text style={styles.modalSub}>
                Draw your signature smoothly below. Multi-stroke dots and curves supported.
              </Text>

              {/* Ink Color Picker */}
              <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12, alignItems: 'center' }}>
                <Text style={{ color: '#94A3B8', fontSize: 13, marginRight: 4 }}>Ink:</Text>
                {[
                  { id: '#001F54', name: 'Blue Ink' },
                  { id: '#000000', name: 'Black Ink' },
                  { id: '#DC2626', name: 'Red Ink' }
                ].map((c) => (
                  <TouchableOpacity
                    key={c.id}
                    style={[
                      styles.choicePill,
                      sigColor === c.id && { backgroundColor: c.id, borderColor: '#FFFFFF', borderWidth: 1 }
                    ]}
                    onPress={() => setSigColor(c.id)}
                  >
                    <Text style={[styles.choicePillText, { color: sigColor === c.id ? '#FFFFFF' : '#94A3B8' }]}>
                      {c.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Signature Pad Canvas */}
              <View style={styles.sigPadBox} {...sigPanResponder.panHandlers}>
                <Svg style={StyleSheet.absoluteFillObject}>
                  {/* Baseline guide line */}
                  <Line x1="20" y1="130" x2={SCREEN_WIDTH - 64} y2="130" stroke="#E2E8F0" strokeWidth="1.5" strokeDasharray="6 4" />
                  
                  {/* Completed Strokes */}
                  {signatureStrokes.map((stroke, i) => (
                    <Polyline
                      key={`done_${i}`}
                      points={stroke.map((p) => `${p.x},${p.y}`).join(' ')}
                      stroke={sigColor}
                      strokeWidth="3.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    />
                  ))}

                  {/* Active Live Stroke */}
                  {currentStroke.length > 0 && (
                    <Polyline
                      points={currentStroke.map((p) => `${p.x},${p.y}`).join(' ')}
                      stroke={sigColor}
                      strokeWidth="3.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    />
                  )}
                </Svg>
              </View>

              <View style={[styles.modalActions, { justifyContent: 'space-between', alignItems: 'center' }]}>
                <TouchableOpacity
                  style={styles.modalCancelBtn}
                  onPress={() => {
                    currentStrokeRef.current = [];
                    setCurrentStroke([]);
                    setShowSignatureModal(false);
                  }}
                >
                  <Text style={styles.modalCancelText}>Cancel</Text>
                </TouchableOpacity>

                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <TouchableOpacity
                    style={styles.modalCancelBtn}
                    onPress={() => {
                      currentStrokeRef.current = [];
                      setCurrentStroke([]);
                      setSignatureStrokes([]);
                    }}
                  >
                    <Text style={styles.modalCancelText}>Clear</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.modalConfirmBtn}
                    onPress={handleApplySignature}
                  >
                    <Text style={styles.modalConfirmText}>Apply</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </View>
        </Modal>

        {renderPaywallModal()}
      </SafeAreaView>
    );
  }

  return null;
}

const createStyles = (theme) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.bg
  },
  header: {
    height: 64,
    backgroundColor: theme.bg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: theme.border
  },
  headerTitleInput: {
    color: theme.text,
    fontSize: 18,
    fontWeight: 'bold',
    padding: 0
  },
  headerSub: {
    color: theme.accent,
    fontSize: 11,
    fontWeight: '600'
  },
  badgeCount: {
    backgroundColor: theme.surface,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12
  },
  badgeCountText: {
    color: theme.textMuted,
    fontSize: 12,
    fontWeight: '600'
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 100
  },
  bannerCard: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    padding: 18,
    marginBottom: 20,
    borderWidth: theme.mode === 'light' ? 1 : 0,
    borderColor: theme.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: theme.cardShadow,
    shadowRadius: 8,
    elevation: theme.mode === 'light' ? 2 : 0
  },
  bannerTitle: {
    color: theme.text,
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 6
  },
  bannerDesc: {
    color: theme.textMuted,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 16
  },
  actionGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12
  },
  primaryActionBtn: {
    flex: 1,
    backgroundColor: theme.accentDark,
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    elevation: 3,
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4
  },
  primaryActionBtnText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 15
  },
  secondaryActionBtn: {
    flex: 1,
    backgroundColor: theme.secondaryBtnBg,
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center'
  },
  secondaryActionBtnText: {
    color: theme.secondaryBtnText,
    fontWeight: 'bold',
    fontSize: 15
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 8
  },
  pillBtn: {
    flex: 1,
    backgroundColor: theme.inputBg,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center'
  },
  pillBtnText: {
    color: theme.accent,
    fontWeight: '600',
    fontSize: 12
  },
  sectionTitle: {
    color: theme.text,
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 12
  },
  emptyState: {
    backgroundColor: theme.surface,
    borderRadius: 14,
    padding: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.borderStrong,
    borderStyle: 'dashed'
  },
  emptyIcon: {
    fontSize: 44,
    marginBottom: 12
  },
  emptyTitle: {
    color: theme.text,
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 6
  },
  emptySub: {
    color: theme.textSubtle,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18
  },
  pagesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12
  },
  pageCard: {
    width: (SCREEN_WIDTH - 44) / 2,
    backgroundColor: theme.surface,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: theme.mode === 'light' ? 1 : 0,
    borderColor: theme.border
  },
  pageThumb: {
    width: '100%',
    height: 180,
    backgroundColor: theme.inputBg
  },
  pageCardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 10
  },
  pageNum: {
    color: theme.text,
    fontSize: 12,
    fontWeight: 'bold'
  },
  pageDelText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '600'
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: theme.bg,
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: theme.border
  },
  exportBtn: {
    backgroundColor: '#10B981',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  exportBtnText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 15
  },
  btnDisabled: {
    opacity: 0.4
  },

  // Camera Styles (always dark for camera viewfinders)
  camIconBtn: {
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 44,
    paddingHorizontal: 10
  },
  camIconText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: 'bold'
  },
  frameCornerTL: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 36,
    height: 36,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderColor: '#10B981'
  },
  frameCornerTR: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 36,
    height: 36,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderColor: '#10B981'
  },
  frameCornerBL: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    width: 36,
    height: 36,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderColor: '#10B981'
  },
  frameCornerBR: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 36,
    height: 36,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderColor: '#10B981'
  },
  frameHelpText: {
    color: '#FFFFFF',
    fontSize: 13,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16
  },
  shutterOuter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center'
  },
  shutterInner: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: '#10B981'
  },

  // Crop View Styles
  editorHeader: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: theme.border
  },
  editorNavText: {
    color: theme.textMuted,
    fontSize: 15
  },
  editorTitle: {
    color: theme.text,
    fontSize: 17,
    fontWeight: 'bold'
  },
  editorDoneText: {
    color: theme.accent,
    fontSize: 15,
    fontWeight: 'bold'
  },
  cropCenterArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16
  },
  cropHandle: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 4
  },
  handleInnerDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FFFFFF'
  },
  cropBottomBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    padding: 16
  },
  cropActionBtn: {
    paddingVertical: 12,
    paddingHorizontal: 28,
    backgroundColor: theme.surface,
    borderRadius: 8,
    borderWidth: theme.mode === 'light' ? 1 : 0,
    borderColor: theme.borderStrong
  },
  cropActionText: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '600'
  },

  // Enhance Styles
  enhancePreviewBox: {
    flex: 1,
    margin: 16,
    backgroundColor: theme.inputBg,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
    borderWidth: theme.mode === 'light' ? 1 : 0,
    borderColor: theme.border
  },
  filterBadge: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#10B981'
  },
  filterBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: 'bold'
  },
  watermarkOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center'
  },
  watermarkText: {
    fontWeight: 'bold',
    textTransform: 'uppercase'
  },
  signatureStampOverlay: {
    position: 'absolute',
    bottom: 16,
    right: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    padding: 6,
    borderRadius: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 4
  },
  sigRemoveBtn: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center'
  },
  sigRemoveText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: 'bold'
  },
  toolsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: 16,
    paddingVertical: 8
  },
  toolBtn: {
    backgroundColor: theme.surface,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: theme.mode === 'light' ? 1 : 0,
    borderColor: theme.borderStrong
  },
  toolBtnActive: {
    borderColor: '#10B981',
    borderWidth: 1
  },
  toolBtnText: {
    color: theme.text,
    fontSize: 13,
    fontWeight: '600'
  },
  filterCarousel: {
    height: 90,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: theme.border
  },
  filterCard: {
    width: 74,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 6,
    borderRadius: 8,
    backgroundColor: theme.surface,
    paddingVertical: 8,
    borderWidth: theme.mode === 'light' ? 1 : 0,
    borderColor: theme.border
  },
  filterCardActive: {
    backgroundColor: '#059669',
    borderWidth: 1,
    borderColor: '#10B981'
  },
  filterCardIcon: {
    marginBottom: 4
  },
  filterName: {
    color: theme.textMuted,
    fontSize: 11,
    fontWeight: '600'
  },
  filterNameActive: {
    color: '#FFFFFF',
    fontWeight: 'bold'
  },

  // Modal Styles
  modalBackdrop: {
    flex: 1,
    backgroundColor: theme.modalBackdrop,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20
  },
  modalCard: {
    width: '100%',
    backgroundColor: theme.surface,
    borderRadius: 16,
    padding: 20
  },
  modalTitle: {
    color: theme.text,
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 6
  },
  modalSub: {
    color: theme.textMuted,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 16
  },
  controlLabel: {
    color: theme.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
    marginTop: 8
  },
  watermarkInput: {
    backgroundColor: theme.inputBg,
    color: theme.text,
    borderRadius: 8,
    padding: 12,
    fontSize: 15,
    borderWidth: 1,
    borderColor: theme.borderStrong
  },
  pillRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 6
  },
  choicePill: {
    flex: 1,
    backgroundColor: theme.inputBg,
    paddingVertical: 8,
    borderRadius: 6,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.borderStrong
  },
  choicePillActive: {
    backgroundColor: '#059669',
    borderColor: '#10B981'
  },
  choicePillText: {
    color: theme.textMuted,
    fontSize: 12,
    fontWeight: '600'
  },
  choicePillTextActive: {
    color: '#FFFFFF',
    fontWeight: 'bold'
  },
  watermarkMiniPreview: {
    height: 70,
    backgroundColor: theme.inputBg,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.borderStrong,
    marginVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden'
  },
  idSlotsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 20
  },
  idSlot: {
    flex: 1,
    height: 120,
    backgroundColor: theme.inputBg,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.borderStrong,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden'
  },
  idSlotImg: {
    width: '100%',
    height: '100%'
  },
  idSlotText: {
    color: theme.accent,
    fontSize: 13,
    fontWeight: '600'
  },
  sigPadBox: {
    height: 200,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    marginBottom: 16,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: theme.borderStrong
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 8
  },
  modalCancelBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16
  },
  modalCancelText: {
    color: theme.textMuted,
    fontSize: 14
  },
  modalConfirmBtn: {
    backgroundColor: '#10B981',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8
  },
  modalConfirmText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: 'bold'
  }
});
