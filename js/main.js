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

  function chipList(items, className) {
    const ul = el("ul", className);
    items.forEach((item) => ul.appendChild(el("li", "chip", item)));
    return ul;
  }

  // Deterministic placeholder art per project (used when no image is set)
  function placeholderArt(project, index) {
    const hues = [45, 8, 28, 0, 52, 16];
    const hue = hues[index % hues.length];
    const art = el("div", "card-art");
    art.style.setProperty("--art-hue", hue);
    art.appendChild(el("span", "card-art-badge", project.badge || "XR"));
    return art;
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
  function buildMediaSlide(m) {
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
      const iframe = document.createElement("iframe");
      iframe.src = `https://www.youtube-nocookie.com/embed/${id}`;
      iframe.title = m.title || "Project video";
      iframe.loading = "lazy";
      iframe.allow = "accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture";
      iframe.allowFullscreen = true;
      slide.appendChild(iframe);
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
    const iframe = slide.querySelector("iframe");
    if (iframe) iframe.src = iframe.src; // reassigning reloads → stops YouTube playback
  }

  // Build the media slideshow for a project. Returns true if anything was added.
  function renderMedia(container, media) {
    container.textContent = "";
    if (!media || !media.length) return false;

    const slides = media.map(buildMediaSlide).filter(Boolean);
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
    const badge = el("span", "modal-badge");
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
      show(media, renderMedia(media, items));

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
      links.appendChild(copyLinkButton(project));

      scroll.scrollTop = 0;
      document.body.classList.add("modal-open");
      backdrop.classList.add("is-open");
      document.addEventListener("keydown", onKey);
      closeBtn.focus();
    }

    function close() {
      if (!current) return;
      current = null;
      backdrop.classList.remove("is-open");
      document.body.classList.remove("modal-open");
      media.textContent = ""; // tear down iframes/videos so audio stops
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
      projectModalApi.open(project, card);
    }
  }

  function copyLinkButton(project) {
    const btn = el("button", "card-link copy-link", "Copy link");
    btn.type = "button";
    btn.setAttribute("aria-live", "polite");
    let timer = null;
    btn.addEventListener("click", async () => {
      let label = "Link copied";
      try {
        await navigator.clipboard.writeText(projectUrl(project));
      } catch {
        label = "Couldn't copy — use the address bar";
      }
      btn.textContent = label;
      clearTimeout(timer);
      timer = setTimeout(() => (btn.textContent = "Copy link"), 2000);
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

  function renderProjectCard(project, index) {
    const card = el("article", "project-card");
    card.id = project.id;

    if (project.image) {
      // Wrap the thumbnail so the badge can overlay it (same as placeholder art).
      const art = el("div", "card-art card-art--image");
      const img = el("img", "card-art-img");
      img.src = project.image;
      img.alt = project.title;
      img.loading = "lazy";
      art.appendChild(img);
      art.appendChild(el("span", "card-art-badge", project.badge || "XR"));
      card.appendChild(art);
    } else {
      card.appendChild(placeholderArt(project, index));
    }

    const body = el("div", "card-body");

    const top = el("div", "card-top");
    top.appendChild(el("h4", "card-title", project.title));
    if (project.timeframe) top.appendChild(el("span", "card-time", project.timeframe));
    body.appendChild(top);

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
        a.addEventListener("click", (e) => e.stopPropagation()); // follow the link, don't open the modal
        linkRow.appendChild(a);
      });
      body.appendChild(linkRow);
    }

    body.appendChild(el("span", "card-more", "View details →"));

    card.appendChild(body);

    // The whole card opens the project's detail modal.
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-haspopup", "dialog");
    card.setAttribute("aria-label", `View details for ${project.title}`);
    card.addEventListener("click", () => openProject(project, card));
    card.addEventListener("keydown", (e) => {
      if (e.target !== card) return; // ignore keys from inner links
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openProject(project, card);
      }
    });

    return card;
  }

  function renderProjects() {
    const container = $("#project-groups");
    let cardIndex = 0;

    CATEGORIES.forEach((category) => {
      const projects = PROJECTS.filter((p) => p.category === category.id);
      if (!projects.length) return; // empty categories simply don't render

      const group = el("section", "project-group");
      group.id = `cat-${category.id}`;

      const head = el("div", "group-head");
      head.appendChild(el("h3", "group-title", category.label));
      if (category.blurb) head.appendChild(el("p", "group-blurb", category.blurb));
      group.appendChild(head);

      const grid = el("div", "project-grid");
      projects.forEach((p) => grid.appendChild(renderProjectCard(p, cardIndex++)));
      group.appendChild(grid);

      container.appendChild(group);
    });

    // category filter pills
    const pills = $("#category-pills");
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
      container.querySelectorAll(".project-group").forEach((group) => {
        group.hidden = id !== "all" && group.id !== `cat-${id}`;
      });
    }
    addPill("all", "All", container.querySelectorAll(".project-card").length);
    CATEGORIES.forEach((category) => {
      const count = PROJECTS.filter((p) => p.category === category.id).length;
      if (count) addPill(category.id, category.label.replace(/ Projects$/, ""), count);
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
      item.appendChild(el("h3", "edu-degree", edu.degree));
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
      item.appendChild(el("h3", "skill-group-title", group.group));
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
    $("#contact-phone").textContent = SITE.contact.phone;
    $("#contact-address").textContent = SITE.contact.address;
  }

  /* ---------- niceties: reveal on scroll + active nav ---------- */

  function setupReveal() {
    const targets = document.querySelectorAll(
      ".project-card, .xp-item, .edu-item, .skill-group, .lang-item, .section-head"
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
     panel: live FPS readout + a duck-count slider. Nothing persists — the
     duck count returns to the default on any reload. */

  function setupSecretMode() {
    const btn = el("button", "secret-btn", "super secret button");
    btn.setAttribute("aria-haspopup", "true");
    document.body.appendChild(btn);

    // panel
    const panel = el("div", "secret-panel");
    panel.appendChild(el("p", "secret-title", "✱ Secret Mode"));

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
    let resetTimer = null;
    let unlocked = false;
    btn.addEventListener("click", () => {
      if (unlocked) {
        setOpen(!panel.classList.contains("is-open"));
        return;
      }
      clicks++;
      clearTimeout(resetTimer);
      resetTimer = setTimeout(() => (clicks = 0), 1500); // too slow? start over
      if (clicks >= 3) {
        unlocked = true;
        btn.textContent = "✱ secret mode";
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
  addEventListener("popstate", syncProjectToHash);
  syncProjectToHash(); // opened from a shared project link?
})();
