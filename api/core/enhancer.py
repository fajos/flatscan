import cv2
import numpy as np
from enum import Enum
from typing import Dict, Any

class FilterType(str, Enum):
    ORIGINAL = "original"
    MAGIC_COLOR = "magic"
    LIGHTEN = "lighten"
    BW = "bw"
    BW2 = "bw2"
    GRAYSCALE = "grayscale"
    NO_SHADOW = "no_shadow"
    INVERT = "invert"

class ImageEnhancer:
    """
    CamScanner image enhancement and color correction engine.
    Mirrors IntSig's MagicEnhancer (libmagicenhancer.so) & ImageProcessor.
    """

    @classmethod
    def apply_filter(cls, image: np.ndarray, filter_type: FilterType) -> np.ndarray:
        """
        Dispatches to the specified filter algorithm.
        """
        if filter_type == FilterType.ORIGINAL:
            return image.copy()
        elif filter_type == FilterType.MAGIC_COLOR:
            return cls.magic_color(image)
        elif filter_type == FilterType.LIGHTEN:
            return cls.lighten(image)
        elif filter_type == FilterType.BW:
            return cls.black_and_white(image)
        elif filter_type == FilterType.BW2:
            return cls.black_and_white_sauvola(image)
        elif filter_type == FilterType.GRAYSCALE:
            return cls.grayscale_clahe(image)
        elif filter_type == FilterType.NO_SHADOW:
            return cls.remove_shadows(image)
        elif filter_type == FilterType.INVERT:
            return cls.invert(image)
        else:
            return image.copy()

    @staticmethod
    def magic_color(image: np.ndarray) -> np.ndarray:
        """
        CamScanner's signature "Magic Color" (Silver Bullet) filter.
        1. Estimates background illumination using large morphological kernel
        2. Normalizes background to pure white (#FFFFFF) via division
        3. Enhances text contrast via CLAHE on luminance
        4. Boosts color saturation so colored stamps/signatures pop
        5. Applies unsharp masking for crisp text edges
        """
        # Work in float for precision
        img_float = image.astype(np.float32)

        # 1. Background illumination estimation per channel
        # A morphological close or large dilation approximates the paper background
        kernel_size = max(25, int(min(image.shape[:2]) / 25))
        if kernel_size % 2 == 0:
            kernel_size += 1
        kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (kernel_size, kernel_size))

        norm_channels = []
        for i in range(3):
            ch = img_float[:, :, i]
            # Dilate to get local background envelope
            bg = cv2.dilate(ch, kernel)
            bg = cv2.GaussianBlur(bg, (kernel_size, kernel_size), 0)
            # Avoid division by zero
            bg = np.maximum(bg, 1.0)
            # Normalize channel: background maps to 255
            norm = (ch / bg) * 255.0
            norm_channels.append(np.clip(norm, 0, 255).astype(np.uint8))

        normalized = cv2.merge(norm_channels)

        # 2. Local contrast enhancement using CLAHE in LAB space
        lab = cv2.cvtColor(normalized, cv2.COLOR_BGR2LAB)
        l, a, b = cv2.split(lab)
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        l_enhanced = clahe.apply(l)
        enhanced_lab = cv2.merge((l_enhanced, a, b))
        enhanced_bgr = cv2.cvtColor(enhanced_lab, cv2.COLOR_LAB2BGR)

        # 3. Color saturation boost in HSV (preserves ink stamps and colored signatures)
        hsv = cv2.cvtColor(enhanced_bgr, cv2.COLOR_BGR2HSV).astype(np.float32)
        h, s, v = cv2.split(hsv)
        s = np.clip(s * 1.3, 0, 255)  # Boost saturation 30%
        # Curve adjustment on value: stretch highlights to pure white
        v = np.clip((v - 40.0) * (255.0 / (230.0 - 40.0)), 0, 255)
        enhanced_hsv = cv2.merge((h, s, v)).astype(np.uint8)
        color_boosted = cv2.cvtColor(enhanced_hsv, cv2.COLOR_HSV2BGR)

        # 4. Text sharpening (unsharp mask)
        gaussian = cv2.GaussianBlur(color_boosted, (0, 0), 2.0)
        sharpened = cv2.addWeighted(color_boosted, 1.3, gaussian, -0.3, 0)

        return np.clip(sharpened, 0, 255).astype(np.uint8)

    @staticmethod
    def lighten(image: np.ndarray) -> np.ndarray:
        """
        Lifts shadows and boosts overall brightness with gamma correction.
        """
        # Gamma correction gamma = 0.75
        inv_gamma = 0.75
        table = np.array([((i / 255.0) ** inv_gamma) * 255 for i in range(256)]).astype("uint8")
        gamma_corrected = cv2.LUT(image, table)

        # Histogram stretch highlights
        res = cv2.convertScaleAbs(gamma_corrected, alpha=1.1, beta=10)
        return res

    @staticmethod
    def black_and_white(image: np.ndarray) -> np.ndarray:
        """
        CamScanner B&W mode: High contrast document binarization using
        adaptive Gaussian thresholding + Otsu hybrid.
        """
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        # Bilateral filter reduces noise while preserving character boundaries
        denoised = cv2.bilateralFilter(gray, 7, 50, 50)

        # Adaptive Gaussian threshold
        block_size = max(11, int(min(image.shape[:2]) / 35))
        if block_size % 2 == 0:
            block_size += 1
        bw = cv2.adaptiveThreshold(
            denoised, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
            cv2.THRESH_BINARY, block_size, 10
        )
        # Convert back to 3-channel BGR for consistent downstream pipeline
        return cv2.cvtColor(bw, cv2.COLOR_GRAY2BGR)

    @staticmethod
    def black_and_white_sauvola(image: np.ndarray, k: float = 0.2, r: float = 128.0) -> np.ndarray:
        """
        CamScanner B&W 2 mode: Sauvola local adaptive binarization.
        Best for faint pencil, colored paper, or degraded text.
        Threshold: T = m * (1 + k * (s / r - 1))
        """
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY).astype(np.float32)

        win_size = max(15, int(min(image.shape[:2]) / 30))
        if win_size % 2 == 0:
            win_size += 1

        mean = cv2.boxFilter(gray, -1, (win_size, win_size))
        sq_mean = cv2.boxFilter(gray ** 2, -1, (win_size, win_size))
        variance = np.maximum(sq_mean - (mean ** 2), 0)
        std = np.sqrt(variance)

        thresh = mean * (1.0 + k * ((std / r) - 1.0))
        binary = np.where(gray > thresh, 255, 0).astype(np.uint8)

        return cv2.cvtColor(binary, cv2.COLOR_GRAY2BGR)

    @staticmethod
    def grayscale_clahe(image: np.ndarray) -> np.ndarray:
        """
        Grayscale with Contrast Limited Adaptive Histogram Equalization.
        """
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        enhanced = clahe.apply(gray)
        return cv2.cvtColor(enhanced, cv2.COLOR_GRAY2BGR)

    @staticmethod
    def remove_shadows(image: np.ndarray) -> np.ndarray:
        """
        Shadow removal algorithm replicating CamScanner's 'No Shadow' mode.
        Extracts background illumination plane via morphological opening and divides.
        """
        rgb_planes = cv2.split(image)
        result_planes = []
        for plane in rgb_planes:
            dilated = cv2.dilate(plane, np.ones((7, 7), np.uint8))
            bg_img = cv2.medianBlur(dilated, 21)
            diff_img = 255 - cv2.absdiff(plane, bg_img)
            norm_img = cv2.normalize(diff_img, None, alpha=0, beta=255, norm_type=cv2.NORM_MINMAX, dtype=cv2.CV_8UC1)
            result_planes.append(norm_img)

        result = cv2.merge(result_planes)
        return result

    @staticmethod
    def flatten_wrinkles(image: np.ndarray) -> np.ndarray:
        """
        Color-safe illumination flattener that evens out paper fold shadows and
        uneven desk lighting without darkening white text or distorting colors
        on book covers, IDs, or photos.

        Estimates a smooth low-frequency illumination field and applies a
        shadow-lift-only gain (>= 1.0) proportionally across BGR channels so
        original hue, saturation, and bright highlights stay 100% faithful.
        """
        h, w = image.shape[:2]
        lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
        l_ch = lab[:, :, 0].astype(np.float32)

        # Estimate smooth low-frequency illumination on a small thumbnail so
        # text strokes and graphics are never absorbed into the lighting map
        short_side = min(h, w)
        scale = min(1.0, 64.0 / max(short_side, 1))
        small_w = max(8, int(round(w * scale)))
        small_h = max(8, int(round(h * scale)))
        l_small = cv2.resize(l_ch, (small_w, small_h), interpolation=cv2.INTER_AREA)
        illum_small = cv2.GaussianBlur(l_small, (0, 0), sigmaX=6.0, sigmaY=6.0)
        illum = cv2.resize(illum_small, (w, h), interpolation=cv2.INTER_CUBIC)
        illum = np.maximum(illum, 1.0)

        # Lift only shadowed/creased regions toward the page's well-lit 75th
        # percentile illumination; never darken bright highlights or white text
        target_l = float(np.percentile(illum, 75))
        gain = np.clip(target_l / illum, 1.0, 1.35)

        # Blend 70% shadow-lifted + 30% original for natural, noise-free lighting
        effective_gain = 1.0 + 0.70 * (gain - 1.0)
        flat_bgr = np.clip(image.astype(np.float32) * effective_gain[:, :, np.newaxis], 0, 255).astype(np.uint8)

        # Gentle text edge crispening
        blur = cv2.GaussianBlur(flat_bgr, (0, 0), 1.2)
        sharpened = cv2.addWeighted(flat_bgr, 1.12, blur, -0.12, 0)
        return np.clip(sharpened, 0, 255).astype(np.uint8)

    @staticmethod
    def invert(image: np.ndarray) -> np.ndarray:
        """
        Inverted negative mode.
        """
        return cv2.bitwise_not(image)
