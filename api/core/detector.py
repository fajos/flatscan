import cv2
import numpy as np
from typing import Tuple, List, Optional

class DocumentDetector:
    """
    Document edge detection and 4-point perspective warp engine.
    Mirrors IntSig's PageScanner (libpagescanner.so) & Polygon classes.
    """

    @staticmethod
    def order_points(pts: np.ndarray) -> np.ndarray:
        """
        Orders coordinates consistently:
        [top-left, top-right, bottom-right, bottom-left]
        """
        rect = np.zeros((4, 2), dtype="float32")
        pts = pts.reshape(4, 2)

        # Top-left has smallest sum, bottom-right has largest sum
        s = pts.sum(axis=1)
        rect[0] = pts[np.argmin(s)]
        rect[2] = pts[np.argmax(s)]

        # Top-right has smallest difference, bottom-left has largest difference
        diff = np.diff(pts, axis=1)
        rect[1] = pts[np.argmin(diff)]
        rect[3] = pts[np.argmax(diff)]

        return rect

    @classmethod
    def detect_document(cls, image: np.ndarray) -> np.ndarray:
        """
        Detects the 4 corner points of a document within an image.
        Returns coordinates ordered as [TL, TR, BR, BL] scaled to original dimensions.
        """
        orig_h, orig_w = image.shape[:2]
        # Resize to standard height for fast and consistent edge detection
        target_h = 800.0
        ratio = orig_h / target_h
        target_w = int(orig_w / ratio)
        resized = cv2.resize(image, (target_w, int(target_h)), interpolation=cv2.INTER_AREA)

        # Strategy 0 (Primary for real-world cluttered desks/tables/fabrics):
        # Fast GrabCut foreground extraction on a downscaled thumbnail with a
        # tight 2% border so full-frame receipts and books are never clipped.
        best_contour = None
        best_score = 0.0
        min_area = (target_w * target_h) * 0.08
        max_area = (target_w * target_h) * 0.96

        try:
            gc_scale = 320.0 / max(target_h, target_w)
            gc_w, gc_h = max(60, int(target_w * gc_scale)), max(60, int(target_h * gc_scale))
            small = cv2.resize(resized, (gc_w, gc_h), interpolation=cv2.INTER_AREA)
            gc_mask = np.zeros((gc_h, gc_w), np.uint8)
            bgd = np.zeros((1, 65), np.float64)
            fgd = np.zeros((1, 65), np.float64)
            mx, my = max(2, int(gc_w * 0.02)), max(2, int(gc_h * 0.02))
            cv2.grabCut(small, gc_mask, (mx, my, gc_w - 2 * mx, gc_h - 2 * my), bgd, fgd, 3, cv2.GC_INIT_WITH_RECT)
            fg = np.where((gc_mask == cv2.GC_FGD) | (gc_mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
            gk = cv2.getStructuringElement(cv2.MORPH_RECT, (9, 9))
            fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, gk, iterations=2)
            fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, gk, iterations=1)
            gc_contours, _ = cv2.findContours(fg, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            if gc_contours:
                gc_c = max(gc_contours, key=cv2.contourArea)
                gc_area_ratio = cv2.contourArea(gc_c) / float(gc_w * gc_h)
                if 0.10 <= gc_area_ratio <= 0.94:
                    hull = cv2.convexHull(gc_c)
                    peri = cv2.arcLength(hull, True)
                    approx = cv2.approxPolyDP(hull, 0.03 * peri, True)
                    pts = approx.reshape(-1, 2).astype("float32") if len(approx) == 4 else hull.reshape(-1, 2).astype("float32")
                    s = pts.sum(axis=1)
                    d = np.diff(pts, axis=1)
                    quad = np.array([
                        pts[np.argmin(s)],
                        pts[np.argmin(d)],
                        pts[np.argmax(s)],
                        pts[np.argmax(d)]
                    ], dtype="float32") / gc_scale
                    quad[:, 0] = np.clip(quad[:, 0], 0, target_w - 1)
                    quad[:, 1] = np.clip(quad[:, 1], 0, target_h - 1)
                    quad_c = quad.reshape(4, 1, 2)
                    quad_area = cv2.contourArea(quad_c)
                    if quad_area >= min_area and (cv2.contourArea(gc_c) / (gc_scale ** 2)) / max(quad_area, 1.0) >= 0.72:
                        best_contour = quad_c
                        best_score = quad_area
        except Exception:
            pass

        # Fallback multi-strategy edge & region detection if GrabCut didn't find a clear document
        if best_contour is None:
            gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY)
            blurred = cv2.GaussianBlur(gray, (5, 5), 0)
            candidate_masks = []

            # Strategy 1: Bilateral filter + Canny edges
            filtered = cv2.bilateralFilter(blurred, 9, 75, 75)
            edged = cv2.Canny(filtered, 40, 140)
            kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5))
            candidate_masks.append(cv2.morphologyEx(edged, cv2.MORPH_CLOSE, kernel, iterations=2))

            # Strategy 2: Otsu on LAB luminance (great for bright paper on dark desk)
            lab_l = cv2.cvtColor(resized, cv2.COLOR_BGR2LAB)[:, :, 0]
            _, otsu = cv2.threshold(cv2.GaussianBlur(lab_l, (7, 7), 0), 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
            candidate_masks.append(cv2.morphologyEx(otsu, cv2.MORPH_CLOSE, kernel, iterations=2))

            for mask in candidate_masks:
                contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
                contours = sorted(contours, key=cv2.contourArea, reverse=True)[:8]

                for c in contours:
                    area = cv2.contourArea(c)
                    if area < min_area or area > max_area:
                        continue

                    peri = cv2.arcLength(c, True)
                    approx = cv2.approxPolyDP(c, 0.02 * peri, True)

                    if len(approx) == 4 and cv2.isContourConvex(approx):
                        rect_area = cv2.contourArea(approx)
                        if rect_area > best_score:
                            best_score = rect_area
                            best_contour = approx
                        break

                    hull = cv2.convexHull(c)
                    hull_peri = cv2.arcLength(hull, True)
                    hull_approx = cv2.approxPolyDP(hull, 0.03 * hull_peri, True)
                    if len(hull_approx) == 4 and cv2.isContourConvex(hull_approx):
                        rect_area = cv2.contourArea(hull_approx)
                        if rect_area > best_score:
                            best_score = rect_area
                            best_contour = hull_approx

        doc_contour = best_contour

        if doc_contour is None:
            # Default to 5% inset border around image
            margin_x = int(target_w * 0.05)
            margin_y = int(target_h * 0.05)
            corners = np.array([
                [margin_x, margin_y],
                [target_w - margin_x, margin_y],
                [target_w - margin_x, int(target_h) - margin_y],
                [margin_x, int(target_h) - margin_y]
            ], dtype="float32")
        else:
            corners = doc_contour.reshape(4, 2).astype("float32")

        # Scale corners back to original image dimensions
        corners = corners * ratio
        return cls.order_points(corners)

    @staticmethod
    def _estimate_true_aspect_ratio(rect: np.ndarray, img_shape: Tuple[int, int]) -> Optional[float]:
        """
        Estimates the true physical aspect ratio (width / height) of a tilted
        rectangular document from its 4 projected corners using Zhang's projective
        geometry formula (whiteboard / document rectification).
        Returns None if geometry is near-degenerate (falls back to edge lengths).
        """
        (tl, tr, br, bl) = rect
        h, w = img_shape[:2]
        cx, cy = w / 2.0, h / 2.0

        m1 = np.array([tl[0] - cx, tl[1] - cy, 1.0], dtype=np.float64)
        m2 = np.array([tr[0] - cx, tr[1] - cy, 1.0], dtype=np.float64)
        m3 = np.array([bl[0] - cx, bl[1] - cy, 1.0], dtype=np.float64)
        m4 = np.array([br[0] - cx, br[1] - cy, 1.0], dtype=np.float64)

        try:
            k2 = np.dot(np.cross(m1, m4), m3) / (np.dot(np.cross(m2, m4), m3) + 1e-12)
            k3 = np.dot(np.cross(m1, m4), m2) / (np.dot(np.cross(m3, m4), m2) + 1e-12)
            n2 = k2 * m2 - m1
            n3 = k3 * m3 - m1

            if abs(n2[2]) < 1e-6 or abs(n3[2]) < 1e-6:
                return None

            f_sq = -((n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]))
            if f_sq <= 0 or not np.isfinite(f_sq):
                return None

            f = np.sqrt(f_sq)
            K_inv = np.diag([1.0 / f, 1.0 / f, 1.0])
            ratio = np.linalg.norm(K_inv @ n2) / (np.linalg.norm(K_inv @ n3) + 1e-12)

            if 0.3 <= ratio <= 3.5 and np.isfinite(ratio):
                return float(ratio)
        except Exception:
            return None
        return None

    @classmethod
    def four_point_transform(cls, image: np.ndarray, pts: np.ndarray) -> np.ndarray:
        """
        Performs aspect-ratio-preserving 4-point perspective warp (homography transform)
        to produce a flat, full-screen top-down rectangular view of the document
        without stretching or distorting the content.
        """
        rect = cls.order_points(pts)
        (tl, tr, br, bl) = rect

        # Calculate width & height of new image
        width_a = np.sqrt(((br[0] - bl[0]) ** 2) + ((br[1] - bl[1]) ** 2))
        width_b = np.sqrt(((tr[0] - tl[0]) ** 2) + ((tr[1] - tl[1]) ** 2))
        max_width = max(int(width_a), int(width_b))

        height_a = np.sqrt(((tr[0] - br[0]) ** 2) + ((tr[1] - br[1]) ** 2))
        height_b = np.sqrt(((tl[0] - bl[0]) ** 2) + ((tl[1] - bl[1]) ** 2))
        max_height = max(int(height_a), int(height_b))

        # Preserve true physical aspect ratio if strongly tilted in 3D perspective
        est_ratio = cls._estimate_true_aspect_ratio(rect, image.shape[:2])
        if est_ratio is not None:
            raw_ratio = max_width / max(max_height, 1)
            # Only adjust if perspective foreshortening caused noticeable distortion
            if abs(est_ratio - raw_ratio) / max(raw_ratio, 0.1) > 0.06:
                if est_ratio > raw_ratio:
                    max_width = int(round(max_height * est_ratio))
                else:
                    max_height = int(round(max_width / est_ratio))

        # Ensure valid, bounded dimensions
        max_width = max(min(max_width, 4000), 100)
        max_height = max(min(max_height, 5000), 100)

        # Destination points for flat rectangular warp
        dst = np.array([
            [0, 0],
            [max_width - 1, 0],
            [max_width - 1, max_height - 1],
            [0, max_height - 1]
        ], dtype="float32")

        # Compute perspective transform matrix & apply warp
        M = cv2.getPerspectiveTransform(rect, dst)
        warped = cv2.warpPerspective(image, M, (max_width, max_height), flags=cv2.INTER_CUBIC)

        return warped

    @classmethod
    def dewarp_curved_page(cls, image: np.ndarray) -> np.ndarray:
        """
        Straightens curved, bent, or bowed document pages (e.g., open books,
        folded sheets, curled receipts) without distorting text characters.

        Measures local vertical text-line slope across horizontal strips using
        morphological horizontal run-length blobs, integrates the smooth bow
        curve y_offset(x), and applies a continuous 2D cv2.remap warp.
        Already-flat pages have ~0 measured curvature and pass through untouched.
        """
        h, w = image.shape[:2]
        if h < 120 or w < 120:
            return image

        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)

        # Extract text-line ink mask via adaptive threshold
        bw = cv2.adaptiveThreshold(
            cv2.GaussianBlur(gray, (5, 5), 0),
            255,
            cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
            cv2.THRESH_BINARY_INV,
            21,
            10,
        )

        # Connect characters into horizontal text-line bands
        k_w = max(15, int(w * 0.03))
        horiz_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (k_w, 3))
        lines_mask = cv2.morphologyEx(bw, cv2.MORPH_CLOSE, horiz_kernel)

        # Sample local text-line slopes across vertical columns to estimate page bow
        num_cols = 12
        col_w = w / num_cols
        col_centers = []
        col_slopes = []

        for i in range(num_cols):
            x0 = int(i * col_w)
            x1 = int((i + 1) * col_w)
            strip = lines_mask[:, x0:x1]
            contours, _ = cv2.findContours(strip, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

            slopes = []
            for c in contours:
                bx, by, bw_c, bh_c = cv2.boundingRect(c)
                # Keep elongated horizontal text-line segments only
                if bw_c >= col_w * 0.45 and 4 <= bh_c <= h * 0.08:
                    [vx, vy, _, _] = cv2.fitLine(c, cv2.DIST_L2, 0, 0.01, 0.01)
                    vx_f = float(vx[0])
                    vy_f = float(vy[0])
                    if abs(vx_f) > 1e-4:
                        slope = vy_f / vx_f
                        # Clamp realistic page-bend slopes (< ~18 degrees)
                        if abs(slope) < 0.32:
                            slopes.append(slope)

            if len(slopes) >= 2:
                col_centers.append((x0 + x1) * 0.5)
                col_slopes.append(float(np.median(slopes)))

        # Need enough column measurements to reliably model curvature
        if len(col_centers) < 4:
            return image

        # Fit a smooth quadratic to dy/dx(x), then integrate to get y_offset(x)
        xs = np.array(col_centers, dtype=np.float64) / float(w)
        ys = np.array(col_slopes, dtype=np.float64)

        # Degree-2 slope -> Degree-3 vertical displacement curve
        poly_slope = np.polyfit(xs, ys, deg=2)
        x_grid = np.linspace(0.0, 1.0, w, dtype=np.float64)
        slope_curve = np.polyval(poly_slope, x_grid)

        # Integrate slope_curve * dx to get vertical displacement in pixels
        y_offset = np.cumsum(slope_curve) * (1.0 / w) * w
        y_offset -= np.mean(y_offset)

        # If curvature is negligible (< 3 pixels peak-to-peak), skip remap to avoid blur
        peak_to_peak = float(np.max(y_offset) - np.min(y_offset))
        if peak_to_peak < 3.0:
            return image

        # Clamp maximum displacement to 12% of page height to prevent over-warping
        max_shift = h * 0.12
        y_offset = np.clip(y_offset, -max_shift, max_shift).astype(np.float32)

        # Build continuous 2D remap grids
        map_x = np.tile(np.arange(w, dtype=np.float32), (h, 1))
        map_y = np.tile(np.arange(h, dtype=np.float32).reshape(h, 1), (1, w))
        map_y = map_y + y_offset.reshape(1, w)

        dewarped = cv2.remap(
            image,
            map_x,
            map_y,
            interpolation=cv2.INTER_CUBIC,
            borderMode=cv2.BORDER_REPLICATE,
        )
        return dewarped

    @classmethod
    def deskew_document(cls, image: np.ndarray, max_angle: float = 10.0) -> np.ndarray:
        """
        Automatically straightens small residual page tilt (up to +/- max_angle degrees)
        based on detected horizontal text lines.
        """
        h, w = image.shape[:2]
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        edges = cv2.Canny(gray, 50, 150, apertureSize=3)
        lines = cv2.HoughLinesP(
            edges, 1, np.pi / 180.0, threshold=80, minLineLength=max(40, int(w * 0.12)), maxLineGap=10
        )
        if lines is None or len(lines) < 3:
            return image

        angles = []
        for x1, y1, x2, y2 in lines.reshape(-1, 4):
            angle = np.degrees(np.arctan2(y2 - y1, x2 - x1))
            if abs(angle) <= max_angle:
                angles.append(angle)

        if len(angles) < 3:
            return image

        median_angle = float(np.median(angles))
        if abs(median_angle) < 0.4:
            return image

        center = (w / 2.0, h / 2.0)
        rot_mat = cv2.getRotationMatrix2D(center, median_angle, 1.0)
        return cv2.warpAffine(
            image,
            rot_mat,
            (w, h),
            flags=cv2.INTER_CUBIC,
            borderMode=cv2.BORDER_REPLICATE,
        )

    @staticmethod
    def rotate_image(image: np.ndarray, angle: int) -> np.ndarray:
        """
        Rotates image by 90, 180, or 270 degrees clockwise.
        """
        angle = angle % 360
        if angle == 90:
            return cv2.rotate(image, cv2.ROTATE_90_CLOCKWISE)
        elif angle == 180:
            return cv2.rotate(image, cv2.ROTATE_180)
        elif angle == 270:
            return cv2.rotate(image, cv2.ROTATE_90_COUNTERCLOCKWISE)
        return image
