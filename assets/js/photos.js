// The photo gallery (_includes/gallery.html). The address says what is open: #album or #album/photo.
import PhotoSwipeLightbox from "./photoswipe/photoswipe-lightbox.esm.min.js";

const element = (id) => document.getElementById(id);
const lychee = element("photo-gallery").dataset.lychee;
const texts = JSON.parse(element("photos-texts").textContent);
const [status, grid] = [element("photos-status"), element("photos-grid")];

let albums = [...element("photos-albums").children]; // from when the page was built
let shown; // id of the album on the page, or "" for the overview
let photos = []; // its photos, as PhotoSwipe wants them
let openedHere = false; // the viewer was opened with a click, so "back" closes it

const lightbox = new PhotoSwipeLightbox({
  pswpModule: () => import("./photoswipe/photoswipe.esm.min.js"),
  bgOpacity: 0.95,
  closeTitle: texts.close,
  zoomTitle: texts.zoom,
  arrowPrevTitle: texts.previous,
  arrowNextTitle: texts.next,
  errorMsg: texts.unavailable,
});

// While a photo loads, show the thumbnail that is already there
lightbox.addFilter("placeholderSrc", (_, { data }) => data.element.querySelector("img").currentSrc);
lightbox.on("uiRegister", () => {
  const { pswp } = lightbox;
  const icon = (id, path) => ({ isCustomSVG: true, inner: `<path d="${path}" id="${id}"/>`, outlineID: id });
  pswp.ui.registerElement({
    name: "download",
    title: texts.download,
    order: 8,
    isButton: true,
    tagName: "a",
    html: icon("photos-download", "M20.5 14.3 17.1 18V10h-2.2v7.9l-3.4-3.6L10 16l6 6.1 6-6.1ZM23 23H9v2h14Z"),
    onInit: (link) => pswp.on("change", () => (link.href = pswp.currSlide.data.download)),
  });
  pswp.ui.registerElement({
    name: "share",
    title: texts.share,
    order: 9,
    isButton: true,
    html: icon("photos-share", "M16 7l-5 5 1.5 1.5L15 11v9h2v-9l2.5 2.5L21 12ZM9 16v9h14v-9h-2v7H11v-7Z"),
    onClick: (event, button) => share(pswp.currSlide.data.page, button),
  });
  pswp.ui.registerElement({
    name: "shared", // the popover with the link
    appendTo: "root",
    onInit: (popover) => {
      const close = () => popover.replaceChildren();
      pswp.on("change", close);
      pswp.element.addEventListener("pointerdown", ({ target }) => popover.contains(target) || close(), true);
    },
  });
});
lightbox.on("change", () => history.replaceState(null, "", `#${shown}/${lightbox.pswp.currSlide.data.id}`));
lightbox.on("close", () => {
  if (!location.hash.includes("/")) return; // closed with the back button
  if (openedHere) history.back();
  else history.replaceState(null, "", `#${shown}`);
  openedHere = false;
});
lightbox.init();

/** The link goes to Lychee, as only that shows the photo itself in WhatsApp and so on. */
async function share(url, button) {
  if (navigator.share && matchMedia("(pointer: coarse)").matches) {
    return navigator.share({ url }).catch(() => {}); // the visitor changed their mind
  }
  const popover = document.querySelector(".pswp__shared");
  popover.style.right = `${document.documentElement.clientWidth - button.getBoundingClientRect().right}px`;
  popover.innerHTML = `
    <small>${texts.link}: <span role="status"></span></small>
    <div>
      <a target="_blank"></a>
      <button type="button" title="${texts.copy}" aria-label="${texts.copy}">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 9h11v11H9ZM5 15H4V4h11v1"/></svg>
      </button>
    </div>`;
  const [link, copy, message] = ["a", "button", "span"].map((name) => popover.querySelector(name));
  link.href = url;
  link.textContent = url.replace("https://", "");
  copy.onclick = async () => {
    message.textContent = "";
    await navigator.clipboard.writeText(url);
    message.textContent = `✓ ${texts.copied}`;
  };
  copy.click();
}

function toSlide(photo, index, album) {
  const { placeholder, small, small2x, medium, medium2x, original } = photo.size_variants;
  const large = medium2x ?? medium ?? original; // a small photo only has its original
  const variant = medium2x ? "MEDIUM2X" : medium ? "MEDIUM" : "ORIGINAL";
  return {
    id: photo.id,
    src: large.url,
    width: large.width,
    height: large.height,
    srcset: medium && medium2x ? `${medium.url} ${medium.width}w, ${medium2x.url} ${medium2x.width}w` : undefined,
    // 16 pixels wide, and already in this answer. Lychee 8 cuts off the last bytes of some, so add empty ones (AAAA)
    blurred: placeholder && placeholder.url + (placeholder.url.endsWith("=") ? "" : "AAAA"),
    thumbnail: (small ?? small2x ?? large).url,
    sharpThumbnail: (small2x ?? small ?? large).url,
    alt: photo.description || `${texts.photo} ${index + 1}`,
    page: `${lychee}/gallery/${album}/${photo.id}`,
    download: `${lychee}/api/v2/Zip?photo_ids=${photo.id}&variant=${variant}&from_id=${album}`,
  };
}

/** Lets an image fade in once it is complete, instead of appearing from top to bottom. */
function fadeIn(image) {
  if (image.complete && image.naturalWidth) return;
  image.classList.add("photos-loading");
  for (const event of ["load", "error"]) image.addEventListener(event, () => image.classList.remove("photos-loading"));
}

function thumbnail(photo, index) {
  const link = document.createElement("a");
  link.href = `#${shown}/${photo.id}`;
  link.style.setProperty("--ratio", photo.width / photo.height);
  link.style.setProperty("--delay", `${Math.min(index, 15) * 30}ms`); // one after the other
  if (photo.blurred) link.style.setProperty("--blurred", `url("${photo.blurred}")`);
  link.addEventListener("click", () => (openedHere = true));
  const image = document.createElement("img");
  image.loading = "lazy";
  image.srcset = `${photo.thumbnail} 1x, ${photo.sharpThumbnail} 2x`;
  image.alt = photo.alt;
  fadeIn(image);
  link.append(image);
  photo.element = link; // the viewer grows out of it
  return link;
}

/** An album in the overview, the same as in _includes/gallery.html. */
function toCard({ id, title, parent, count, cover }) {
  const card = document.createElement("li");
  card.dataset.id = id;
  card.dataset.parent = parent ?? "";
  card.innerHTML = `<a><img alt="" loading="lazy"><span><strong></strong> <small></small></span></a>`;
  card.querySelector("img").src = cover;
  fadeIn(card.querySelector("img"));
  card.querySelector("strong").textContent = title;
  card.querySelector("small").textContent = `${count} ${texts.photos}`;
  return card;
}

/** Shows the albums inside the opened one, and its title. */
function arrange() {
  const album = albums.find((candidate) => candidate.dataset.id === shown);
  for (const other of albums) {
    other.hidden = other.dataset.parent !== shown;
    other.querySelector("a").href = `#${other.dataset.id}`;
    if (other.hidden) other.style.animation = ""; // see refresh
  }
  element("photos-albums").hidden = false; // see gallery.html
  element("photos-album").hidden = !album;
  if (!album) return;
  element("photos-title").textContent = album.querySelector("strong").textContent;
  element("photos-back").href = `#${album.dataset.parent}`;
}

/** What a visitor sees of an album in the overview, to compare two of them. */
const describe = (card) =>
  [card.dataset.id, card.dataset.parent, card.querySelector("img").src, ...[...card.querySelectorAll("strong, small")].map((text) => text.textContent)].join("|");

/** The albums may have changed since the page was built. */
async function refresh() {
  try {
    const response = await fetch(`${document.documentElement.dataset.api}/albums`);
    if (!response.ok) throw new Error(`The API answered ${response.status}`);
    const cards = (await response.json()).albums.map(toCard);
    if (cards.map(describe).join() === albums.map(describe).join()) return;
    // Keep the cards that are the same, and do not let them all appear again
    const before = new Map(albums.map((card) => [describe(card), card]));
    if (albums.length) for (const card of [...albums, ...cards]) card.style.animation = "none";
    albums = cards.map((card) => before.get(describe(card)) ?? card);
    element("photos-albums").replaceChildren(...albums);
  } catch (error) {
    console.error(error);
    if (!albums.length) status.textContent = texts.unavailable;
    return;
  }
  arrange();
  show(); // the address may ask for an album that was not there yet, or is gone
}

async function showAlbum(id) {
  shown = id;
  photos = [];
  grid.replaceChildren();
  status.textContent = "";
  arrange();
  if (!id) return;

  element("photos-title").focus({ preventScroll: true });
  if (element("photo-gallery").getBoundingClientRect().top < 0) element("photo-gallery").scrollIntoView();

  status.textContent = texts.loading;
  try {
    const response = await fetch(`${lychee}/api/v2/Embed/${id}`, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`Lychee answered ${response.status}`);
    const found = await response.json();
    if (shown !== id) return; // the visitor is somewhere else by now
    photos = found.photos.filter((photo) => !photo.is_video).map((photo, index) => toSlide(photo, index, id));
    grid.replaceChildren(...photos.map(thumbnail));
    status.textContent = "";
  } catch (error) {
    console.error(error);
    if (shown === id) status.textContent = texts.unavailable;
  }
}

/** Shows what the address asks for. */
async function show() {
  const [wanted, photo] = location.hash.slice(1).split("/");
  const album = albums.some((candidate) => candidate.dataset.id === wanted) ? wanted : "";
  if (!photo) lightbox.pswp?.close();
  if (album !== shown) await showAlbum(album);
  if (!photo || lightbox.pswp || location.hash !== `#${album}/${photo}`) return;
  const index = photos.findIndex((candidate) => candidate.id === photo);
  if (index >= 0) lightbox.loadAndOpen(index, photos);
}

for (const album of albums) fadeIn(album.querySelector("img"));
window.addEventListener("popstate", show); // also after a click on a link to #…
show();
refresh();
