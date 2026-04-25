from fastapi import FastAPI, UploadFile, File, Query
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import shutil, os, uuid, webbrowser, threading
from PIL import Image

app = FastAPI(title="ImgTool Pro API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR = "uploads"
OUTPUT_DIR = "converted"
os.makedirs(UPLOAD_DIR, exist_ok=True)
os.makedirs(OUTPUT_DIR, exist_ok=True)

# Supported formats and their PIL save format strings
FORMAT_MAP = {
    "png": "PNG",
    "jpg": "JPEG",
    "jpeg": "JPEG",
    "webp": "WEBP",
    "ico": "ICO",
    "gif": "GIF",
    "bmp": "BMP",
    "tiff": "TIFF",
    "tif": "TIFF",
    "avif": "AVIF",
}

# Formats that require RGB (no alpha)
RGB_ONLY = {"jpg", "jpeg", "bmp"}

# Formats that support quality parameter
QUALITY_FORMATS = {"jpg", "jpeg", "webp", "avif"}


@app.post("/convert")
async def convert_image_endpoint(
    file: UploadFile = File(...),
    target_format: str = Query("png"),
    width: int = Query(None, gt=0, le=8000),
    height: int = Query(None, gt=0, le=8000),
    quality: int = Query(90, ge=10, le=100),
):
    fmt = target_format.lower().strip(".")
    if fmt not in FORMAT_MAP:
        return {
            "error": f"Unsupported format: {fmt}. Supported: {', '.join(FORMAT_MAP.keys())}"
        }

    # Save upload
    safe_name = f"{uuid.uuid4()}_{file.filename}"
    input_path = os.path.join(UPLOAD_DIR, safe_name)
    with open(input_path, "wb") as buf:
        shutil.copyfileobj(file.file, buf)

    try:
        output_path = _process(input_path, fmt, width, height, quality)
    except Exception as e:
        return {"error": str(e)}
    finally:
        # Clean up upload
        if os.path.exists(input_path):
            os.remove(input_path)

    ext = "jpg" if fmt == "jpeg" else fmt
    return FileResponse(
        output_path, filename=f"converted.{ext}", media_type=f"image/{fmt}"
    )


def _process(input_path: str, fmt: str, width, height, quality: int) -> str:
    img = Image.open(input_path)

    # Auto-orient (EXIF)
    try:
        from PIL import ImageOps

        img = ImageOps.exif_transpose(img)
    except Exception:
        pass

    # Resize
    if width and height:
        img = img.resize((width, height), Image.LANCZOS)
    elif width:
        ratio = width / img.width
        img = img.resize((width, int(img.height * ratio)), Image.LANCZOS)
    elif height:
        ratio = height / img.height
        img = img.resize((int(img.width * ratio), height), Image.LANCZOS)

    # Mode conversion
    if fmt in RGB_ONLY and img.mode in ("RGBA", "P", "LA"):
        bg = Image.new("RGB", img.size, (255, 255, 255))
        if img.mode == "P":
            img = img.convert("RGBA")
        bg.paste(img, mask=img.split()[-1] if "A" in img.mode else None)
        img = bg
    elif fmt == "gif" and img.mode == "RGBA":
        img = img.convert("P", palette=Image.ADAPTIVE)
    elif fmt not in ("png", "webp", "ico", "avif") and img.mode == "RGBA":
        img = img.convert("RGB")

    out_name = f"{uuid.uuid4()}.{'jpg' if fmt == 'jpeg' else fmt}"
    out_path = os.path.join(OUTPUT_DIR, out_name)

    pil_fmt = FORMAT_MAP[fmt]
    save_kwargs = {}

    if fmt in QUALITY_FORMATS:
        save_kwargs["quality"] = quality
        if fmt == "webp":
            save_kwargs["method"] = 6

    if fmt == "ico":
        size = (width or img.width, height or img.height)
        # Generate multiple sizes for proper ICO
        ico_sizes = [(s, s) for s in [256, 128, 64, 48, 32, 16] if s <= min(size)]
        if not ico_sizes:
            ico_sizes = [size]
        save_kwargs["sizes"] = ico_sizes

    img.save(out_path, format=pil_fmt, **save_kwargs)
    return out_path


# Serve frontend files (index.html, style.css, script.js)
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
app.mount("/static", StaticFiles(directory=BASE_DIR), name="static")


@app.get("/")
async def serve_index():
    return FileResponse(os.path.join(BASE_DIR, "index.html"))


@app.get("/{filename}")
async def serve_file(filename: str):
    path = os.path.join(BASE_DIR, filename)
    if os.path.isfile(path):
        return FileResponse(path)
    return {"error": "File not found"}


def open_browser():
    import time

    time.sleep(1.2)
    webbrowser.open("http://127.0.0.1:8000")
    print("\n  ✅  ImgTool Pro is running!")
    print("  🌐  Open: http://127.0.0.1:8000\n")


if __name__ == "__main__":
    import uvicorn

    threading.Thread(target=open_browser, daemon=True).start()
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=False)
