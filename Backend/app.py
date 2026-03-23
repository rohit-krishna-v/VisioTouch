from flask import Flask, request, jsonify, send_file
from flask_cors import CORS
import pyttsx3
import threading
import time
import os
import io
import fitz  # PyMuPDF
import docx
from PIL import Image
import pytesseract

try:
    import serial
    SERIAL_AVAILABLE = True
except ImportError:
    SERIAL_AVAILABLE = False

from braille import (
    encode_text,
    chunk_for_display,
    tokens_to_patterns,
    ai_summary,
    patterns_to_unicode
)

app = Flask(__name__)
CORS(app)

# ── Config ────────────────────────────────────────────────────────
ARDUINO_PORT     = 'COM3'        # change to /dev/ttyUSB0 on Linux/Mac
BAUD_RATE        = 9600
MAX_CELLS        = 60
INTER_CHAR_DELAY = 1.2           # seconds between chars sent to Arduino

# ── Arduino connection ────────────────────────────────────────────
arduino = None

def connect_arduino():
    global arduino
    if not SERIAL_AVAILABLE:
        print("pyserial not installed — running software-only mode")
        return
    try:
        arduino = serial.Serial(ARDUINO_PORT, BAUD_RATE, timeout=1)
        time.sleep(2)
        print(f"Arduino connected on {ARDUINO_PORT}")
    except Exception as e:
        print(f"Arduino not connected ({e}) — software-only mode")
        arduino = None

connect_arduino()

# ── Helpers ───────────────────────────────────────────────────────
def send_to_arduino(patterns):
    if not arduino:
        return
    def _run():
        for pat in patterns:
            try:
                arduino.write((pat + '\n').encode())
                time.sleep(INTER_CHAR_DELAY)
            except Exception as e:
                print(f"Serial error: {e}")
    threading.Thread(target=_run, daemon=True).start()


def speak_async(text):
    def _run():
        try:
            engine = pyttsx3.init()
            engine.setProperty('rate', 150)
            engine.say(text)
            engine.runAndWait()
        except Exception as e:
            print(f"TTS error: {e}")
    threading.Thread(target=_run, daemon=True).start()


def extract_pdf(file):
    file_bytes = file.read()
    doc = fitz.open(stream=file_bytes, filetype="pdf")
    pages_text = []
    
    for page in doc:
        text = page.get_text()
        if text:
            pages_text.append(text.strip())
            
        # Extract images from PDF
        image_list = page.get_images(full=True)
        for img in image_list:
            xref = img[0]
            try:
                base_image = doc.extract_image(xref)
                image_bytes = base_image["image"]
                image = Image.open(io.BytesIO(image_bytes))
                
                # Perform OCR
                ocr_text = pytesseract.image_to_string(image)
                if ocr_text.strip():
                    pages_text.append("\n[Image OCR Text]: " + ocr_text.strip() + "\n")
            except Exception as e:
                print(f"Error extracting/OCRing PDF image (Is Tesseract installed?): {e}")
                
    return ' '.join(pages_text)


def extract_docx(file):
    file_bytes = io.BytesIO(file.read())
    doc = docx.Document(file_bytes)
    
    parts = []
    for para in doc.paragraphs:
        if para.text.strip():
            parts.append(para.text.strip())
            
    # Extract images from DOCX
    for rel in doc.part.rels.values():
        if "image" in rel.reltype:
            try:
                image_bytes = rel.target_part.blob
                image = Image.open(io.BytesIO(image_bytes))
                # Perform OCR
                ocr_text = pytesseract.image_to_string(image)
                if ocr_text.strip():
                    parts.append("\n[Image OCR Text]: " + ocr_text.strip() + "\n")
            except Exception as e:
                print(f"Error extracting/OCRing DOCX image (Is Tesseract installed?): {e}")
                
    return '\n'.join(parts)


def extract_txt(file):
    return file.read().decode('utf-8', errors='ignore')


def build_response(text, display_text=None):
    """
    Central conversion function.
    Takes raw text, returns full token + pattern data.
    ALL encoding happens here in Python.
    """
    all_tokens  = encode_text(text)
    disp_tokens = chunk_for_display(all_tokens, MAX_CELLS)
    all_patterns = tokens_to_patterns(all_tokens)
    disp_patterns = tokens_to_patterns(disp_tokens)

    return {
        'full_text'    : text,
        'display_text' : display_text or text,
        'tokens'       : all_tokens,
        'patterns'     : all_patterns,
        'disp_patterns': disp_patterns,
        'total_chars'  : len(all_tokens),
        'displayed'    : len(disp_tokens),
        'max_cells'    : MAX_CELLS,
    }



@app.route('/')
def home():
    return jsonify({'status': 'Braille backend running', 'max_cells': MAX_CELLS})


@app.route('/app')
def serve_app():
    return send_file('../frontend/index.html')


@app.route('/convert', methods=['POST'])
def convert():
    """
    Convert plain text → Braille tokens.
    Called by the textarea input in the mobile app.
    All encoding is done in Python here.
    """
    data = request.get_json()
    if not data or 'text' not in data:
        return jsonify({'error': 'No text provided'}), 400

    raw = data.get('text', '').strip()
    if not raw:
        return jsonify({'error': 'Text is empty'}), 400

    result = build_response(raw)
    send_to_arduino(result['disp_patterns'])

    return jsonify(result)


@app.route('/upload', methods=['POST'])
def upload():
    if 'file' not in request.files:
        return jsonify({'error': 'No file uploaded'}), 400

    file = request.files['file']
    fname = file.filename.lower()

    try:
        if fname.endswith('.pdf'):
            full_text = extract_pdf(file)
        elif fname.endswith('.docx'):
            full_text = extract_docx(file)
        elif fname.endswith('.txt'):
            full_text = extract_txt(file)
        else:
            return jsonify({'error': 'Only PDF, DOCX, and TXT files supported'}), 400
    except Exception as e:
        return jsonify({'error': f'Could not read file: {str(e)}'}), 500

    if not full_text.strip():
        return jsonify({'error': 'No readable text found'}), 400

    result = build_response(full_text)
    send_to_arduino(result['disp_patterns'])

    return jsonify(result)


@app.route('/summarize', methods=['POST'])
def summarize():
    data = request.get_json()
    text = data.get('text', '').strip() if data else ''

    if not text:
        return jsonify({'error': 'No text to summarize'}), 400

    summary = ai_summary(text)
    result  = build_response(summary, display_text=summary)
    result['summary'] = summary

    send_to_arduino(result['disp_patterns'])
    return jsonify(result)


@app.route('/speak', methods=['POST'])
def speak():
    data = request.get_json()
    text = (data.get('text', '') if data else '').strip()[:500]

    if not text:
        return jsonify({'error': 'No text provided'}), 400

    speak_async(text)
    return jsonify({'status': 'speaking'})


@app.route('/download_braille', methods=['POST'])
def download_braille():
    data = request.get_json()
    if not data or 'text' not in data:
        return jsonify({'error': 'No text provided'}), 400

    raw = data.get('text', '')
    if not raw:
        return jsonify({'error': 'Text is empty'}), 400

    all_tokens = encode_text(raw)
    all_patterns = tokens_to_patterns(all_tokens)
    unicode_text = patterns_to_unicode(all_patterns)
    
    # Send as file attachment
    output = io.BytesIO(unicode_text.encode('utf-8'))
    return send_file(
        output, 
        mimetype="text/plain", 
        as_attachment=True, 
        download_name="braille_output.txt"
    )


@app.route('/status', methods=['GET'])
def status():
    return jsonify({
        'arduino_connected': arduino is not None,
        'port'             : ARDUINO_PORT,
        'max_cells'        : MAX_CELLS,
        'serial_available' : SERIAL_AVAILABLE,
    })


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)