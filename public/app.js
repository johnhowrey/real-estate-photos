"use strict";

const els = {
  form: document.getElementById("search-form"),
  input: document.getElementById("search-input"),
  searchBtn: document.getElementById("search-btn"),
  status: document.getElementById("status"),
  filters: document.getElementById("filters"),
  toolbar: document.getElementById("toolbar"),
  selectAll: document.getElementById("select-all"),
  selectCount: document.getElementById("select-count"),
  saveBtn: document.getElementById("save-btn"),
  gallery: document.getElementById("gallery"),
  providers: document.getElementById("providers"),
  viewer: document.getElementById("viewer"),
  viewerImg: document.getElementById("viewer-img"),
  viewerClose: document.querySelector(".viewer-close"),
  viewerDownload: document.getElementById("viewer-download"),
};

/** @type {Array<any>} */
let photos = [];
/** Set of selected photo ids. */
const selected = new Set();
let activeCategory = "all";

const CATEGORY_LABELS = {
  all: "All",
  sales: "Sales",
  street: "Street",
  aerial: "Aerial",
  historical: "Historical",
  area: "Nearby",
  other: "Other",
};

/**
 * Categories that show the property itself. "Nearby" is deliberately excluded
 * from the default view — it's landmarks and streetscapes around the address,
 * not the house, and it used to bury the real results.
 */
const OFF_SUBJECT = new Set(["area"]);

/** Route an image through our proxy so it always loads and can be downloaded. */
function proxied(url, opts = {}) {
  const p = new URLSearchParams({ url });
  if (opts.download) p.set("download", "1");
  if (opts.name) p.set("name", opts.name);
  return `/api/image?${p.toString()}`;
}

function setStatus(html, isError = false) {
  els.status.innerHTML = html;
  els.status.classList.toggle("error", isError);
}

els.form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const q = els.input.value.trim();
  if (!q) return;
  await search(q);
});

async function search(q) {
  els.searchBtn.disabled = true;
  selected.clear();
  photos = [];
  activeCategory = "all";
  els.gallery.innerHTML = "";
  els.filters.hidden = true;
  els.toolbar.hidden = true;
  els.providers.innerHTML = "";
  setStatus('<span class="spinner"></span>Searching every source…');

  try {
    const res = await fetch("/api/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ q }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Search failed");

    photos = data.photos || [];
    renderProviders(data);

    if (photos.length === 0) {
      setStatus(
        "No photos found. Try a listing URL, enable scrapers, or add API keys (see the provider notes below).",
        true,
      );
      return;
    }

    const where = data.location?.address
      ? ` near <strong>${escapeHtml(data.location.address)}</strong>`
      : "";
    setStatus(`Found <strong>${photos.length}</strong> photos${where}.`);
    renderFilters();
    renderGallery();
    els.toolbar.hidden = false;
    updateSelectionUI();
  } catch (err) {
    setStatus(escapeHtml(err.message || String(err)), true);
  } finally {
    els.searchBtn.disabled = false;
  }
}

function visiblePhotos() {
  return activeCategory === "all"
    ? photos.filter((p) => !OFF_SUBJECT.has(p.category))
    : photos.filter((p) => p.category === activeCategory);
}

function renderFilters() {
  const counts = {
    all: photos.filter((p) => !OFF_SUBJECT.has(p.category)).length,
  };
  for (const p of photos) counts[p.category] = (counts[p.category] || 0) + 1;
  const cats = [
    "all",
    "sales",
    "street",
    "aerial",
    "historical",
    "other",
    "area",
  ].filter((c) => c === "all" || counts[c]);
  els.filters.innerHTML = "";
  for (const cat of cats) {
    const btn = document.createElement("button");
    btn.className = "chip" + (cat === activeCategory ? " active" : "");
    btn.textContent = `${CATEGORY_LABELS[cat]} (${counts[cat] || 0})`;
    btn.addEventListener("click", () => {
      activeCategory = cat;
      renderFilters();
      renderGallery();
      updateSelectionUI();
    });
    els.filters.appendChild(btn);
  }
  els.filters.hidden = false;
}

function renderGallery() {
  els.gallery.innerHTML = "";
  for (const photo of visiblePhotos()) {
    const card = document.createElement("div");
    card.className = "card" + (selected.has(photo.id) ? " selected" : "");
    card.dataset.id = photo.id;

    const img = document.createElement("img");
    img.loading = "lazy";
    img.decoding = "async";
    img.alt = photo.caption || photo.source;
    // Load thumbnails straight from the source. Routing every grid image
    // through the proxy meant each one waited on a serverless round-trip
    // before painting. Fall back to the proxy only if the host refuses.
    const thumb = photo.thumbnailUrl || photo.url;
    img.addEventListener(
      "error",
      () => {
        img.src = proxied(thumb);
      },
      { once: true },
    );
    img.src = thumb;

    const source = document.createElement("span");
    source.className = "source";
    source.textContent = photo.source;

    const pick = document.createElement("span");
    pick.className = "pick";
    pick.textContent = "✓";
    pick.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleSelect(photo.id, card);
    });

    card.appendChild(img);
    card.appendChild(source);
    card.appendChild(pick);
    card.addEventListener("click", () => openViewer(photo));
    els.gallery.appendChild(card);
  }
}

function toggleSelect(id, card) {
  if (selected.has(id)) selected.delete(id);
  else selected.add(id);
  card.classList.toggle("selected", selected.has(id));
  updateSelectionUI();
}

function updateSelectionUI() {
  const vis = visiblePhotos();
  const visSelected = vis.filter((p) => selected.has(p.id)).length;
  els.selectAll.checked = vis.length > 0 && visSelected === vis.length;
  els.selectCount.textContent =
    selected.size > 0 ? `${selected.size} selected` : "Select all";
  els.saveBtn.textContent = selected.size > 0 ? `Save ${selected.size}` : "Save all";
}

els.selectAll.addEventListener("change", () => {
  const vis = visiblePhotos();
  const shouldSelect = els.selectAll.checked;
  for (const p of vis) {
    if (shouldSelect) selected.add(p.id);
    else selected.delete(p.id);
  }
  renderGallery();
  updateSelectionUI();
});

// ---- Save / download ------------------------------------------------------

function photosToSave() {
  const chosen = selected.size > 0 ? photos.filter((p) => selected.has(p.id)) : visiblePhotos();
  return chosen;
}

els.saveBtn.addEventListener("click", async () => {
  const chosen = photosToSave();
  if (chosen.length === 0) return;
  els.saveBtn.disabled = true;
  const original = els.saveBtn.textContent;

  try {
    // Preferred path on mobile: native share sheet → "Save N Images" to Photos.
    if (await trySaveViaShare(chosen)) return;
    // Fallback: download a single zip of everything.
    els.saveBtn.innerHTML = '<span class="spinner"></span>Zipping…';
    await downloadZip(chosen);
  } catch (err) {
    setStatus("Save failed: " + escapeHtml(err.message || String(err)), true);
  } finally {
    els.saveBtn.disabled = false;
    els.saveBtn.textContent = original;
    updateSelectionUI();
  }
});

async function trySaveViaShare(chosen) {
  if (!navigator.canShare || !navigator.share) return false;
  els.saveBtn.innerHTML = '<span class="spinner"></span>Preparing…';
  try {
    const files = [];
    // Cap to keep the share payload reasonable on mobile.
    for (const [i, p] of chosen.slice(0, 40).entries()) {
      const resp = await fetch(proxied(p.url));
      if (!resp.ok) continue;
      const blob = await resp.blob();
      const ext = (blob.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
      files.push(
        new File([blob], `photo-${String(i + 1).padStart(2, "0")}.${ext}`, {
          type: blob.type || "image/jpeg",
        }),
      );
    }
    if (files.length === 0 || !navigator.canShare({ files })) return false;
    await navigator.share({ files, title: "Property photos" });
    return true;
  } catch (err) {
    // User cancelled the share sheet — treat as handled, don't fall back to zip.
    if (err && err.name === "AbortError") return true;
    return false;
  }
}

async function downloadZip(chosen) {
  const res = await fetch("/api/download", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ urls: chosen.map((p) => p.url) }),
  });
  if (!res.ok) throw new Error("Zip download failed");
  const blob = await res.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "property-photos.zip";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// ---- Viewer ---------------------------------------------------------------

function openViewer(photo) {
  els.viewerImg.src = proxied(photo.url);
  els.viewerImg.alt = photo.caption || photo.source;
  els.viewerDownload.href = proxied(photo.url, {
    download: true,
    name: `${photo.source}-${photo.id}.jpg`.replace(/[^\w.-]/g, "_"),
  });
  els.viewer.hidden = false;
}
function closeViewer() {
  els.viewer.hidden = true;
  els.viewerImg.src = "";
}
els.viewerClose.addEventListener("click", closeViewer);
els.viewer.addEventListener("click", (e) => {
  if (e.target === els.viewer) closeViewer();
});

// ---- Providers footer -----------------------------------------------------

const PROVIDER_NAMES = {
  listing: "Listing",
  zillow: "Zillow",
  redfin: "Redfin",
  realtor: "Realtor.com",
  streetview: "Street View",
  satellite: "Aerial",
  mapillary: "Mapillary",
  wikimedia: "Wikimedia",
  flickr: "Flickr",
};

function renderProviders(data) {
  const provs = data.providers || [];
  if (provs.length === 0) {
    els.providers.innerHTML = "";
    return;
  }
  // Sort: sources that found photos first (by count desc), then enabled, then off.
  const sorted = [...provs].sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return Number(b.enabled) - Number(a.enabled);
  });

  const total = provs.reduce((n, p) => n + p.count, 0);
  const badges = sorted
    .map((p) => {
      const name = PROVIDER_NAMES[p.name] || p.name;
      const off = !p.enabled;
      const empty = p.enabled && p.count === 0;
      const cls = ["prov", off ? "off" : "", empty ? "empty" : ""]
        .filter(Boolean)
        .join(" ");
      const badge = off ? "off" : String(p.count);
      const title = p.disabledReason || p.error || `${p.count} photos`;
      return `<span class="${cls}" title="${escapeHtml(title)}">${escapeHtml(
        name,
      )}<b class="n">${escapeHtml(badge)}</b></span>`;
    })
    .join("");

  els.providers.innerHTML =
    `<div class="prov-head">Sources <span class="prov-total">${total} total` +
    `</span></div><div class="prov-badges">${badges}</div>`;
}

function escapeHtml(s) {
  return String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
}
