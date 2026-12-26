# Karam Alsawaftah — Portfolio

Personal portfolio website for Karam Alsawaftah, XR Developer.
Plain HTML, CSS and JavaScript — no build step, served directly by GitHub Pages.

## Structure

```
index.html      page skeleton (sections only, no content)
css/style.css   theme — colors are CSS variables at the top
js/data.js      ALL site content: projects, experience, education, skills, languages
js/main.js      rendering logic (reads data.js, builds the page)
privacy.html    privacy note linked in the footer
public/         favicon, fonts, images, videos, duck model
lib/three/      Three.js 0.164.1 (MIT), self-hosted
```

## Editing content

Everything lives in `js/data.js`:

- **Add a project** — copy any object in the `PROJECTS` array and edit it.
  Set `category` to `commercial`, `university` or `personal`.
  With an `image: "path/to/screenshot.webp"` it gets a card; without one it is a line under
  "Other projects". `featured: true` makes the card full width. File order is page order.
- **Card preview** — add `preview: "path"` to a project to show a short silent clip
  (or a second picture) while the mouse is over its card. To cut one from a video:
  `ffmpeg -ss 0 -t 7 -i in.mp4 -an -map_metadata -1 -vf "scale=720:-2,fps=30" -crf 27 -pix_fmt yuv420p -movflags +faststart public/Videos/previews/name.mp4`
- **Add a category** — add an entry to `CATEGORIES`; it renders automatically.
  Empty categories are hidden.
- **Link to a project** — add its `id` to the address, e.g. `…/#ARVI`, to open it directly.
- **Images** — export as WebP, about 1400px wide, so the page stays fast.
- **Skills / languages / education / experience / contact** — edit the matching arrays.

`css/style.css` never needs to change for content updates.

## Publishing

Raise the version number before pushing, so browsers fetch the new files instead of mixing
them with saved old ones. This raises `?v=2` to `?v=3`, and so on:

```
perl -pi -e 's/\?v=(\d+)/"?v=".($1+1)/ge' index.html privacy.html
```

## Privacy

The site and this repository are public.

- No phone number, street address or other people's details in `js/data.js`.
- Visiting the site contacts nobody but the host: fonts and Three.js are local,
  and YouTube loads only after pressing play. Keep it that way when adding
  things — or update `privacy.html`.
- Strip photo metadata (GPS!) before adding images. Exporting to WebP usually does.

## Run locally

```
python3 serve.py
```

Then open http://localhost:5500. The plain `python3 -m http.server` can drop files, because
the page asks for many at once.
