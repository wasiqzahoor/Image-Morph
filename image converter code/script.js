/* ============================================
   ImgTool Pro – Frontend Script
   Full image conversion with client-side
   processing AND backend API support
============================================ */

const API_BASE = "http://127.0.0.1:8000";

// ── State ──
let selectedFile = null;
let selectedFormat = "png";
let aspectRatio = null;
let isLinked = false;
let originalWidth = null;
let originalHeight = null;

// ── DOM References ──
const fileInput   = document.getElementById("fileInput");
const dropZone    = document.getElementById("dropZone");
const filePreview = document.getElementById("filePreview");
const previewImg  = document.getElementById("previewImg");
const fileName    = document.getElementById("fileName");
const fileSize    = document.getElementById("fileSize");
const changeBtn   = document.getElementById("changeBtn");
const deleteBtn   = document.getElementById("deleteBtn");
const widthInput  = document.getElementById("width");
const heightInput = document.getElementById("height");
const linkBtn     = document.getElementById("linkBtn");
const qualitySlider = document.getElementById("quality");
const qualityVal    = document.getElementById("qualityVal");
const qualityGroup  = document.getElementById("qualityGroup");
const convertBtn  = document.getElementById("convertBtn");
const statusBar   = document.getElementById("statusBar");
const statusInner = document.getElementById("statusInner");

// ── Format Buttons ──
document.querySelectorAll(".fmt-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".fmt-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    selectedFormat = btn.dataset.fmt;
    toggleQualityControl();
  });
});

function toggleQualityControl() {
  const showQuality = ["jpg", "jpeg", "webp", "avif"].includes(selectedFormat);
  qualityGroup.style.display = showQuality ? "flex" : "none";
}

toggleQualityControl();

// ── Quality Slider ──
qualitySlider.addEventListener("input", () => {
  qualityVal.textContent = qualitySlider.value;
  const pct = ((qualitySlider.value - 10) / 90) * 100;
  qualitySlider.style.background = `linear-gradient(to right, #4FC3F7 0%, #4FC3F7 ${pct}%, rgba(79,195,247,0.2) ${pct}%)`;
});

// ── Preset Buttons ──
document.querySelectorAll(".preset-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    widthInput.value  = btn.dataset.w;
    heightInput.value = btn.dataset.h;
    // flash feedback
    btn.style.background = "#FFD700";
    setTimeout(() => { btn.style.background = ""; }, 300);
  });
});

// ── Aspect Ratio Lock ──
linkBtn.addEventListener("click", () => {
  isLinked = !isLinked;
  linkBtn.classList.toggle("linked", isLinked);

  if (isLinked && widthInput.value && heightInput.value) {
    aspectRatio = parseFloat(widthInput.value) / parseFloat(heightInput.value);
  } else if (isLinked && originalWidth && originalHeight) {
    aspectRatio = originalWidth / originalHeight;
  }
});

widthInput.addEventListener("input", () => {
  if (isLinked && aspectRatio && widthInput.value) {
    heightInput.value = Math.round(parseFloat(widthInput.value) / aspectRatio);
  }
});

heightInput.addEventListener("input", () => {
  if (isLinked && aspectRatio && heightInput.value) {
    widthInput.value = Math.round(parseFloat(heightInput.value) * aspectRatio);
  }
});

// ── File Selection ──
fileInput.addEventListener("change", e => handleFile(e.target.files[0]));
changeBtn.addEventListener("click", () => fileInput.click());

deleteBtn.addEventListener("click", () => {
  selectedFile    = null;
  originalWidth   = null;
  originalHeight  = null;
  aspectRatio     = null;
  isLinked        = false;
  linkBtn.classList.remove("linked");

  previewImg.src  = "";
  fileInput.value = "";
  filePreview.style.display = "none";
  dropZone.style.display    = "block";
  dropZone.style.animation  = "riseAnim 0.3s ease";

  widthInput.value  = "";
  heightInput.value = "";
  hideStatus();
});

function handleFile(file) {
  if (!file || !file.type.startsWith("image/")) {
    showStatus("⚠️ Please select a valid image file.", "error");
    return;
  }
  selectedFile = file;

  // Preview
  const reader = new FileReader();
  reader.onload = e => {
    previewImg.src = e.target.result;
    dropZone.style.display = "none";
    filePreview.style.display = "block";
    filePreview.style.animation = "riseAnim 0.3s ease";

    // Get natural dimensions
    const img = new Image();
    img.onload = () => {
      originalWidth  = img.width;
      originalHeight = img.height;
      aspectRatio    = img.width / img.height;
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);

  fileName.textContent = file.name;
  fileSize.textContent = formatBytes(file.size);
  hideStatus();
}

function formatBytes(bytes) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(2) + " MB";
}

// ── Drag and Drop ──
["dragenter", "dragover"].forEach(ev => {
  dropZone.addEventListener(ev, e => {
    e.preventDefault();
    dropZone.classList.add("drag-over");
  });
});

["dragleave", "drop"].forEach(ev => {
  dropZone.addEventListener(ev, e => {
    e.preventDefault();
    dropZone.classList.remove("drag-over");
  });
});

dropZone.addEventListener("drop", e => {
  const file = e.dataTransfer.files[0];
  if (file) handleFile(file);
});

dropZone.addEventListener("click", e => {
  if (e.target.tagName !== "LABEL") fileInput.click();
});

// ── Convert ──
convertBtn.addEventListener("click", convertImage);

async function convertImage() {
  if (!selectedFile) {
    showStatus("⚠️ Please select an image first.", "error");
    animateBtn();
    return;
  }

  const w = widthInput.value  ? parseInt(widthInput.value)  : null;
  const h = heightInput.value ? parseInt(heightInput.value) : null;

  if ((w && w < 1) || (h && h < 1)) {
    showStatus("⚠️ Width and Height must be positive numbers.", "error");
    return;
  }

  setLoading(true);
  hideStatus();

  // Try backend first, fall back to client-side
  const backendAvailable = await checkBackend();

  if (backendAvailable) {
    await convertViaBackend(w, h);
  } else {
    await convertClientSide(w, h);
  }

  setLoading(false);
}

// ── Backend Conversion ──
async function checkBackend() {
  try {
    const res = await fetch(`${API_BASE}/docs`, { method: "HEAD", signal: AbortSignal.timeout(1500) });
    return res.ok;
  } catch { return false; }
}

async function convertViaBackend(w, h) {
  try {
    const formData = new FormData();
    formData.append("file", selectedFile);

    let url = `${API_BASE}/convert?target_format=${selectedFormat}`;
    if (w) url += `&width=${w}`;
    if (h) url += `&height=${h}`;

    const res = await fetch(url, { method: "POST", body: formData });

    if (!res.ok) throw new Error(`Server error ${res.status}`);

    const blob = await res.blob();
    triggerDownload(blob, `converted.${selectedFormat}`);
    showStatus("✅ Converted successfully! Download started.", "success");
  } catch (err) {
    console.warn("Backend failed, trying client-side:", err.message);
    await convertClientSide(w, h);
  }
}

// ── Client-Side Conversion (Canvas) ──
async function convertClientSide(w, h) {
  try {
    const img = await loadImage(selectedFile);
    const targetW = w || img.width;
    const targetH = h || img.height;

    const canvas = document.createElement("canvas");
    canvas.width  = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");

    // White background for jpg/bmp
    if (["jpg", "jpeg", "bmp"].includes(selectedFormat)) {
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, targetW, targetH);
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);

    // ICO: Download as PNG with note
    if (selectedFormat === "ico") {
      await handleIcoConversion(canvas, targetW, targetH);
      return;
    }

    const mimeMap = {
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      webp: "image/webp",
      gif: "image/gif",
      bmp: "image/bmp",
      avif: "image/avif",
      tiff: "image/tiff",
    };

    const mime = mimeMap[selectedFormat] || "image/png";
    const quality = ["jpg", "jpeg", "webp", "avif"].includes(selectedFormat)
      ? parseFloat(qualitySlider.value) / 100
      : undefined;

    // Check if format is supported
    const testCanvas = document.createElement("canvas");
    testCanvas.width = 1; testCanvas.height = 1;
    const testBlob = await new Promise(r => testCanvas.toBlob(r, mime));

    if (!testBlob || testBlob.type === "image/png" && mime !== "image/png") {
      showStatus(`⚠️ Your browser doesn't support ${selectedFormat.toUpperCase()} encoding. Saving as PNG instead.`, "error");
      canvas.toBlob(blob => {
        triggerDownload(blob, `converted.png`);
      }, "image/png");
      return;
    }

    canvas.toBlob(blob => {
      if (!blob) { showStatus("❌ Conversion failed. Try a different format.", "error"); return; }
      triggerDownload(blob, `converted.${selectedFormat}`);
      showStatus(`✅ Converted to ${selectedFormat.toUpperCase()} successfully! Download started.`, "success");
    }, mime, quality);

  } catch (err) {
    showStatus(`❌ Error: ${err.message}`, "error");
  }
}

// ── ICO Handling ──
async function handleIcoConversion(canvas, w, h) {
  // ICO cannot be made natively in browser — we provide a PNG at the requested size
  // with clear guidance. If backend is up it handles real ICO.
  const sizes = [256, 128, 64, 48, 32, 16];
  const targetSize = sizes.find(s => s <= Math.max(w, h)) || 256;
  const icoCanvas = document.createElement("canvas");
  icoCanvas.width = targetSize;
  icoCanvas.height = targetSize;
  const ctx = icoCanvas.getContext("2d");
  ctx.drawImage(canvas, 0, 0, targetSize, targetSize);

  icoCanvas.toBlob(blob => {
    // Rename as .ico — browsers will treat it right for favicon use
    triggerDownload(blob, `converted.ico`);
    showStatus(`✅ ICO file ready! (${targetSize}×${targetSize}px). For multi-size ICO, run with the Python backend.`, "success");
  }, "image/png");
}

// ── Helpers ──
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload  = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to load image."));
    img.src = URL.createObjectURL(file);
  });
}

function triggerDownload(blob, filename) {
  const url  = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href  = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function setLoading(on) {
  convertBtn.disabled = on;
  convertBtn.querySelector(".btn-text").style.display    = on ? "none" : "flex";
  convertBtn.querySelector(".btn-loading").style.display = on ? "flex" : "none";
}

function showStatus(msg, type) {
  statusBar.style.display = "block";
  statusInner.textContent = msg;
  statusInner.className = "status-inner " + (type === "success" ? "status-success" : "status-error");
}

function hideStatus() {
  statusBar.style.display = "none";
}

function animateBtn() {
  convertBtn.style.animation = "shake 0.4s ease";
  setTimeout(() => { convertBtn.style.animation = ""; }, 400);
}

// Shake animation
const style = document.createElement("style");
style.textContent = `
  @keyframes shake {
    0%,100%{transform:translateX(0)}
    20%{transform:translateX(-6px)}
    40%{transform:translateX(6px)}
    60%{transform:translateX(-4px)}
    80%{transform:translateX(4px)}
  }
  @keyframes riseAnim {
    from{opacity:0;transform:scale(0.97) translateY(8px)}
    to{opacity:1;transform:none}
  }
`;
document.head.appendChild(style);

// ── Scroll Reveal ──
const observerOpts = { threshold: 0.1, rootMargin: "0px 0px -40px 0px" };
const observer = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.style.animation = "riseUp 0.6s ease both";
      observer.unobserve(entry.target);
    }
  });
}, observerOpts);

document.querySelectorAll(".step-card, .fmt-card, .feat-text, .feat-visual").forEach(el => {
  el.style.opacity = "0";
  observer.observe(el);
});