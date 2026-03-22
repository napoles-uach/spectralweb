const state = {
  stream: null,
  liveMode: false,
  source: "camera",
  latestSpectrum: null,
  animationFrame: null,
  imageElement: null,
  imageUrl: null,
  calibration: {
    active: false,
    guidesVisible: false,
    points: [],
    slope: null,
    intercept: null,
    draggingIndex: null,
  },
  chartHover: null,
  chartGeometry: null,
};

const elements = {
  status: document.getElementById("status"),
  sourceLabel: document.getElementById("sourceLabel"),
  resolutionLabel: document.getElementById("resolutionLabel"),
  peakLabel: document.getElementById("peakLabel"),
  samplesMetric: document.getElementById("samplesMetric"),
  peakMetric: document.getElementById("peakMetric"),
  maxMetric: document.getElementById("maxMetric"),
  meanMetric: document.getElementById("meanMetric"),
  video: document.getElementById("video"),
  uploadedPreview: document.getElementById("uploadedPreview"),
  overlay: document.getElementById("overlay"),
  chart: document.getElementById("chart"),
  cameraSelect: document.getElementById("cameraSelect"),
  startCameraBtn: document.getElementById("startCameraBtn"),
  stopCameraBtn: document.getElementById("stopCameraBtn"),
  captureBtn: document.getElementById("captureBtn"),
  toggleLiveBtn: document.getElementById("toggleLiveBtn"),
  imageInput: document.getElementById("imageInput"),
  clearImageBtn: document.getElementById("clearImageBtn"),
  exportCsvBtn: document.getElementById("exportCsvBtn"),
  savePlotBtn: document.getElementById("savePlotBtn"),
  orientation: document.getElementById("orientation"),
  bandY: document.getElementById("bandY"),
  bandHeight: document.getElementById("bandHeight"),
  xStart: document.getElementById("xStart"),
  xEnd: document.getElementById("xEnd"),
  bandCenterLabel: document.getElementById("bandCenterLabel"),
  bandThicknessLabel: document.getElementById("bandThicknessLabel"),
  rangeStartLabel: document.getElementById("rangeStartLabel"),
  rangeEndLabel: document.getElementById("rangeEndLabel"),
  smoothing: document.getElementById("smoothing"),
  nmStart: document.getElementById("nmStart"),
  nmEnd: document.getElementById("nmEnd"),
  refWavelength1: document.getElementById("refWavelength1"),
  refWavelength2: document.getElementById("refWavelength2"),
  startCalibrationBtn: document.getElementById("startCalibrationBtn"),
  applyCalibrationBtn: document.getElementById("applyCalibrationBtn"),
  resetCalibrationBtn: document.getElementById("resetCalibrationBtn"),
  calibrationState: document.getElementById("calibrationState"),
  calibrationHint: document.getElementById("calibrationHint"),
  chartReadout: document.getElementById("chartReadout"),
  orientationToggle: document.getElementById("orientationToggle"),
};

const sampleCanvas = document.createElement("canvas");
const sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });
const overlayCtx = elements.overlay.getContext("2d");
const chartCtx = elements.chart.getContext("2d");

function setStatus(message) {
  elements.status.textContent = message;
}

function updateChartReadout(sample) {
  if (!sample) {
    elements.chartReadout.textContent = "Cursor: x -, y -, intensidad -, longitud -";
    return;
  }

  elements.chartReadout.textContent =
    `Cursor: x ${sample.pixel.toFixed(1)}, y ${sample.chartY.toFixed(1)}, ` +
    `intensidad ${sample.intensity.toFixed(2)}, longitud ${sample.wavelength.toFixed(2)} nm`;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function getNumericInput(element, fallback) {
  const value = Number(element.value);
  return Number.isFinite(value) ? value : fallback;
}

function getOrientation() {
  return elements.orientation.value === "vertical" ? "vertical" : "horizontal";
}

function updateOrientationUi() {
  const vertical = getOrientation() === "vertical";
  elements.bandCenterLabel.textContent = vertical ? "Franja horizontal (%)" : "Franja vertical (%)";
  elements.bandThicknessLabel.textContent = vertical ? "Ancho de franja (%)" : "Grosor de franja (%)";
  elements.rangeStartLabel.textContent = vertical ? "Inicio vertical (%)" : "Inicio horizontal (%)";
  elements.rangeEndLabel.textContent = vertical ? "Fin vertical (%)" : "Fin horizontal (%)";

  if (elements.orientationToggle) {
    elements.orientationToggle.querySelectorAll("[data-orientation]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.orientation === getOrientation());
    });
  }
}

function updateCalibrationUi() {
  if (state.calibration.guidesVisible) {
    elements.calibrationState.textContent = state.calibration.active ? "Calibrado" : "Guias activas";
    elements.calibrationHint.textContent =
      "Arrastra la guia roja y la azul sobre los picos correspondientes en la imagen o en la grafica y luego aplica la calibracion.";
    elements.startCalibrationBtn.textContent = "Ocultar guias";
    elements.applyCalibrationBtn.disabled = state.calibration.points.length !== 2;
    elements.resetCalibrationBtn.disabled = !state.calibration.active && state.calibration.points.length === 0;
    return;
  }

  if (state.calibration.active) {
    const first = state.calibration.points[0];
    const second = state.calibration.points[1];
    elements.calibrationState.textContent = "Calibrado";
    elements.calibrationHint.textContent = `Referencias en pixeles ${first.pixel.toFixed(1)} y ${second.pixel.toFixed(1)}.`;
    elements.startCalibrationBtn.textContent = "Mostrar guias";
    elements.applyCalibrationBtn.disabled = true;
    elements.resetCalibrationBtn.disabled = false;
    return;
  }

  elements.calibrationState.textContent = "Manual";
  elements.calibrationHint.textContent =
    "Captura un espectro, escribe dos longitudes conocidas, coloca la guia roja y la azul sobre los picos y luego aplica la calibracion.";
  elements.startCalibrationBtn.textContent = "Mostrar guias";
  elements.applyCalibrationBtn.disabled = true;
  elements.resetCalibrationBtn.disabled = true;
}

function getBounds(width, height) {
  const vertical = getOrientation() === "vertical";
  const bandCenter = clamp(getNumericInput(elements.bandY, 50) / 100, 0.05, 0.95);
  const bandHeight = clamp(getNumericInput(elements.bandHeight, 12) / 100, 0.02, 0.4);
  const xStart = clamp(getNumericInput(elements.xStart, 5) / 100, 0, 0.95);
  const xEnd = clamp(getNumericInput(elements.xEnd, 95) / 100, 0.05, 1);
  const start = Math.min(xStart, xEnd - 0.02);
  const end = Math.max(xEnd, start + 0.02);
  const y = vertical ? clamp(start * height, 0, height - 2) : clamp((bandCenter - bandHeight / 2) * height, 0, height - 1);
  const h = vertical ? clamp((end - start) * height, 2, height - y) : clamp(bandHeight * height, 2, height);
  const x = vertical ? clamp((bandCenter - bandHeight / 2) * width, 0, width - 1) : clamp(start * width, 0, width - 2);
  const w = vertical ? clamp(bandHeight * width, 2, width) : clamp((end - start) * width, 2, width - x);

  return {
    orientation: vertical ? "vertical" : "horizontal",
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(w),
    height: Math.round(h),
  };
}

function drawOverlay() {
  const width = elements.overlay.clientWidth;
  const height = elements.overlay.clientHeight;

  if (!width || !height) {
    return;
  }

  if (elements.overlay.width !== width || elements.overlay.height !== height) {
    elements.overlay.width = width;
    elements.overlay.height = height;
  }

  const bounds = getBounds(width, height);

  overlayCtx.clearRect(0, 0, width, height);
  overlayCtx.fillStyle = "rgba(7, 17, 26, 0.38)";
  overlayCtx.fillRect(0, 0, width, height);
  overlayCtx.clearRect(bounds.x, bounds.y, bounds.width, bounds.height);

  overlayCtx.strokeStyle = "rgba(130, 240, 255, 0.95)";
  overlayCtx.lineWidth = 2;
  overlayCtx.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height);

  overlayCtx.beginPath();
  if (bounds.orientation === "vertical") {
    overlayCtx.moveTo(bounds.x + bounds.width / 2, bounds.y);
    overlayCtx.lineTo(bounds.x + bounds.width / 2, bounds.y + bounds.height);
  } else {
    overlayCtx.moveTo(bounds.x, bounds.y + bounds.height / 2);
    overlayCtx.lineTo(bounds.x + bounds.width, bounds.y + bounds.height / 2);
  }
  overlayCtx.strokeStyle = "rgba(255, 209, 102, 0.95)";
  overlayCtx.stroke();

  overlayCtx.fillStyle = "rgba(235, 244, 255, 0.9)";
  overlayCtx.font = "12px sans-serif";
  overlayCtx.fillText("Franja de muestreo", bounds.x + 10, Math.max(18, bounds.y - 8));

  state.calibration.points.forEach((point, index) => {
    const relative = point.relativePixel;
    overlayCtx.beginPath();
    if (bounds.orientation === "vertical") {
      const y = bounds.y + relative * Math.max(1, bounds.height - 1);
      overlayCtx.moveTo(bounds.x, y);
      overlayCtx.lineTo(bounds.x + bounds.width, y);
      overlayCtx.fillText(`${point.wavelength.toFixed(1)} nm`, bounds.x + 6, y - 6 + index * 16);
    } else {
      const x = bounds.x + relative * Math.max(1, bounds.width - 1);
      overlayCtx.moveTo(x, bounds.y);
      overlayCtx.lineTo(x, bounds.y + bounds.height);
      overlayCtx.fillText(`${point.wavelength.toFixed(1)} nm`, x + 6, bounds.y + 18 + index * 16);
    }
    overlayCtx.strokeStyle = index === 0 ? "rgba(255, 107, 107, 0.95)" : "rgba(102, 166, 255, 0.95)";
    overlayCtx.lineWidth = 2;
    overlayCtx.stroke();
  });
}

function movingAverage(values, radius) {
  if (radius <= 0) {
    return values.slice();
  }

  const output = [];
  for (let i = 0; i < values.length; i += 1) {
    let total = 0;
    let count = 0;
    for (let j = i - radius; j <= i + radius; j += 1) {
      if (j >= 0 && j < values.length) {
        total += values[j];
        count += 1;
      }
    }
    output.push(total / count);
  }
  return output;
}

function getActiveSourceDimensions() {
  if (state.source === "image" && state.imageElement) {
    return {
      width: state.imageElement.naturalWidth,
      height: state.imageElement.naturalHeight,
    };
  }

  return {
    width: elements.video.videoWidth,
    height: elements.video.videoHeight,
  };
}

function wavelengthFromPixel(pixel, bounds) {
  if (state.calibration.active && state.calibration.slope !== null && state.calibration.intercept !== null) {
    return state.calibration.slope * pixel + state.calibration.intercept;
  }

  const nmStart = getNumericInput(elements.nmStart, 380);
  const nmEnd = getNumericInput(elements.nmEnd, 740);
  const span = nmEnd - nmStart || 1;
  const axisStart = bounds.orientation === "vertical" ? bounds.y : bounds.x;
  const axisLength = bounds.orientation === "vertical" ? bounds.height : bounds.width;
  const fraction = axisLength > 1 ? (pixel - axisStart) / (axisLength - 1) : 0;
  return nmStart + fraction * span;
}

function rebuildCalibration() {
  if (state.calibration.points.length !== 2) {
    state.calibration.active = false;
    state.calibration.slope = null;
    state.calibration.intercept = null;
    updateCalibrationUi();
    return;
  }

  const [first, second] = state.calibration.points;
  const pixelSpan = second.pixel - first.pixel;
  if (Math.abs(pixelSpan) < 1e-6) {
    setStatus("La calibracion necesita dos lineas en pixeles distintos.");
    state.calibration.active = false;
    state.calibration.slope = null;
    state.calibration.intercept = null;
    updateCalibrationUi();
    return;
  }

  state.calibration.slope = (second.wavelength - first.wavelength) / pixelSpan;
  state.calibration.intercept = first.wavelength - state.calibration.slope * first.pixel;
  state.calibration.active = true;
  updateCalibrationUi();
}

function createDefaultCalibrationPoints(bounds) {
  const references = [getNumericInput(elements.refWavelength1, 436), getNumericInput(elements.refWavelength2, 546)];
  const relatives = [0.3, 0.7];
  state.calibration.points = relatives.map((relative, index) => {
    const axisStart = bounds.orientation === "vertical" ? bounds.y : bounds.x;
    const axisLength = bounds.orientation === "vertical" ? bounds.height : bounds.width;
    return {
      pixel: axisStart + relative * Math.max(1, axisLength - 1),
      relativePixel: relative,
      wavelength: references[index],
    };
  });
}

function syncCalibrationReferences() {
  if (state.calibration.points.length !== 2) {
    return;
  }
  state.calibration.points[0].wavelength = getNumericInput(elements.refWavelength1, 436);
  state.calibration.points[1].wavelength = getNumericInput(elements.refWavelength2, 546);
}

function sampleSpectrum() {
  const { width, height } = getActiveSourceDimensions();
  if (!width || !height) {
    return null;
  }

  const bounds = getBounds(width, height);
  sampleCanvas.width = width;
  sampleCanvas.height = height;

  if (state.source === "image" && state.imageElement) {
    sampleCtx.drawImage(state.imageElement, 0, 0, width, height);
  } else {
    sampleCtx.drawImage(elements.video, 0, 0, width, height);
  }

  const pixels = sampleCtx.getImageData(bounds.x, bounds.y, bounds.width, bounds.height).data;
  const reds = [];
  const greens = [];
  const blues = [];
  const intensity = [];
  const smoothRadius = getNumericInput(elements.smoothing, 3);
  const axisLength = bounds.orientation === "vertical" ? bounds.height : bounds.width;
  const crossLength = bounds.orientation === "vertical" ? bounds.width : bounds.height;

  for (let axisIndex = 0; axisIndex < axisLength; axisIndex += 1) {
    let r = 0;
    let g = 0;
    let b = 0;

    for (let crossIndex = 0; crossIndex < crossLength; crossIndex += 1) {
      const localX = bounds.orientation === "vertical" ? crossIndex : axisIndex;
      const localY = bounds.orientation === "vertical" ? axisIndex : crossIndex;
      const offset = (localY * bounds.width + localX) * 4;
      r += pixels[offset];
      g += pixels[offset + 1];
      b += pixels[offset + 2];
    }

    r /= crossLength;
    g /= crossLength;
    b /= crossLength;

    reds.push(r);
    greens.push(g);
    blues.push(b);
    intensity.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
  }

  const redSmooth = movingAverage(reds, smoothRadius);
  const greenSmooth = movingAverage(greens, smoothRadius);
  const blueSmooth = movingAverage(blues, smoothRadius);
  const intensitySmooth = movingAverage(intensity, smoothRadius);

  const samples = intensitySmooth.map((value, index) => {
    const pixel = (bounds.orientation === "vertical" ? bounds.y : bounds.x) + index;
    return {
      pixel,
      wavelength: wavelengthFromPixel(pixel, bounds),
      r: redSmooth[index],
      g: greenSmooth[index],
      b: blueSmooth[index],
      intensity: value,
    };
  });

  return { bounds, samples };
}

function summarizeSpectrum(spectrum) {
  const peak = spectrum.samples.reduce(
    (best, sample) => (sample.intensity > best.intensity ? sample : best),
    spectrum.samples[0]
  );
  const mean =
    spectrum.samples.reduce((total, sample) => total + sample.intensity, 0) / spectrum.samples.length;

  return {
    peakWavelength: peak.wavelength,
    peakIntensity: peak.intensity,
    meanIntensity: mean,
  };
}

function updateMetrics(spectrum) {
  if (!spectrum) {
    return;
  }

  const summary = summarizeSpectrum(spectrum);
  elements.samplesMetric.textContent = String(spectrum.samples.length);
  elements.peakMetric.textContent = `${summary.peakWavelength.toFixed(1)} nm`;
  elements.maxMetric.textContent = summary.peakIntensity.toFixed(1);
  elements.meanMetric.textContent = summary.meanIntensity.toFixed(1);
  elements.peakLabel.textContent = `${summary.peakWavelength.toFixed(1)} nm`;
  elements.exportCsvBtn.disabled = false;
  elements.savePlotBtn.disabled = false;
}

function drawChart(spectrum) {
  const width = elements.chart.width;
  const height = elements.chart.height;
  chartCtx.clearRect(0, 0, width, height);

  chartCtx.fillStyle = "#08111c";
  chartCtx.fillRect(0, 0, width, height);

  if (!spectrum || !spectrum.samples.length) {
    state.chartGeometry = null;
    chartCtx.fillStyle = "rgba(235, 244, 255, 0.65)";
    chartCtx.font = "20px sans-serif";
    chartCtx.fillText("Captura un espectro para ver la grafica.", 42, 70);
    return;
  }

  const padding = { top: 28, right: 26, bottom: 54, left: 56 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const maxValue = Math.max(...spectrum.samples.map((sample) => Math.max(sample.r, sample.g, sample.b, sample.intensity)), 1);
  const minNm = spectrum.samples[0].wavelength;
  const maxNm = spectrum.samples[spectrum.samples.length - 1].wavelength;
  state.chartGeometry = { padding, plotWidth, plotHeight, maxValue };

  chartCtx.strokeStyle = "rgba(168, 191, 216, 0.2)";
  chartCtx.lineWidth = 1;
  for (let step = 0; step <= 5; step += 1) {
    const y = padding.top + (plotHeight / 5) * step;
    chartCtx.beginPath();
    chartCtx.moveTo(padding.left, y);
    chartCtx.lineTo(width - padding.right, y);
    chartCtx.stroke();
  }

  for (let step = 0; step <= 6; step += 1) {
    const x = padding.left + (plotWidth / 6) * step;
    chartCtx.beginPath();
    chartCtx.moveTo(x, padding.top);
    chartCtx.lineTo(x, height - padding.bottom);
    chartCtx.stroke();

    const wavelength = minNm + ((maxNm - minNm) * step) / 6;
    chartCtx.fillStyle = "rgba(235, 244, 255, 0.72)";
    chartCtx.font = "13px sans-serif";
    chartCtx.fillText(`${wavelength.toFixed(0)} nm`, x - 18, height - 22);
  }

  chartCtx.save();
  chartCtx.beginPath();
  chartCtx.rect(padding.left, padding.top, plotWidth, plotHeight);
  chartCtx.clip();

  const drawSeries = (key, color, lineWidth = 2) => {
    chartCtx.beginPath();
    spectrum.samples.forEach((sample, index) => {
      const x = padding.left + (index / Math.max(1, spectrum.samples.length - 1)) * plotWidth;
      const y = padding.top + (1 - sample[key] / maxValue) * plotHeight;
      if (index === 0) {
        chartCtx.moveTo(x, y);
      } else {
        chartCtx.lineTo(x, y);
      }
    });
    chartCtx.strokeStyle = color;
    chartCtx.lineWidth = lineWidth;
    chartCtx.stroke();
  };

  drawSeries("r", "#ff6b6b", 1.8);
  drawSeries("g", "#7ae582", 1.8);
  drawSeries("b", "#66a6ff", 1.8);
  drawSeries("intensity", "#f4f8ff", 2.6);

  state.calibration.points.forEach((point, index) => {
    const relative = point.relativePixel;
    const x = padding.left + relative * plotWidth;
    chartCtx.beginPath();
    chartCtx.moveTo(x, padding.top);
    chartCtx.lineTo(x, padding.top + plotHeight);
    chartCtx.strokeStyle = index === 0 ? "rgba(255, 107, 107, 0.9)" : "rgba(102, 166, 255, 0.9)";
    chartCtx.lineWidth = 1.5;
    chartCtx.stroke();
  });

  chartCtx.restore();

  chartCtx.fillStyle = "rgba(235, 244, 255, 0.78)";
  chartCtx.font = "13px sans-serif";
  chartCtx.fillText("Intensidad", 10, padding.top + 8);
  chartCtx.fillText("Longitud de onda", width / 2 - 52, height - 10);

  if (state.chartHover) {
    const { sample, canvasX, canvasY } = state.chartHover;
    chartCtx.beginPath();
    chartCtx.moveTo(canvasX, padding.top);
    chartCtx.lineTo(canvasX, padding.top + plotHeight);
    chartCtx.moveTo(padding.left, canvasY);
    chartCtx.lineTo(padding.left + plotWidth, canvasY);
    chartCtx.strokeStyle = "rgba(255, 209, 102, 0.7)";
    chartCtx.lineWidth = 1;
    chartCtx.stroke();

    chartCtx.beginPath();
    chartCtx.arc(canvasX, canvasY, 4, 0, Math.PI * 2);
    chartCtx.fillStyle = "#ffd166";
    chartCtx.fill();

    const tooltipLines = [
      `x: ${sample.pixel.toFixed(1)}`,
      `y: ${sample.intensity.toFixed(2)}`,
      `nm: ${sample.wavelength.toFixed(2)}`,
    ];
    chartCtx.font = "12px sans-serif";
    const tooltipWidth = 118;
    const tooltipHeight = 56;
    const tooltipX = Math.min(canvasX + 12, width - tooltipWidth - 8);
    const tooltipY = Math.max(canvasY - tooltipHeight - 10, 8);
    chartCtx.fillStyle = "rgba(7, 17, 26, 0.9)";
    chartCtx.strokeStyle = "rgba(255, 209, 102, 0.75)";
    chartCtx.lineWidth = 1;
    chartCtx.beginPath();
    chartCtx.roundRect(tooltipX, tooltipY, tooltipWidth, tooltipHeight, 10);
    chartCtx.fill();
    chartCtx.stroke();
    chartCtx.fillStyle = "#f4f8ff";
    tooltipLines.forEach((line, index) => {
      chartCtx.fillText(line, tooltipX + 10, tooltipY + 18 + index * 14);
    });

    updateChartReadout({
      pixel: sample.pixel,
      chartY: sample.intensity,
      intensity: sample.intensity,
      wavelength: sample.wavelength,
    });
  } else {
    updateChartReadout(null);
  }
}

function refreshSpectrum() {
  const spectrum = sampleSpectrum();
  if (!spectrum) {
    return;
  }

  state.latestSpectrum = spectrum;
  updateMetrics(spectrum);
  drawChart(spectrum);
  drawOverlay();
}

function liveLoop() {
  if (!state.liveMode) {
    state.animationFrame = null;
    return;
  }

  refreshSpectrum();
  state.animationFrame = requestAnimationFrame(liveLoop);
}

async function populateCameras() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cameras = devices.filter((device) => device.kind === "videoinput");
    elements.cameraSelect.innerHTML = "";

    cameras.forEach((camera, index) => {
      const option = document.createElement("option");
      option.value = camera.deviceId;
      option.textContent = camera.label || `Camara ${index + 1}`;
      elements.cameraSelect.appendChild(option);
    });
  } catch (error) {
    setStatus(`No pude enumerar camaras: ${error.message}`);
  }
}

async function startCamera(deviceId) {
  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus("Este navegador no soporta acceso a camara.");
    return;
  }

  try {
    if (state.stream) {
      state.stream.getTracks().forEach((track) => track.stop());
    }

    const constraints = {
      video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: "environment" },
      audio: false,
    };

    state.stream = await navigator.mediaDevices.getUserMedia(constraints);
    elements.video.srcObject = state.stream;
    await elements.video.play();
    state.source = "camera";
    clearImageState();
    elements.uploadedPreview.hidden = true;
    elements.video.hidden = false;
    elements.sourceLabel.textContent = "Camara en vivo";
    elements.resolutionLabel.textContent = `${elements.video.videoWidth} x ${elements.video.videoHeight}`;
    elements.startCameraBtn.disabled = true;
    elements.stopCameraBtn.disabled = false;
    elements.clearImageBtn.disabled = true;
    setStatus("Camara activa. Alinea el espectro horizontalmente dentro de la franja.");
    drawOverlay();
    await populateCameras();
  } catch (error) {
    setStatus(`No fue posible iniciar la camara: ${error.message}`);
  }
}

function stopCamera() {
  if (state.stream) {
    state.stream.getTracks().forEach((track) => track.stop());
    state.stream = null;
  }

  elements.video.srcObject = null;
  elements.startCameraBtn.disabled = false;
  elements.stopCameraBtn.disabled = true;

  if (state.liveMode) {
    toggleLiveMode(false);
  }

  if (state.source !== "image") {
    elements.resolutionLabel.textContent = "Sin senal";
    setStatus("Camara detenida.");
  }
}

function toggleLiveMode(forceValue) {
  state.liveMode = typeof forceValue === "boolean" ? forceValue : !state.liveMode;
  elements.toggleLiveBtn.textContent = `Analisis en vivo: ${state.liveMode ? "encendido" : "apagado"}`;

  if (state.liveMode) {
    liveLoop();
  } else if (state.animationFrame) {
    cancelAnimationFrame(state.animationFrame);
    state.animationFrame = null;
  }
}

function exportCsv() {
  if (!state.latestSpectrum) {
    return;
  }

  const lines = ["pixel,wavelength_nm,intensity,red,green,blue"];
  state.latestSpectrum.samples.forEach((sample) => {
    lines.push(
      [
        sample.pixel,
        sample.wavelength.toFixed(3),
        sample.intensity.toFixed(3),
        sample.r.toFixed(3),
        sample.g.toFixed(3),
        sample.b.toFixed(3),
      ].join(",")
    );
  });

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `espectro-${Date.now()}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function savePlot() {
  const url = elements.chart.toDataURL("image/png");
  const link = document.createElement("a");
  link.href = url;
  link.download = `grafica-espectro-${Date.now()}.png`;
  link.click();
}

function clearImageState() {
  if (state.imageUrl) {
    URL.revokeObjectURL(state.imageUrl);
  }

  state.imageElement = null;
  state.imageUrl = null;
  elements.uploadedPreview.src = "";
}

function loadImage(file) {
  clearImageState();
  const imageUrl = URL.createObjectURL(file);
  const image = new Image();
  image.onload = () => {
    stopCamera();
    state.source = "image";
    state.imageElement = image;
    state.imageUrl = imageUrl;
    elements.uploadedPreview.src = imageUrl;
    elements.uploadedPreview.hidden = false;
    elements.video.hidden = true;
    elements.sourceLabel.textContent = "Imagen cargada";
    elements.resolutionLabel.textContent = `${image.naturalWidth} x ${image.naturalHeight}`;
    elements.clearImageBtn.disabled = false;
    setStatus("Imagen lista. Ajusta la franja y captura el espectro.");
    drawOverlay();
    refreshSpectrum();
  };
  image.src = imageUrl;
}

function clearImage() {
  clearImageState();
  state.source = "camera";
  elements.uploadedPreview.hidden = true;
  elements.video.hidden = false;
  elements.clearImageBtn.disabled = true;
  elements.imageInput.value = "";
  elements.sourceLabel.textContent = "Camara en vivo";
  elements.resolutionLabel.textContent = state.stream ? `${elements.video.videoWidth} x ${elements.video.videoHeight}` : "Sin senal";
  drawOverlay();
}

function toggleCalibrationGuides() {
  if (!state.latestSpectrum) {
    setStatus("Primero captura un espectro para poder calibrarlo.");
    return;
  }

  if (state.calibration.guidesVisible) {
    state.calibration.guidesVisible = false;
    state.calibration.draggingIndex = null;
    updateCalibrationUi();
    drawOverlay();
    if (state.latestSpectrum) {
      drawChart(state.latestSpectrum);
    }
    return;
  }

  state.calibration.guidesVisible = true;
  if (state.calibration.points.length !== 2) {
    createDefaultCalibrationPoints(state.latestSpectrum.bounds);
  } else {
    syncCalibrationReferences();
  }
  updateCalibrationUi();
  refreshSpectrum();
  setStatus("Guias activas. Arrastra la roja y la azul hasta los picos conocidos.");
}

function resetCalibration() {
  state.calibration.active = false;
  state.calibration.guidesVisible = false;
  state.calibration.points = [];
  state.calibration.slope = null;
  state.calibration.intercept = null;
  state.calibration.draggingIndex = null;
  updateCalibrationUi();
  refreshSpectrum();
  setStatus("Calibracion eliminada. Se usa de nuevo el rango manual.");
}

function updateGuidePositionFromOverlay(event, lockedIndex = null) {
  if (!state.calibration.guidesVisible || !state.latestSpectrum || state.calibration.points.length !== 2) {
    return false;
  }
  const rect = elements.overlay.getBoundingClientRect();
  const clickX = event.clientX - rect.left;
  const clickY = event.clientY - rect.top;
  const bounds = getBounds(rect.width, rect.height);

  if (
    clickX < bounds.x ||
    clickX > bounds.x + bounds.width ||
    clickY < bounds.y ||
    clickY > bounds.y + bounds.height
  ) {
    return false;
  }

  const relative = bounds.orientation === "vertical"
    ? clamp((clickY - bounds.y) / Math.max(1, bounds.height - 1), 0, 1)
    : clamp((clickX - bounds.x) / Math.max(1, bounds.width - 1), 0, 1);
  const axisStart = bounds.orientation === "vertical" ? state.latestSpectrum.bounds.y : state.latestSpectrum.bounds.x;
  const axisLength = bounds.orientation === "vertical" ? state.latestSpectrum.bounds.height : state.latestSpectrum.bounds.width;
  const pixel = axisStart + relative * Math.max(1, axisLength - 1);
  let index = lockedIndex;
  if (index === null) {
    index =
      Math.abs(relative - state.calibration.points[0].relativePixel) <=
      Math.abs(relative - state.calibration.points[1].relativePixel)
        ? 0
        : 1;
  }
  state.calibration.points[index].relativePixel = relative;
  state.calibration.points[index].pixel = pixel;
  syncCalibrationReferences();
  refreshSpectrum();
  updateCalibrationUi();
  return true;
}

function sampleFromChartEvent(event) {
  if (!state.latestSpectrum || !state.chartGeometry) {
    return null;
  }

  const rect = elements.chart.getBoundingClientRect();
  const scaleX = elements.chart.width / rect.width;
  const scaleY = elements.chart.height / rect.height;
  const canvasX = (event.clientX - rect.left) * scaleX;
  const canvasY = (event.clientY - rect.top) * scaleY;
  const { padding, plotWidth, plotHeight, maxValue } = state.chartGeometry;

  if (
    canvasX < padding.left ||
    canvasX > padding.left + plotWidth ||
    canvasY < padding.top ||
    canvasY > padding.top + plotHeight
  ) {
    return null;
  }

  const fraction = clamp((canvasX - padding.left) / Math.max(1, plotWidth), 0, 1);
  const sampleIndex = Math.round(fraction * Math.max(0, state.latestSpectrum.samples.length - 1));
  const sample = state.latestSpectrum.samples[sampleIndex];
  const intensityY = padding.top + (1 - sample.intensity / maxValue) * plotHeight;

  return {
    sample,
    canvasX: padding.left + (sampleIndex / Math.max(1, state.latestSpectrum.samples.length - 1)) * plotWidth,
    canvasY: intensityY,
  };
}

function handleChartMove(event) {
  const hover = sampleFromChartEvent(event);
  state.chartHover = hover;
  if (state.latestSpectrum) {
    drawChart(state.latestSpectrum);
  }
}

function handleChartLeave() {
  state.chartHover = null;
  if (state.latestSpectrum) {
    drawChart(state.latestSpectrum);
  } else {
    updateChartReadout(null);
  }
}

function handleChartClick(event) {
  const hover = sampleFromChartEvent(event);
  if (!hover) {
    return;
  }

  state.chartHover = hover;

  if (state.calibration.guidesVisible) {
    const bounds = state.latestSpectrum.bounds;
    const axisStart = bounds.orientation === "vertical" ? bounds.y : bounds.x;
    const axisLength = bounds.orientation === "vertical" ? bounds.height : bounds.width;
    const relativePixel = axisLength > 1 ? (hover.sample.pixel - axisStart) / (axisLength - 1) : 0;
    const index =
      Math.abs(relativePixel - state.calibration.points[0].relativePixel) <=
      Math.abs(relativePixel - state.calibration.points[1].relativePixel)
        ? 0
        : 1;
    state.calibration.points[index].pixel = hover.sample.pixel;
    state.calibration.points[index].relativePixel = relativePixel;
    syncCalibrationReferences();
    updateCalibrationUi();
    drawOverlay();
    drawChart(state.latestSpectrum);
    setStatus(`Guia ${index === 0 ? "roja" : "azul"} ajustada desde la grafica.`);
    return;
  }

  updateChartReadout({
    pixel: hover.sample.pixel,
    chartY: hover.sample.intensity,
    intensity: hover.sample.intensity,
    wavelength: hover.sample.wavelength,
  });
  setStatus(
    `Punto seleccionado: pixel ${hover.sample.pixel.toFixed(1)}, intensidad ${hover.sample.intensity.toFixed(2)}, longitud ${hover.sample.wavelength.toFixed(2)} nm.`
  );
  drawChart(state.latestSpectrum);
}

function applyCalibration() {
  if (state.calibration.points.length !== 2) {
    setStatus("Primero coloca ambas guias sobre los picos conocidos.");
    return;
  }
  syncCalibrationReferences();
  state.calibration.points.sort((a, b) => a.pixel - b.pixel);
  rebuildCalibration();
  refreshSpectrum();
  setStatus("Calibracion aplicada con las dos guias.");
}

function bindEvents() {
  elements.startCameraBtn.addEventListener("click", () => startCamera(elements.cameraSelect.value));
  elements.stopCameraBtn.addEventListener("click", stopCamera);
  elements.captureBtn.addEventListener("click", refreshSpectrum);
  elements.toggleLiveBtn.addEventListener("click", () => toggleLiveMode());
  elements.exportCsvBtn.addEventListener("click", exportCsv);
  elements.savePlotBtn.addEventListener("click", savePlot);
  elements.clearImageBtn.addEventListener("click", clearImage);
  elements.startCalibrationBtn.addEventListener("click", toggleCalibrationGuides);
  elements.applyCalibrationBtn.addEventListener("click", applyCalibration);
  elements.resetCalibrationBtn.addEventListener("click", resetCalibration);
  elements.overlay.addEventListener("mousedown", (event) => {
    if (!state.calibration.guidesVisible || state.calibration.points.length !== 2) {
      return;
    }
    const rect = elements.overlay.getBoundingClientRect();
    const bounds = getBounds(rect.width, rect.height);
    const clickX = event.clientX - rect.left;
    const clickY = event.clientY - rect.top;
    const guidePositions = state.calibration.points.map((point) =>
      bounds.orientation === "vertical"
        ? bounds.y + point.relativePixel * Math.max(1, bounds.height - 1)
        : bounds.x + point.relativePixel * Math.max(1, bounds.width - 1)
    );
    const distances = guidePositions.map((position) =>
      Math.abs((bounds.orientation === "vertical" ? clickY : clickX) - position)
    );
    state.calibration.draggingIndex = distances[0] <= distances[1] ? 0 : 1;
    updateGuidePositionFromOverlay(event, state.calibration.draggingIndex);
  });
  elements.overlay.addEventListener("mousemove", (event) => {
    if (state.calibration.draggingIndex === null) {
      return;
    }
    updateGuidePositionFromOverlay(event, state.calibration.draggingIndex);
  });
  window.addEventListener("mouseup", () => {
    state.calibration.draggingIndex = null;
  });
  elements.chart.addEventListener("mousemove", handleChartMove);
  elements.chart.addEventListener("mouseleave", handleChartLeave);
  elements.chart.addEventListener("click", handleChartClick);
  elements.orientationToggle.addEventListener("click", (event) => {
    const button = event.target.closest("[data-orientation]");
    if (!button) {
      return;
    }

    elements.orientation.value = button.dataset.orientation;
    updateOrientationUi();
    drawOverlay();
    if (state.latestSpectrum) {
      refreshSpectrum();
    }
  });

  elements.cameraSelect.addEventListener("change", () => {
    if (state.stream) {
      startCamera(elements.cameraSelect.value);
    }
  });

  [
    elements.orientation,
    elements.bandY,
    elements.bandHeight,
    elements.xStart,
    elements.xEnd,
    elements.smoothing,
    elements.nmStart,
    elements.nmEnd,
  ].forEach((input) => {
    input.addEventListener("input", () => {
      if (input === elements.orientation) {
        updateOrientationUi();
      }
      drawOverlay();
      if (state.latestSpectrum) {
        refreshSpectrum();
      }
    });
  });

  [elements.refWavelength1, elements.refWavelength2].forEach((input) => {
    input.addEventListener("input", () => {
      if (state.calibration.active && state.calibration.points.length === 2) {
        syncCalibrationReferences();
        rebuildCalibration();
        refreshSpectrum();
      } else if (state.calibration.points.length === 2) {
        syncCalibrationReferences();
        drawOverlay();
        if (state.latestSpectrum) {
          drawChart(state.latestSpectrum);
        }
      }
    });
  });

  elements.imageInput.addEventListener("change", (event) => {
    const [file] = event.target.files;
    if (file) {
      loadImage(file);
    }
  });

  window.addEventListener("resize", drawOverlay);
  elements.video.addEventListener("loadedmetadata", () => {
    elements.resolutionLabel.textContent = `${elements.video.videoWidth} x ${elements.video.videoHeight}`;
    drawOverlay();
  });
}

bindEvents();
updateOrientationUi();
updateCalibrationUi();
drawOverlay();
drawChart(null);
populateCameras();
