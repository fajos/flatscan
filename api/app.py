import base64
import io
import cv2
import numpy as np
from PIL import Image, ImageOps
from flask import Flask, request, jsonify

from core.detector import DocumentDetector
from core.enhancer import ImageEnhancer, FilterType

app = Flask(__name__)
app.config['MAX_CONTENT_LENGTH'] = 32 * 1024 * 1024  # 32MB limit


@app.after_request
def add_cors_headers(response):
    response.headers['Access-Control-Allow-Origin'] = '*'
    response.headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization'
    response.headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
    return response


def _decode_base64_image(data_url: str):
    if not data_url:
        return None
    if ',' in data_url:
        data_url = data_url.split(',', 1)[1]
    raw = base64.b64decode(data_url)
    # Normalize EXIF orientation via Pillow so iPhone/Android portrait photos are always upright
    try:
        pil_img = Image.open(io.BytesIO(raw))
        pil_img = ImageOps.exif_transpose(pil_img).convert('RGB')
        rgb = np.array(pil_img)
        return cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    except Exception:
        arr = np.frombuffer(raw, np.uint8)
        return cv2.imdecode(arr, cv2.IMREAD_COLOR)


def _encode_base64_jpeg(img: np.ndarray, quality: int = 92) -> str:
    ok, buf = cv2.imencode('.jpg', img, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
    if not ok:
        raise ValueError('Failed to encode JPEG')
    return 'data:image/jpeg;base64,' + base64.b64encode(buf.tobytes()).decode('ascii')


@app.route('/', methods=['GET'])
def index():
    return jsonify({
        'service': 'FlatScan OpenCV API',
        'status': 'ok',
        'endpoints': ['/api/mobile/health', '/api/mobile/detect', '/api/mobile/process']
    })


@app.route('/api/mobile/health', methods=['GET', 'OPTIONS'])
def api_mobile_health():
    if request.method == 'OPTIONS':
        return ('', 204)
    return jsonify({'success': True, 'status': 'online', 'engine': 'flatscan-opencv'})


@app.route('/api/mobile/detect', methods=['POST', 'OPTIONS'])
def api_mobile_detect():
    if request.method == 'OPTIONS':
        return ('', 204)
    try:
        data = request.get_json(force=True)
        image_b64 = data.get('image')
        img = _decode_base64_image(image_b64)
        if img is None:
            return jsonify({'success': False, 'error': 'Invalid image data'}), 400

        h, w = img.shape[:2]
        corners = DocumentDetector.detect_document(img)
        norm_corners = [
            [round(float(pt[0]) / max(w, 1), 4), round(float(pt[1]) / max(h, 1), 4)]
            for pt in corners
        ]
        return jsonify({
            'success': True,
            'width': w,
            'height': h,
            'corners': corners.tolist(),
            'normalized_corners': norm_corners
        })
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


@app.route('/api/mobile/process', methods=['POST', 'OPTIONS'])
def api_mobile_process():
    if request.method == 'OPTIONS':
        return ('', 204)
    try:
        data = request.get_json(force=True)
        image_b64 = data.get('image')
        img = _decode_base64_image(image_b64)
        if img is None:
            return jsonify({'success': False, 'error': 'Invalid image data'}), 400

        h, w = img.shape[:2]
        skip_warp = bool(data.get('skip_warp', False))
        do_dewarp = bool(data.get('dewarp', True))
        do_deskew = bool(data.get('deskew', True))
        do_flatten = bool(data.get('flatten_wrinkles', False))
        filter_str = data.get('filter', 'original')

        if skip_warp:
            warped = img
        else:
            norm_corners = data.get('normalized_corners')
            if norm_corners and len(norm_corners) == 4:
                pts = np.array([[c[0] * w, c[1] * h] for c in norm_corners], dtype='float32')
            else:
                pts = DocumentDetector.detect_document(img)
            warped = DocumentDetector.four_point_transform(img, pts)

        if do_dewarp:
            warped = DocumentDetector.dewarp_curved_page(warped)
        if do_deskew:
            warped = DocumentDetector.deskew_document(warped)
        if do_flatten:
            warped = ImageEnhancer.flatten_wrinkles(warped)

        try:
            f_enum = FilterType(filter_str)
        except ValueError:
            f_enum = FilterType.ORIGINAL
        enhanced = ImageEnhancer.apply_filter(warped, f_enum)

        eh, ew = enhanced.shape[:2]
        return jsonify({
            'success': True,
            'width': ew,
            'height': eh,
            'image': _encode_base64_jpeg(enhanced, quality=92)
        })
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=7860)
