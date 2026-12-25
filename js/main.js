/* ============================================================
   RENDERING — reads everything from js/data.js and builds the
   page. You normally never need to edit this file.
   ============================================================ */

(function () {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);

  /* ---------- small helpers ---------- */

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  // The red star is drawn in CSS: as a character it looks different per browser.
  function starred(node) {
    const star = el("i", "star");
    star.setAttribute("aria-hidden", "true");
    node.prepend(star, " ");
    return node;
  }

  function chipList(items, className) {
    const ul = el("ul", className);
    items.forEach((item) => ul.appendChild(el("li", "chip", item)));
    return ul;
  }

  /* ---------- project detail modal ---------- */

  // Pull the 11-char video id out of any common YouTube URL (or accept a bare id).
  function youtubeId(input) {
    if (!input) return "";
    if (/^[\w-]{11}$/.test(input)) return input;
    const m = String(input).match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/)([\w-]{11})/);
    return m ? m[1] : "";
  }

  // Build one media slide (image / youtube / video). Returns the node or null.
  function buildMediaSlide(m, project) {
    if (m.type === "image") {
      const slide = el("div", "carousel-slide carousel-slide--image");
      const img = el("img");
      img.src = m.src;
      img.alt = m.alt || "";
      img.loading = "lazy";
      slide.appendChild(img);
      return slide;
    }
    if (m.type === "youtube") {
      const id = youtubeId(m.id || m.url);
      if (!id) return null;
      const slide = el("div", "carousel-slide carousel-slide--embed");
      const title = m.title || "Project video";

      // Nothing is requested from YouTube until the visitor presses play.
      const play = el("button", "video-gate");
      play.type = "button";
      play.setAttribute("aria-label", `Play video: ${title} (loads from YouTube)`);
      const poster = m.poster || project.image;
      if (poster) {
        const img = el("img");
        img.src = poster;
        img.alt = "";
        play.appendChild(img);
      }
      play.append(
        el("span", "video-gate-icon", "▶"),
        el("span", "video-gate-title", title),
        el("span", "video-gate-note", "Loads from YouTube")
      );
      play.addEventListener("click", () => {
        const iframe = document.createElement("iframe");
        iframe.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1`;
        iframe.title = title;
        iframe.allow = "autoplay; encrypted-media; gyroscope; picture-in-picture";
        iframe.allowFullscreen = true;
        slide.replaceChildren(iframe);
        iframe.focus();
      });
      slide.showGate = () => slide.replaceChildren(play);
      slide.showGate();
      return slide;
    }
    if (m.type === "video") {
      const slide = el("div", "carousel-slide carousel-slide--embed");
      const video = document.createElement("video");
      video.src = m.src;
      video.controls = true;
      video.preload = "metadata";
      video.playsInline = true; // iOS: play in the slide, don't hijack fullscreen
      if (m.poster) video.poster = m.poster;
      slide.appendChild(video);
      return slide;
    }
    return null;
  }

  // Stop any playback on a slide (so leaving it silences audio).
  function stopSlide(slide) {
    if (!slide) return;
    const video = slide.querySelector("video");
    if (video) video.pause();
    if (slide.showGate) slide.showGate(); // removes the YouTube player
  }

  // Build the media slideshow for a project. Returns true if anything was added.
  function renderMedia(container, media, project) {
    container.textContent = "";
    if (!media || !media.length) return false;

    const slides = media.map((m) => buildMediaSlide(m, project)).filter(Boolean);
    if (!slides.length) return false;

    const carousel = el("div", "carousel");
    const viewport = el("div", "carousel-viewport");
    const track = el("div", "carousel-track");
    slides.forEach((s) => track.appendChild(s));
    viewport.appendChild(track);
    carousel.appendChild(viewport);

    // Single item needs no navigation.
    if (slides.length > 1) {
      carousel.tabIndex = 0;
      carousel.setAttribute("role", "group");
      carousel.setAttribute("aria-roledescription", "carousel");
      carousel.setAttribute("aria-label", "Project media");

      const prev = el("button", "carousel-arrow carousel-prev");
      prev.setAttribute("aria-label", "Previous image");
      prev.textContent = "‹";
      const next = el("button", "carousel-arrow carousel-next");
      next.setAttribute("aria-label", "Next image");
      next.textContent = "›";

      const dots = el("div", "carousel-dots");
      const dotBtns = slides.map((_, i) => {
        const d = el("button", "carousel-dot");
        d.setAttribute("aria-label", `Go to item ${i + 1} of ${slides.length}`);
        dots.appendChild(d);
        return d;
      });

      let index = 0;
      function go(target, stopCurrent) {
        const n = slides.length;
        const ni = ((target % n) + n) % n; // wrap around
        if (stopCurrent !== false && ni !== index) stopSlide(slides[index]);
        index = ni;
        track.style.transform = `translateX(-${index * 100}%)`;
        dotBtns.forEach((d, di) => {
          const on = di === index;
          d.classList.toggle("is-active", on);
          d.setAttribute("aria-current", on ? "true" : "false");
        });
      }

      prev.addEventListener("click", () => go(index - 1));
      next.addEventListener("click", () => go(index + 1));
      dotBtns.forEach((d, i) => d.addEventListener("click", () => go(i)));
      carousel.addEventListener("keydown", (e) => {
        if (e.key === "ArrowLeft") { e.preventDefault(); go(index - 1); }
        else if (e.key === "ArrowRight") { e.preventDefault(); go(index + 1); }
      });

      // touch swipe — CSS touch-action: pan-y keeps vertical page scroll native
      let swipeX = null;
      let swipeY = null;
      viewport.addEventListener("pointerdown", (e) => {
        swipeX = e.clientX;
        swipeY = e.clientY;
      });
      viewport.addEventListener("pointerup", (e) => {
        if (swipeX === null) return;
        const dx = e.clientX - swipeX;
        const dy = e.clientY - swipeY;
        swipeX = swipeY = null;
        if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) {
          go(index + (dx < 0 ? 1 : -1));
        }
      });
      viewport.addEventListener("pointercancel", () => {
        swipeX = swipeY = null;
      });

      carousel.append(prev, next, dots);
      go(0, false);
    }

    container.appendChild(carousel);
    return true;
  }

  // Create the single reusable modal once; returns { open, close }.
  function buildProjectModal() {
    const backdrop = el("div", "modal-backdrop");
    const modal = el("div", "modal");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "project-modal-title");

    const closeBtn = el("button", "modal-close");
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.textContent = "×"; // ×

    const scroll = el("div", "modal-scroll");
    const head = el("div", "modal-head");
    const badge = el("span", "badge modal-badge");
    const title = el("h3", "modal-title");
    title.id = "project-modal-title";
    const role = el("p", "modal-role");
    const time = el("span", "modal-time");
    head.append(badge, title, role, time);

    const summary = el("p", "modal-summary");
    const highlights = el("ul", "modal-highlights");
    const tech = el("div", "modal-tech");
    const media = el("div", "modal-media");
    const links = el("div", "modal-links");

    const body = el("div", "modal-body");
    body.append(media, summary, highlights, tech, links); // media first — it's the best part
    scroll.append(head, body);
    modal.append(closeBtn, scroll);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    let lastFocused = null;
    let current = null; // project on screen, or null when closed

    function show(node, on) {
      node.style.display = on ? "" : "none";
    }

    function onKey(e) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeProject();
      } else if (e.key === "Tab") {
        const focusable = [...modal.querySelectorAll('a[href], button, iframe, video, [tabindex]:not([tabindex="-1"])')]
          .filter((n) => n.offsetParent !== null);
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    /* The popup grows out of its card and shrinks back into it. Returns the
       running animation, or null when it can't (card filtered out, reduced
       motion) — then the plain CSS fade is all there is. */
    let growth = null;
    function animateFromCard(project, opening) {
      if (growth) growth.cancel();
      growth = null;
      const card = document.getElementById(project.id);
      const r = card && card.getBoundingClientRect();
      if (!r || !r.width || matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
      if (r.bottom < 0 || r.top > innerHeight) return null;

      // offset* ignores transforms, so this is the popup's resting place
      const w = modal.offsetWidth;
      const h = modal.offsetHeight;
      const dx = r.left + r.width / 2 - (modal.offsetLeft + w / 2);
      const dy = r.top + r.height / 2 - (modal.offsetTop + h / 2);
      const atCard = {
        transform: `translate(${dx}px, ${dy}px) scale(${r.width / w}, ${r.height / h})`,
        opacity: 0,
      };
      const atRest = { transform: "none", opacity: 1 };
      growth = modal.animate(
        opening ? [atCard, { opacity: 1, offset: 0.35 }, atRest] : [atRest, atCard],
        opening
          ? { duration: 380, easing: "cubic-bezier(0.2, 0.9, 0.25, 1)" }
          : { duration: 240, easing: "ease-in" }
      );
      return growth;
    }

    function open(project, trigger) {
      if (!current) lastFocused = trigger || document.activeElement;
      current = project;

      badge.textContent = project.badge || "";
      show(badge, !!project.badge);
      title.textContent = project.title;
      role.textContent = project.role || "";
      show(role, !!project.role);
      time.textContent = project.timeframe || "";
      show(time, !!project.timeframe);
      summary.textContent = project.summary || "";

      highlights.textContent = "";
      if (project.highlights && project.highlights.length) {
        project.highlights.forEach((h) => highlights.appendChild(el("li", null, h)));
      }
      show(highlights, !!(project.highlights && project.highlights.length));

      tech.textContent = "";
      if (project.tech && project.tech.length) tech.appendChild(chipList(project.tech, "chip-list"));
      show(tech, !!(project.tech && project.tech.length));

      const items =
        project.media && project.media.length
          ? project.media
          : project.image
            ? [{ type: "image", src: project.image, alt: project.title }]
            : [];
      show(media, renderMedia(media, items, project));

      links.textContent = "";
      if (project.links && project.links.length) {
        project.links.forEach((link) => {
          const a = el("a", "card-link", link.label);
          a.href = link.url;
          a.target = "_blank";
          a.rel = "noreferrer noopener";
          links.appendChild(a);
        });
      }
      links.appendChild(
        copyButton({ className: "card-link copy-link", label: "Copy link", text: projectUrl(project) })
      );

      scroll.scrollTop = 0;
      document.body.classList.add("modal-open");
      backdrop.classList.add("is-open");
      document.addEventListener("keydown", onKey);
      animateFromCard(project, true);
      closeBtn.focus({ preventScroll: true });
    }

    function close() {
      if (!current) return;
      const project = current;
      current = null;
      backdrop.classList.remove("is-open");
      document.body.classList.remove("modal-open");
      // silence players right away, but keep their frames until the popup has
      // shrunk — otherwise its height would jump mid-animation
      media.querySelectorAll("iframe, video").forEach((player) => {
        if (player.pause) player.pause();
        else player.remove();
      });
      const shrink = animateFromCard(project, false);
      if (shrink) {
        shrink.onfinish = () => {
          if (!current) media.textContent = "";
        };
      } else {
        media.textContent = "";
      }
      document.removeEventListener("keydown", onKey);
      const returnTo = lastFocused;
      lastFocused = null;
      if (returnTo && typeof returnTo.focus === "function") returnTo.focus({ preventScroll: true });
    }

    closeBtn.addEventListener("click", closeProject);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeProject();
    });

    return { open, close, current: () => current };
  }

  let projectModalApi = null;

  /* ---------- project links (#project-id) ----------
     The URL hash is what decides which popup is open, so every project can be
     shared directly and the browser's Back button closes the popup. */

  function projectFromHash() {
    let id = location.hash.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      return null; // malformed hash
    }
    id = id.toLowerCase();
    return (id && PROJECTS.find((p) => p.id.toLowerCase() === id)) || null;
  }

  function projectUrl(project) {
    return `${location.href.split("#")[0]}#${encodeURIComponent(project.id)}`;
  }

  function openProject(project, trigger) {
    // the state flag tells closeProject there is a page entry to go back to
    history.pushState({ fromPage: true }, "", projectUrl(project));
    projectModalApi.open(project, trigger);
  }

  function closeProject() {
    if (history.state && history.state.fromPage) {
      history.back(); // popstate → syncProjectToHash closes the popup
    } else {
      // opened straight from a shared link: stay on the site, drop the hash
      history.replaceState(null, "", location.pathname + location.search);
      projectModalApi.close();
    }
  }

  function syncProjectToHash() {
    const project = projectFromHash();
    if (!project) {
      projectModalApi.close();
    } else if (projectModalApi.current() !== project) {
      const card = document.getElementById(project.id);
      card.scrollIntoView({ block: "center", behavior: "instant" }); // land on it after closing
      projectModalApi.open(project, $(".project-link", card));
    }
  }

  // A button that copies `text` and says so on its own label for two seconds.
  function copyButton({ className, label, text }) {
    const btn = el("button", className, label);
    btn.type = "button";
    btn.setAttribute("aria-live", "polite");
    let timer = null;
    btn.addEventListener("click", async () => {
      let copied = true;
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        copied = false; // permission denied, or not a secure page
      }
      btn.textContent = copied ? "Copied ✓" : "Couldn't copy";
      btn.classList.toggle("is-copied", copied);
      clearTimeout(timer);
      timer = setTimeout(() => {
        btn.textContent = label;
        btn.classList.remove("is-copied");
      }, 2000);
    });
    return btn;
  }

  /* ---------- hero + header ---------- */

  function renderHero() {
    $("#hero-name").textContent = SITE.name;
    $("#hero-role").textContent = SITE.role;
    $("#hero-tagline").textContent = SITE.tagline;
    $("#hero-location").textContent = SITE.location;
    $("#about-summary").textContent = SITE.summary;
    $("#brand-name").textContent = SITE.name;
    $("#footer-name").textContent = `© ${new Date().getFullYear()} ${SITE.name}`;

    const linksWrap = $("#hero-links");
    SITE.links.forEach((link) => {
      const a = el("a", "btn btn-ghost", link.label);
      a.href = link.url;
      if (!link.url.startsWith("mailto:")) {
        a.target = "_blank";
        a.rel = "noreferrer noopener";
      }
      linksWrap.appendChild(a);
    });

    // Portrait beside the name (only when data.js provides one)
    if (SITE.portrait) {
      const inner = $(".hero-inner");
      const wrap = el("div", "hero-portrait");
      const img = el("img");
      img.src = SITE.portrait;
      img.alt = `Portrait of ${SITE.name}`;
      img.addEventListener("error", () => wrap.remove()); // missing file → clean fallback
      wrap.appendChild(img);
      inner.appendChild(wrap);
      inner.classList.add("hero-inner--portrait");
    }
  }

  /* ---------- projects ---------- */

  // Subtle tilt, dipping under the cursor (styled in style.css, "CARD TILT").
  // Each value follows its target on a critically damped spring: speed never
  // jumps, so entering, moving, leaving and re-entering all blend together.
  function setupCardTilt(card) {
    const MAX_TILT = 4; // degrees at the card's edge
    const LIFT = -4; // px
    const SPEED = 9; // spring stiffness — lower is softer and slower

    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const springs = {
      "--tilt-x": { unit: "deg", value: 0, velocity: 0, target: 0 },
      "--tilt-y": { unit: "deg", value: 0, velocity: 0, target: 0 },
      "--lift": { unit: "px", value: 0, velocity: 0, target: 0 },
    };
    const all = Object.entries(springs);
    let pointer = null; // last mouse position while over the card
    let running = false;
    let last = 0;

    function aim() {
      // Measure where the card rests, not where it's tilted to — otherwise its
      // edge could move out from under the cursor and make it flicker.
      const grid = card.parentElement.getBoundingClientRect();
      const left = grid.left + card.offsetLeft - card.parentElement.offsetLeft;
      const top = grid.top + card.offsetTop - card.parentElement.offsetTop;
      const x = pointer ? (pointer.x - left) / card.offsetWidth - 0.5 : 1; // -0.5 … 0.5
      const y = pointer ? (pointer.y - top) / card.offsetHeight - 0.5 : 1;
      const over =
        Math.abs(x) <= 0.5 && Math.abs(y) <= 0.5 && !document.body.classList.contains("modal-open");
      if (!over) pointer = null;
      const max = MAX_TILT * Math.min(1, 500 / card.offsetWidth); // a wide card swings further per degree
      springs["--tilt-x"].target = over ? -y * 2 * max : 0;
      springs["--tilt-y"].target = over ? x * 2 * max : 0;
      springs["--lift"].target = over ? LIFT : 0;
    }

    function step(now) {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      aim();
      let moving = false;
      all.forEach(([name, s]) => {
        // exact solution of a critically damped spring, stable at any frame rate
        const offset = s.value - s.target;
        const pull = (s.velocity + SPEED * offset) * dt;
        const decay = Math.exp(-SPEED * dt);
        s.value = s.target + (offset + pull) * decay;
        s.velocity = (s.velocity - SPEED * pull) * decay;
        if (Math.abs(s.value - s.target) > 0.005 || Math.abs(s.velocity) > 0.02) moving = true;
        card.style.setProperty(name, s.value.toFixed(3) + s.unit);
      });
      if (pointer || moving) {
        requestAnimationFrame(step);
      } else {
        running = false;
        card.classList.remove("is-tilting");
        all.forEach(([name, s]) => {
          s.value = s.velocity = 0;
          card.style.removeProperty(name);
        });
      }
    }

    card.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse" || calm.matches) return;
      if (!running && getComputedStyle(card).opacity !== "1") return; // still fading in
      pointer = { x: e.clientX, y: e.clientY };
      if (running) return;
      running = true;
      card.classList.add("is-tilting");
      last = performance.now();
      requestAnimationFrame(step);
    });
    // the strip a lifted card has just vacated is still "over" it, so follow
    // the mouse past the card's edge; aim() decides when it has really left
    function follow(e) {
      if (pointer) pointer = { x: e.clientX, y: e.clientY };
      else document.removeEventListener("pointermove", follow);
    }
    card.addEventListener("pointerleave", (e) => {
      if (!running) return;
      if (pointer) pointer = { x: e.clientX, y: e.clientY };
      document.addEventListener("pointermove", follow);
    });
    document.documentElement.addEventListener("pointerleave", () => (pointer = null));
  }

  /* While the mouse rests on a card (or the keyboard focuses it), its picture
     fades into `project.preview`: a silent looping clip or a second picture.
     Nothing is downloaded until then, and it only fades in once it can show. */
  function setupCardPreview(card, art, src) {
    const HOVER_DELAY = 140; // ms — skips cards the mouse is only passing over
    const FADE = 350; // ms — matches .card-preview in the CSS
    const isVideo = /\.(mp4|webm)$/i.test(src);
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    let media = null;
    let active = false;
    let timer = 0;

    function create() {
      media = el(isVideo ? "video" : "img", "card-preview");
      media.setAttribute("aria-hidden", "true");
      if (isVideo) {
        media.muted = true;
        media.loop = true;
        media.playsInline = true;
      } else {
        media.alt = "";
      }
      media.src = src;
      art.appendChild(media);
    }

    async function show() {
      if (!media) create();
      try {
        await (isVideo ? media.play() : media.decode());
      } catch {
        return; // left before it loaded, or it can't load: keep the picture
      }
      if (!active) return;
      media.getBoundingClientRect(); // settle the hidden state, or the first fade is skipped
      media.classList.add("is-showing");
    }

    function start() {
      if (active || calm.matches) return;
      active = true;
      clearTimeout(timer);
      timer = setTimeout(show, HOVER_DELAY);
    }

    function stop() {
      if (!active) return;
      active = false;
      clearTimeout(timer);
      if (!media) return;
      media.classList.remove("is-showing");
      if (isVideo) {
        timer = setTimeout(() => {
          media.pause();
          media.currentTime = 0; // the next hover starts from the beginning
        }, FADE);
      }
    }

    card.addEventListener("pointerenter", (e) => {
      if (e.pointerType === "mouse") start();
    });
    card.addEventListener("pointerleave", stop);
    card.addEventListener("focusin", (e) => {
      if (e.target.matches(".project-link:focus-visible")) start();
    });
    card.addEventListener("focusout", stop);
    card.addEventListener("click", stop); // the popup takes over
  }

  /* A project's title is a real link to its popup. CSS stretches it over the
     whole card, so the card is clickable everywhere, while screen readers and
     the keyboard meet one plain link — with any other links beside it, not
     inside it. Ctrl/Cmd-click opens the project in a new tab. */
  function projectTitle(project, className) {
    const heading = el("h3", className);
    const link = el("a", "project-link", project.title);
    link.href = `#${encodeURIComponent(project.id)}`;
    link.setAttribute("aria-haspopup", "dialog");
    link.addEventListener("click", (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      openProject(project, link);
    });
    heading.appendChild(link);
    return heading;
  }

  function categoryOf(project) {
    return CATEGORIES.find((c) => c.id === project.category);
  }

  function renderProjectCard(project) {
    const card = el("article", "project-card");
    card.id = project.id;

    const art = el("div", "card-art");
    const img = el("img", "card-art-img");
    img.src = project.image;
    img.alt = ""; // the title right below says the same
    img.loading = "lazy";
    if (project.imageFocus) art.style.setProperty("--focus", project.imageFocus);
    art.appendChild(img);
    art.appendChild(el("span", "badge card-art-badge", project.badge || "XR"));
    card.appendChild(art);
    if (project.preview) setupCardPreview(card, art, project.preview);

    const body = el("div", "card-body");
    const meta = [categoryOf(project).short, project.timeframe].filter(Boolean).join(" · ");
    body.appendChild(el("p", "card-meta", meta));
    body.appendChild(projectTitle(project, "card-title"));
    if (project.role) body.appendChild(el("p", "card-role", project.role));
    // Card shows a clamped teaser only; the full summary + highlights live in the modal.
    body.appendChild(el("p", "card-summary", project.summary));

    if (project.tech && project.tech.length) {
      body.appendChild(chipList(project.tech, "chip-list"));
    }

    if (project.links && project.links.length) {
      const linkRow = el("div", "card-links");
      project.links.forEach((link) => {
        const a = el("a", "card-link", link.label);
        a.href = link.url;
        a.target = "_blank";
        a.rel = "noreferrer noopener";
        linkRow.appendChild(a);
      });
      body.appendChild(linkRow);
    }

    const more = el("span", "card-more", "View details →");
    more.setAttribute("aria-hidden", "true"); // a visual hint; the title is the link
    body.appendChild(more);

    card.appendChild(body);
    setupCardTilt(card);
    return card;
  }

  // One line in the "Other projects" list, for projects without a picture.
  function renderProjectRow(project) {
    const row = el("li", "project-row");
    row.id = project.id;
    const text = el("div", "row-text");
    text.appendChild(projectTitle(project, "row-title"));
    const meta = [categoryOf(project).short, project.role].filter(Boolean).join(" · ");
    text.appendChild(el("p", "row-meta", meta));
    row.appendChild(text);
    if (project.badge) row.appendChild(el("span", "badge", project.badge));
    const arrow = el("span", "row-arrow", "→");
    arrow.setAttribute("aria-hidden", "true");
    row.appendChild(arrow);
    return row;
  }

  function renderProjects() {
    const grid = $("#project-grid");
    const list = $("#project-list");
    const entries = PROJECTS.map((project) => {
      const node = project.image ? renderProjectCard(project) : renderProjectRow(project);
      (project.image ? grid : list).appendChild(node);
      return { project, node };
    });

    // category filter pills
    const pills = $("#category-pills");
    const blurb = $("#category-blurb");
    const buttons = [];
    function addPill(id, label, count) {
      const btn = el("button", "pill", label);
      btn.type = "button";
      btn.appendChild(el("span", "pill-count", String(count)));
      btn.addEventListener("click", () => select(id));
      buttons.push({ id, btn });
      pills.appendChild(btn);
    }
    function select(id) {
      buttons.forEach((b) => b.btn.setAttribute("aria-pressed", String(b.id === id)));
      entries.forEach((e) => (e.node.hidden = id !== "all" && e.project.category !== id));

      // two cards per row; an odd one out at the end takes the full width
      const cards = entries.filter((e) => e.project.image && !e.node.hidden);
      const halves = cards.filter((e) => !e.project.featured);
      cards.forEach((e) => {
        const alone = halves.length % 2 === 1 && e === halves[halves.length - 1];
        e.node.classList.toggle("is-wide", !!e.project.featured || alone);
      });
      $("#other-projects").hidden = !entries.some((e) => !e.project.image && !e.node.hidden);

      const category = CATEGORIES.find((c) => c.id === id);
      blurb.textContent = category ? category.blurb : "";
    }
    addPill("all", "All", PROJECTS.length);
    CATEGORIES.forEach((category) => {
      const count = PROJECTS.filter((p) => p.category === category.id).length;
      if (count) addPill(category.id, category.short, count);
    });
    select("all");
  }

  /* ---------- experience ---------- */

  function renderExperience() {
    const wrap = $("#experience-list");
    EXPERIENCE.forEach((job) => {
      const item = el("article", "xp-item");

      const head = el("div", "xp-head");
      const title = el("h3", "xp-role", job.role);
      const at = el("span", "xp-company");
      at.append(" · ");
      if (job.url) {
        const a = el("a", null, job.company);
        a.href = job.url;
        a.target = "_blank";
        a.rel = "noreferrer noopener";
        at.appendChild(a);
      } else {
        at.append(job.company);
      }
      title.appendChild(at);
      head.appendChild(title);
      head.appendChild(el("span", "xp-period", job.period));
      item.appendChild(head);

      if (job.description) item.appendChild(el("p", "xp-desc", job.description));

      if (job.points && job.points.length) {
        const ul = el("ul", "xp-points");
        job.points.forEach((p) => ul.appendChild(el("li", null, p)));
        item.appendChild(ul);
      }

      wrap.appendChild(item);
    });
  }

  /* ---------- education / skills / languages ---------- */

  function renderEducation() {
    const wrap = $("#education-list");
    EDUCATION.forEach((edu) => {
      const item = el("div", "edu-item");
      item.appendChild(el("h4", "edu-degree", edu.degree));
      if (edu.field) item.appendChild(el("p", "edu-field", edu.field));
      const meta = el("p", "edu-meta");
      meta.textContent = `${edu.school} · ${edu.period}`;
      item.appendChild(meta);
      wrap.appendChild(item);
    });
  }

  function renderSkills() {
    const wrap = $("#skills-list");
    SKILLS.forEach((group) => {
      const item = el("div", "skill-group");
      item.appendChild(el("h4", "skill-group-title", group.group));
      item.appendChild(chipList(group.items, "chip-list"));
      wrap.appendChild(item);
    });
  }

  function renderLanguages() {
    const wrap = $("#languages-list");
    LANGUAGES.forEach((lang) => {
      const item = el("div", "lang-item");
      const head = el("div", "lang-head");
      head.appendChild(el("span", "lang-name", lang.name));
      head.appendChild(el("span", "lang-level", lang.level));
      item.appendChild(head);
      if (lang.detail) item.appendChild(el("p", "lang-detail", lang.detail));
      wrap.appendChild(item);
    });
  }

  /* ---------- contact ---------- */

  function renderContact() {
    const email = $("#contact-email");
    email.textContent = SITE.contact.email;
    email.href = `mailto:${SITE.contact.email}`;
    $("#contact-location").textContent = SITE.location;
    $("#contact-cta").href = `mailto:${SITE.contact.email}`;
    $("#contact-actions").appendChild(
      copyButton({ className: "btn btn-ghost", label: "Copy email", text: SITE.contact.email })
    );
  }

  /* ---------- niceties: reveal on scroll + active nav ---------- */

  function setupReveal() {
    const targets = document.querySelectorAll(
      ".project-card, .project-row, .xp-item, .edu-item, .skill-group, .lang-item, .section-head"
    );
    targets.forEach((t) => t.classList.add("reveal"));

    if (!("IntersectionObserver" in window)) {
      targets.forEach((t) => t.classList.add("is-visible"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1 }
    );
    targets.forEach((t) => io.observe(t));
  }

  function setupNavToggle() {
    const toggle = $("#nav-toggle");
    const nav = $("#site-nav");
    toggle.addEventListener("click", () => {
      const open = nav.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", String(open));
    });
    nav.addEventListener("click", (e) => {
      if (e.target.tagName === "A") {
        nav.classList.remove("is-open");
        toggle.setAttribute("aria-expanded", "false");
      }
    });
  }

  // Highlight the menu entry of the section currently being read.
  function setupActiveNav() {
    const entries = [...document.querySelectorAll('#site-nav a[href^="#"]')]
      .map((link) => ({ link, section: $(link.getAttribute("href")) }))
      .filter((e) => e.section);

    let queued = false;
    function update() {
      queued = false;
      const line = innerHeight * 0.4;
      let active = null;
      entries.forEach((e) => {
        if (e.section.getBoundingClientRect().top <= line) active = e;
      });
      // the last section is too short to reach the line on tall screens
      const atBottom = scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 4;
      if (atBottom) active = entries[entries.length - 1];
      entries.forEach((e) => {
        if (e === active) e.link.setAttribute("aria-current", "true");
        else e.link.removeAttribute("aria-current");
      });
    }
    function queue() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    }
    addEventListener("scroll", queue, { passive: true });
    addEventListener("resize", queue);
    update();
  }

  /* ---------- super secret mode ----------
     A tiny button in the bottom corner. Click it three times to open a dev
     panel. It never says so, it shows it: three empty dots fill up press by
     press, the button and the ducks react harder each time, and the dots drain
     again if you stop. The panel: live FPS readout + a duck-count slider. Nothing persists — the
     duck count returns to the default on any reload. */

  function setupSecretMode() {
    const PRESSES = 3;
    const btn = el("button", "secret-btn");
    const label = el("span", null, "super secret button");
    const dots = el("span", "secret-dots");
    dots.setAttribute("aria-hidden", "true");
    for (let i = 0; i < PRESSES; i++) dots.appendChild(el("i", "secret-dot"));
    btn.append(label, dots);
    btn.setAttribute("aria-haspopup", "true");
    document.body.appendChild(btn);

    // panel
    const panel = el("div", "secret-panel");
    panel.appendChild(starred(el("p", "secret-title", "Secret Mode")));

    const fpsRow = el("div", "secret-row");
    fpsRow.appendChild(el("span", "secret-label", "FPS"));
    const fpsVal = el("span", "secret-value", "—");
    fpsRow.appendChild(fpsVal);
    panel.appendChild(fpsRow);

    const duckRow = el("div", "secret-row");
    duckRow.appendChild(el("span", "secret-label", "Ducks"));
    const duckVal = el("span", "secret-value", "—");
    duckRow.appendChild(duckVal);
    panel.appendChild(duckRow);

    const slider = document.createElement("input");
    slider.type = "range";
    slider.className = "secret-slider";
    slider.min = "1";
    slider.max = "200";
    slider.step = "1";
    slider.setAttribute("aria-label", "Number of ducks");
    panel.appendChild(slider);

    panel.appendChild(el("p", "secret-note", "duck count resets on reload"));
    document.body.appendChild(panel);

    // live FPS meter — runs only while the panel is open
    let rafId = null;
    let frames = 0;
    let lastStamp = 0;
    function fpsLoop(now) {
      frames++;
      if (now - lastStamp >= 500) {
        fpsVal.textContent = Math.round((frames * 1000) / (now - lastStamp));
        frames = 0;
        lastStamp = now;
      }
      rafId = requestAnimationFrame(fpsLoop);
    }

    function syncDucks() {
      const api = window.__bg3d; // set by background3d.js (absent if WebGL is off)
      if (api && api.ducks) {
        slider.disabled = false;
        slider.value = String(api.ducks.length);
        duckVal.textContent = String(api.ducks.length);
      } else {
        slider.disabled = true;
        duckVal.textContent = "3D off";
      }
    }

    function setOpen(open) {
      panel.classList.toggle("is-open", open);
      if (open) {
        syncDucks();
        frames = 0;
        lastStamp = performance.now();
        fpsVal.textContent = "—";
        rafId = requestAnimationFrame(fpsLoop);
      } else if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    slider.addEventListener("input", () => {
      const api = window.__bg3d;
      if (!api || !api.setDuckCount) return;
      duckVal.textContent = String(api.setDuckCount(Number(slider.value)));
    });

    // three clicks unlock; after that the button just toggles the panel
    let clicks = 0;
    let drainTimer = null;
    let unlocked = false;

    function showProgress() {
      [...dots.children].forEach((dot, i) => dot.classList.toggle("is-lit", i < clicks));
    }

    // too slow? the dots go out again one at a time
    function drain() {
      clicks--;
      showProgress();
      if (clicks > 0) drainTimer = setTimeout(drain, 350);
    }

    // 0 … 1: how hard the button shakes and how many ducks jump
    function react(strength) {
      btn.style.setProperty("--shake", `${1 + strength * 4}px`);
      btn.classList.remove("is-hit");
      void btn.offsetWidth; // restart the animation on every press
      btn.classList.add("is-hit");

      const api = window.__bg3d; // absent if WebGL is off
      if (!api || !api.pokeDuck) return;
      const flock = [...api.ducks].sort(() => Math.random() - 0.5);
      flock.slice(0, Math.ceil(24 * strength ** 2)).forEach((duck) => api.pokeDuck(duck));
    }

    btn.addEventListener("click", () => {
      if (unlocked) {
        setOpen(!panel.classList.contains("is-open"));
        return;
      }
      clicks++;
      clearTimeout(drainTimer);
      showProgress();
      react(clicks / PRESSES);
      if (clicks < PRESSES) {
        drainTimer = setTimeout(drain, 2000);
      } else {
        unlocked = true;
        btn.classList.add("is-unlocked");
        label.textContent = "secret mode";
        starred(label);
        setOpen(true);
      }
    });
  }

  /* ---------- boot ---------- */

  projectModalApi = buildProjectModal(); // must exist before cards are wired
  setupSecretMode();
  renderHero();
  renderProjects();
  renderExperience();
  renderEducation();
  renderSkills();
  renderLanguages();
  renderContact();
  setupReveal();
  setupNavToggle();
  setupActiveNav();
  // iOS Safari only applies :active styles when a touch listener exists
  document.addEventListener("touchstart", () => {}, { passive: true });
  addEventListener("popstate", syncProjectToHash);
  syncProjectToHash(); // opened from a shared project link?
})();
