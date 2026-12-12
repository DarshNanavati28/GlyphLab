(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const icon = name => '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  const samples = [
    { name: "Saturn", file: "saturn.jpg", kind: "image", type: "JPG" },
    { name: "Alpine ridge", file: "alpine.jpg", kind: "image", type: "JPG" },
    { name: "Wave field", file: "waves.mp4", poster: "waves-poster.jpg", kind: "video", type: "MP4" }
  ];
  const ramps = {
    standard: " .:-=+*#%@",
    detailed: " .\`^,:;Il!i~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
    minimal: " .:+#",
    blocks: " ░▒▓█",
    binary: " 01"
  };
  const colors = { Lilac: "#d9c4ff", Chalk: "#f1f1f3", Mint: "#a6e4c1", Amber: "#f2c789" };
  const paper = "#101014";
  let ink = "Lilac";
  let mode = "ascii";
  let active = null;
  let frame = null;
  let pendingLoad = null;
  let recordJob = null;
  let renderID = 0;
  let lastFrameTime = -1;
  let toastTimer;
  let exampleData;
  const canvas = $("ascii-canvas");
  const stage = $("stage");
  const full = $("fullscreen");
  const preview = $("preview-panel");
  const workspace = preview.parentElement;

  function settings() {
    return { sourceColors: ink === "Source", columns: Number($("resolution").value), contrast: Number($("contrast").value),
      brightness: 100, invert: $("invert").checked, ramp: ramps[$("charset").value] };
  }
  function palette() { return { color: colors[ink] || "#ffffff", background: paper }; }
  function announce(message) {
    const toast = $("toast");
    toast.textContent = message;
    toast.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("visible"), 2400);
  }
  function showError(message) {
    const notice = $("notice");
    notice.querySelector("span").textContent = message;
    notice.hidden = false;
    if (full.open) full.close();
  }
  $("notice").querySelector("button").onclick = () => { $("notice").hidden = true; };

  function refreshSize() {
    const bounds = $("artboard").getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(bounds.width * ratio));
    const h = Math.max(1, Math.round(bounds.height * ratio));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    if (frame && mode === "ascii") AsciiEngine.draw(canvas, frame, palette());
  }
  function currentFrame() {
    return AsciiEngine.convert(active.el, settings());
  }
  function redraw() {
    if (!active) return;
    frame = currentFrame();
    if (mode === "ascii") AsciiEngine.draw(canvas, frame, palette());
    $("grid-label").textContent = mode === "ascii" ? frame.columns + " × " + frame.rows : active.width + " × " + active.height;
  }
  function setMode(next) {
    mode = next;
    $("mode-ascii").setAttribute("aria-pressed", String(mode === "ascii"));
    $("mode-original").setAttribute("aria-pressed", String(mode === "original"));
    canvas.hidden = mode !== "ascii";
    $("source-view").hidden = mode === "ascii";
    $("stage-tag").lastChild.textContent = mode === "ascii" ? "ASCII OUTPUT" : "ORIGINAL MEDIA";
    redraw();
  }
  $("mode-ascii").onclick = () => setMode("ascii");
  $("mode-original").onclick = () => setMode("original");
  new ResizeObserver(refreshSize).observe(stage);

  function clock(seconds) {
    if (!Number.isFinite(seconds)) return "–:––";
    const whole = Math.max(0, Math.floor(seconds));
    return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
  }
  function updateTransport() {
    if (active?.kind !== "video") return;
    const v = active.el;
    const seek = $("seek");
    seek.disabled = !(Number.isFinite(v.duration) && v.duration > 0);
    if (!seek.disabled) seek.value = String(100 * v.currentTime / v.duration);
    fillRange(seek);
    $("play-time").textContent = clock(v.currentTime) + " / " + clock(v.duration);
    const label = v.paused ? "Play video" : "Pause video";
    const play = $("play");
    if (play.getAttribute("aria-label") !== label) {
      play.setAttribute("aria-label", label);
      play.innerHTML = icon(v.paused ? "play" : "pause");
    }
  }
  function animate(now) {
    renderID = 0;
    if (active?.kind !== "video" || active.el.paused) return;
    if (lastFrameTime < 0 || now - lastFrameTime >= 1000 / 30 - 1) {
      if (mode === "ascii" && active.el.readyState >= 2) redraw();
      updateTransport();
      lastFrameTime = now;
    }
    renderID = requestAnimationFrame(animate);
  }
  function startLoop() {
    cancelAnimationFrame(renderID);
    lastFrameTime = -1;
    renderID = requestAnimationFrame(animate);
    updateTransport();
  }
  async function playVideo(v) {
    try { await v.play(); }
    catch (e) {
      if (active?.el === v && e.name !== "AbortError") {
        updateTransport();
        announce("Press play to start the video.");
      }
    }
  }
  $("play").onclick = () => {
    if (active?.kind !== "video") return;
    if (active.el.paused) playVideo(active.el);
    else active.el.pause();
  };
  $("seek").oninput = () => {
    if (active?.kind === "video" && Number.isFinite(active.el.duration)) {
      active.el.currentTime = Number($("seek").value) * active.el.duration / 100;
      fillRange($("seek"));
    }
  };

  function dispose(item) {
    if (!item) return;
    item.events?.abort();
    if (item.el instanceof HTMLVideoElement) {
      item.el.pause();
      item.el.removeAttribute("src");
      item.el.load();
    } else { item.el?.removeAttribute("src"); }
    if (item.objectURL) URL.revokeObjectURL(item.objectURL);
  }
  function decode(item, signal) {
    return new Promise((resolve, reject) => {
      const el = item.el;
      const event = item.kind === "video" ? "loadeddata" : "load";
      const done = () => finish();
      const failed = () => finish(new Error("Your browser could not decode this file. Try a PNG, JPG, WebP, MP4 or WebM file."));
      const cancelled = () => finish(new DOMException("Load cancelled", "AbortError"));
      function finish(error) {
        el.removeEventListener(event, done);
        el.removeEventListener("error", failed);
        signal.removeEventListener("abort", cancelled);
        if (error) reject(error);
        else resolve();
      }
      el.addEventListener(event, done, { once: true });
      el.addEventListener("error", failed, { once: true });
      signal.addEventListener("abort", cancelled, { once: true });
      el.src = item.url;
    });
  }
  async function exampleURL(filename) {
    if (location.protocol !== "file:") return "assets/" + filename;
    // A file-scheme image can taint a canvas. Embedded samples support double-click launch.
    if (!exampleData) exampleData = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.onload = () => resolve(window.GlyphlabMedia);
      script.onerror = () => reject(new Error("The offline samples could not be loaded. Choose a local file to convert."));
      script.src = "assets/offline-samples.js";
      document.head.append(script);
    });
    const data = await exampleData;
    return data[filename];
  }
  async function loadMedia(details) {
    pendingLoad?.abort();
    const op = new AbortController();
    pendingLoad = op;
    recordJob?.abort();
    closeExport();
    $("notice").hidden = true;
    $("stage-message").textContent = "Opening media…";
    $("stage-message").hidden = false;
    const item = { ...details, el: document.createElement(details.kind === "video" ? "video" : "img") };
    try {
      if (item.file) {
        item.objectURL = URL.createObjectURL(item.file);
        item.url = item.objectURL;
      } else { item.url = await exampleURL(item.sample.file); }
      if (op.signal.aborted) return;
      if (item.kind === "video") {
        item.el.preload = "auto";
        item.el.muted = true;
        item.el.loop = true;
        item.el.playsInline = true;
      } else { item.el.alt = item.name; }
      await decode(item, op.signal);
      if (op.signal.aborted) return;
      item.width = item.el.videoWidth || item.el.naturalWidth;
      item.height = item.el.videoHeight || item.el.naturalHeight;
      AsciiEngine.convert(item.el, settings());
      cancelAnimationFrame(renderID);
      dispose(active);
      active = item;
      $("source-view").replaceChildren(item.el);
      item.events = new AbortController();
      const isVideo = item.kind === "video";
      $("file-name").textContent = item.name;
      $("file-name").title = item.name;
      $("file-info").textContent = item.width + " × " + item.height + " · " + (isVideo ? "Video" : "Image");
      $("file-glyph").setAttribute("href", isVideo ? "#i-video" : "#i-image");
      canvas.setAttribute("aria-label", "ASCII rendition of " + item.name);
      $("copy").disabled = false;
      $("export").disabled = false;
      $("transport").hidden = !isVideo;
      $("export-menu").querySelector('[data-export="video"]').hidden = !isVideo || !AsciiEngine.canExportVideo();
      for (const button of $("samples").children) {
        button.setAttribute("aria-pressed", String(button.dataset.file === item.sample?.file));
      }
      setMode("ascii");
      if (isVideo) {
        const listeners = { signal: item.events.signal };
        item.el.addEventListener("play", startLoop, listeners);
        item.el.addEventListener("pause", updateTransport, listeners);
        item.el.addEventListener("seeked", () => { redraw(); updateTransport(); }, listeners);
        item.el.addEventListener("durationchange", updateTransport, listeners);
        item.el.addEventListener("error", () => showError("Playback stopped because the browser could not decode this video."), listeners);
        updateTransport();
        playVideo(item.el);
      }
    } catch (e) {
      if (!op.signal.aborted) showError(e.name === "SecurityError" ? "The browser could not read the pixels in this file. Try a self-contained image." : e.message);
    } finally {
      if (item !== active) dispose(item);
      if (pendingLoad === op) {
        pendingLoad = null;
        $("stage-message").textContent = "Choose an image or video to begin.";
        $("stage-message").hidden = Boolean(active);
      }
    }
  }
  function upload(file) {
    if (!file) return;
    const video = file.type.startsWith("video/") || (!file.type && /\.(mp4|mov|m4v|webm|og[gv]|avi|mkv)$/i.test(file.name));
    const image = file.type.startsWith("image/") || (!file.type && /\.(png|jpe?g|webp|gif|svg|bmp|avif|ico|jfif)$/i.test(file.name));
    if (!image && !video) return showError("Choose an image or video file to convert.");
    loadMedia({ kind: video ? "video" : "image", name: file.name, file });
  }
  $("upload").onclick = () => $("file-input").click();
  $("file-input").onchange = e => { upload(e.target.files[0]); e.target.value = ""; };
  let dragDepth = 0;
  const hasFiles = e => Array.from(e.dataTransfer?.types || []).includes("Files");
  document.addEventListener("dragenter", e => {
    if (!hasFiles(e)) return;
    e.preventDefault(); dragDepth++;
    $("drop-overlay").hidden = false;
  });
  document.addEventListener("dragover", e => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } });
  document.addEventListener("dragleave", e => {
    if (!hasFiles(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) $("drop-overlay").hidden = true;
  });
  document.addEventListener("drop", e => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0; $("drop-overlay").hidden = true;
    upload(e.dataTransfer.files[0]);
  });

  function fillRange(input) {
    const pct = 100 * (Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min));
    input.style.setProperty("--fill", pct + "%");
  }
  function updateControls() {
    $("ramp-sample").textContent = Array.from(ramps[$("charset").value]).map(x => x === " " ? "␣" : x).join(" ");
    $("resolution-value").textContent = $("resolution").value + " cols";
    $("contrast-value").textContent = (Number($("contrast").value) / 100).toFixed(2) + "×";
    $("color-name").textContent = ink;
    for (const button of $("swatches").children) button.setAttribute("aria-pressed", String(ink === button.dataset.color));
    fillRange($("resolution")); fillRange($("contrast")); redraw();
  }
  const swatchColors = { Source: "conic-gradient(#fc9398, #fae19b, #99e4c1, #91baff, #c29bea, #fc9398)", ...colors };
  for (const [name, color] of Object.entries(swatchColors)) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "swatch";
    button.dataset.color = name;
    button.style.setProperty("--swatch", color);
    const label = name === "Source" ? "Source colors" : name + " ink";
    button.setAttribute("aria-label", label);
    button.title = label;
    button.innerHTML = icon("check");
    button.onclick = () => { ink = name; updateControls(); };
    $("swatches").append(button);
  }
  for (const id of ["charset", "invert", "contrast", "resolution"]) $(id).oninput = updateControls;
  $("reset").onclick = () => {
    $("charset").value = "standard"; $("invert").checked = false;
    $("contrast").value = "100"; $("resolution").value = "160"; ink = "Lilac";
    updateControls(); announce("Controls reset");
  };
  for (const sample of samples) {
    const button = document.createElement("button");
    button.type = "button"; button.className = "sample"; button.dataset.file = sample.file;
    button.setAttribute("aria-pressed", "false");
    button.innerHTML = '<img alt="" src="assets/' + (sample.poster || sample.file) + '"><span class="sample-text"><strong>' +
      sample.name + '</strong><small>' + (sample.kind === "video" ? "Video" : "Image") + ' · ' + sample.type +
      '</small></span><span class="sample-marker">' + icon("check") + '</span>';
    button.onclick = () => loadMedia({ kind: sample.kind, name: sample.file, sample });
    $("samples").append(button);
  }

  function closeExport() {
    $("export-menu").hidden = true;
    $("export").setAttribute("aria-expanded", "false");
  }
  $("export").onclick = () => {
    if (!$("export-menu").hidden) return closeExport();
    $("export-menu").hidden = false;
    $("export").setAttribute("aria-expanded", "true");
    $("export-menu").querySelector("button").focus();
  };
  document.addEventListener("click", e => { if (!e.target.closest(".export-wrap")) closeExport(); });
  document.addEventListener("focusin", e => { if (!e.target.closest(".export-wrap")) closeExport(); });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && !$("export-menu").hidden) {
      e.preventDefault(); closeExport(); $("export").focus();
    }
  });
  function save(blob, name) {
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.href = url; link.download = name;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function exportArt(format) {
    closeExport();
    if (!active) return;
    const base = (active.name.replace(/\.[^.]+$/, "") || "glyphlab") + "-ascii";
    const colors = palette();
    let job;
    try {
      if (format === "video") {
        if (recordJob) return;
        const options = settings();
        job = new AbortController(); recordJob = job;
        $("export-progress").hidden = false;
        const progress = $("export-progress").querySelector("span");
        progress.textContent = "Recording ASCII video… 0%";
        const blob = await AsciiEngine.exportVideo(active.el, { ...colors, getFrame: video => AsciiEngine.convert(video, options),
          signal: job.signal, onProgress: n => { progress.textContent = "Recording ASCII video… " + Math.round(n * 100) + "%"; } });
        if (job.signal.aborted) return;
        save(blob, base + (blob.type.includes("mp4") ? ".mp4" : ".webm"));
      } else if (format === "png") {
        save(await AsciiEngine.exportPNG(currentFrame(), colors), base + ".png");
      } else { save(new Blob([currentFrame().lines.join("\n")], { type: "text/plain;charset=utf-8" }), base + ".txt"); }
      announce("Export ready");
    } catch (e) {
      if (e.name !== "AbortError") showError(e.message || "The export could not be completed.");
    } finally {
      if (job && recordJob === job) { recordJob = null; $("export-progress").hidden = true; }
    }
  }
  $("cancel-export").onclick = () => { recordJob?.abort(); announce("Export cancelled"); };
  $("export-menu").onclick = e => {
    const button = e.target.closest("[data-export]");
    if (button) { $("export").focus(); exportArt(button.dataset.export); }
  };
  $("copy").onclick = async () => {
    if (!active) return;
    const text = currentFrame().lines.join("\n");
    try {
      if (!navigator.clipboard?.writeText) throw new Error();
      await navigator.clipboard.writeText(text);
    } catch {
      const field = document.createElement("textarea");
      field.value = text; field.style.cssText = "position:fixed;left:-9999px";
      (full.open ? full : document.body).append(field); field.select();
      const copied = document.execCommand("copy");
      field.remove(); $("copy").focus();
      if (!copied) return showError("Clipboard access is unavailable. Choose Export and Plain text to save the characters.");
    }
    announce("ASCII copied to clipboard");
  };

  $("expand").onclick = () => {
    if (full.open) return full.close();
    full.append(preview); full.showModal();
    $("expand").innerHTML = icon("close");
    $("expand").setAttribute("aria-label", "Close expanded preview");
    $("expand").title = "Close expanded preview"; $("expand").focus();
    refreshSize();
  };
  full.addEventListener("close", () => {
    workspace.prepend(preview);
    $("expand").innerHTML = icon("expand");
    $("expand").setAttribute("aria-label", "Expand preview");
    $("expand").title = "Expand preview"; $("expand").focus();
    refreshSize();
  });
  $("help").onclick = () => $("help-dialog").showModal();
  $("close-help").onclick = () => $("help-dialog").close();
  updateControls();
  refreshSize();
  loadMedia({ kind: "image", name: samples[0].file, sample: samples[0] });
})();
