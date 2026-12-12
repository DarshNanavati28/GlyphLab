(() => {
  "use strict";

  const cellAspect = 0.55;
  const defaultRamp = " .:-=+*#%@";
  const defaultInk = "#d8c7ff";
  const defaultPaper = "#101016";
  const sampleCanvas = document.createElement("canvas");
  const colorCanvas = document.createElement("canvas");
  const colorContext = colorCanvas.getContext("2d");
  const sampleContext = sampleCanvas.getContext("2d", { willReadFrequently: true, alpha: false });

  function numeric(value, fallback, min, max) {
    const n = Number(value ?? fallback);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  }

  function convert(source, options = {}) {
    const width = source.naturalWidth || source.videoWidth || source.width;
    const height = source.naturalHeight || source.videoHeight || source.height;
    if (!(width > 0 && height > 0)) throw new Error("The media has no readable frame yet.");

    const aspect = height / width * cellAspect;
    // Bound memory even for unusually tall images.
    const requestedColumns = Math.round(numeric(options.columns, 144, 1, 512));
    const columns = Math.max(1, Math.min(requestedColumns, Math.floor(1600 / aspect)));
    const rows = Math.min(1600, Math.max(1, Math.round(columns * aspect)));
    if (sampleCanvas.width !== columns) sampleCanvas.width = columns;
    if (sampleCanvas.height !== rows) sampleCanvas.height = rows;
    sampleContext.fillStyle = "#000";
    sampleContext.fillRect(0, 0, columns, rows);
    sampleContext.imageSmoothingQuality = "high";
    sampleContext.drawImage(source, 0, 0, columns, rows);
    const samples = sampleContext.getImageData(0, 0, columns, rows);
    const pixels = samples.data;

    const brightness = numeric(options.brightness, 100, 0, 400) / 100;
    const contrast = numeric(options.contrast, 100, 0, 400) / 100;
    const chars = Array.from(options.ramp && options.ramp.length >= 2 ? options.ramp : defaultRamp);
    const lookup = Array.from({ length: 256 }, (_, gray) => {
      const value = Math.min(1, Math.max(0, (gray / 255 * brightness - 0.5) * contrast + 0.5));
      return chars[Math.round((options.invert ? 1 - value : value) * (chars.length - 1))];
    });

    const lines = [];
    for (let y = 0, pixel = 0; y < rows; y++) {
      let line = "";
      for (let x = 0; x < columns; x++, pixel += 4) {
        // Integer weights approximate the luminance of sRGB red, green, and blue.
        const gray = (54 * pixels[pixel] + 183 * pixels[pixel + 1] + 19 * pixels[pixel + 2] + 128) >> 8;
        line += lookup[gray];
      }
      lines.push(line);
    }
    return { lines, columns, rows, colors: options.sourceColors ? samples : null };
  }

  function draw(canvas, frame, { color = defaultInk, background = defaultPaper } = {}) {
    const ctx = canvas.getContext("2d");
    const { width, height } = canvas;
    if (!width || !height) return;
    ctx.save();
    try {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
      // Fix the text grid independently of platform-specific font metrics.
      ctx.font = '64px "Courier New", Courier, monospace';
      const glyph = ctx.measureText("M");
      const gridWidth = glyph.width * frame.columns;
      const rowHeight = glyph.width / cellAspect;
      const gridHeight = rowHeight * frame.rows;
      const scale = Math.min(width / gridWidth, height / gridHeight);
      ctx.setTransform(scale, 0, 0, scale, (width - gridWidth * scale) / 2, (height - gridHeight * scale) / 2);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = color;
      frame.lines.forEach((line, row) => ctx.fillText(line, 0, (row + 0.5) * rowHeight));
      if (frame.colors) {
        if (colorCanvas.width !== frame.columns) colorCanvas.width = frame.columns;
        if (colorCanvas.height !== frame.rows) colorCanvas.height = frame.rows;
        colorContext.putImageData(frame.colors, 0, 0);
        // Apply the sampled colors through the glyphs' alpha mask in one pass.
        ctx.globalCompositeOperation = "source-in";
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(colorCanvas, 0, 0, gridWidth, gridHeight);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, width, height);
    } finally {
      ctx.restore();
    }
  }

  function outputCanvas(frame, maxEdge) {
    const canvas = document.createElement("canvas");
    const w = frame.columns * 12;
    const h = frame.rows * 12 / cellAspect;
    const scale = Math.min(1, maxEdge / Math.max(w, h));
    // Even dimensions work with encoders that use chroma subsampling.
    canvas.width = Math.max(2, 2 * Math.round(w * scale / 2));
    canvas.height = Math.max(2, 2 * Math.round(h * scale / 2));
    return canvas;
  }

  function exportPNG(frame, colors = {}) {
    const canvas = outputCanvas(frame, 4096);
    draw(canvas, frame, colors);
    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("The PNG could not be created.")), "image/png");
    });
  }

  function canExportVideo() {
    return typeof window.MediaRecorder === "function" && typeof HTMLCanvasElement.prototype.captureStream === "function";
  }

  function abortError() {
    return new DOMException("Video export cancelled.", "AbortError");
  }

  // A separate decoder leaves the user's position, playback rate, and pause state intact.
  function loadClip(clip, url, signal) {
    return new Promise((resolve, reject) => {
      const loaded = () => finish();
      const failed = () => finish(new Error("The browser could not read this video."));
      const aborted = () => finish(abortError());
      const timeout = setTimeout(() => finish(new Error("The video took too long to load.")), 30000);
      function finish(error) {
        clearTimeout(timeout);
        clip.removeEventListener("loadeddata", loaded);
        clip.removeEventListener("error", failed);
        signal?.removeEventListener("abort", aborted);
        if (error) reject(error);
        else resolve();
      }
      clip.addEventListener("loadeddata", loaded);
      clip.addEventListener("error", failed);
      signal?.addEventListener("abort", aborted, { once: true });
      if (signal?.aborted) return aborted();
      clip.src = url;
      clip.load();
    });
  }

  async function exportVideo(video, { getFrame, color = defaultInk, background = defaultPaper, onProgress, signal }) {
    if (signal?.aborted) throw abortError();
    if (!canExportVideo()) throw new Error("This browser cannot record a canvas. Try Chrome, Edge, Firefox, or Safari.");
    const url = video.currentSrc || video.src;
    if (!url) throw new Error("Select a video file first.");

    const clip = document.createElement("video");
    clip.preload = "auto";
    clip.muted = true;
    clip.playsInline = true;
    if (video.crossOrigin !== null) clip.crossOrigin = video.crossOrigin;
    let stream, recorder, timer, aborted;
    try {
      await loadClip(clip, url, signal);
      if (signal?.aborted) throw abortError();
      const frame = getFrame(clip);
      const canvas = outputCanvas(frame, 1600);
      const colors = { color, background };
      draw(canvas, frame, colors);
      stream = canvas.captureStream(30);
      const formats = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];
      const mimeType = formats.find(type => MediaRecorder.isTypeSupported?.(type));
      const options = { videoBitsPerSecond: 6000000 };
      if (mimeType) options.mimeType = mimeType;
      recorder = new MediaRecorder(stream, options);

      return await new Promise((resolve, reject) => {
        const chunks = [];
        let completed = false;
        let lastTime = -1;
        let lastChange = performance.now();
        let finished = false;
        function fail(error) {
          if (finished) return;
          finished = true;
          reject(error);
        }
        function render() {
          if (finished || completed) return;
          try {
            if (clip.currentTime !== lastTime) {
              draw(canvas, getFrame(clip), colors);
              lastTime = clip.currentTime;
              lastChange = performance.now();
              if (clip.duration > 0) onProgress?.(Math.min(0.999, lastTime / clip.duration));
            } else if (!clip.ended && performance.now() - lastChange > 30000) {
              fail(new Error("Video playback stalled during export."));
            }
          } catch (error) {
            fail(error);
          }
        }

        aborted = () => fail(abortError());
        signal?.addEventListener("abort", aborted, { once: true });
        if (signal?.aborted) return aborted();
        recorder.ondataavailable = event => {
          if (event.data.size) chunks.push(event.data);
        };
        recorder.onerror = event => fail(event.error || new Error("The browser could not encode the video."));
        recorder.onstop = () => {
          if (finished) return;
          if (!completed || !chunks.length) return fail(new Error("Recording ended before the video was ready."));
          const blob = new Blob(chunks, { type: recorder.mimeType || chunks[0].type || "video/webm" });
          try {
            onProgress?.(1);
            finished = true;
            resolve(blob);
          } catch (error) {
            fail(error);
          }
        };
        clip.onerror = () => fail(new Error("The video could not be decoded during export."));
        clip.onended = () => {
          render();
          if (finished) return;
          completed = true;
          recorder.stop();
        };
        recorder.start(500);
        // Ensure that captureStream gets an initial frame after recording starts.
        render();
        timer = setInterval(render, 1000 / 30);
        clip.play().catch(fail);
      });
    } finally {
      clearInterval(timer);
      if (aborted) signal?.removeEventListener("abort", aborted);
      clip.onended = null;
      clip.onerror = null;
      if (recorder) {
        recorder.onstop = null;
        recorder.ondataavailable = null;
        recorder.onerror = null;
        if (recorder.state !== "inactive") recorder.stop();
      }
      stream?.getTracks().forEach(track => track.stop());
      clip.pause();
      clip.removeAttribute("src");
      clip.load();
    }
  }

  window.AsciiEngine = Object.freeze({ convert, draw, exportPNG, exportVideo, canExportVideo });
})();

