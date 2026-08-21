# Making Timeline

A dependency-free HTML/CSS/SVG/Vanilla JS timeline inspired by relationship-style reading guides. It is designed to be generic: tracks can be crafts, skills, disciplines, workstreams, collections or anything else.

## Features

- Multiple coloured tracks with explicit ordering
- Events can belong to one or several tracks
- Configurable event types and SVG node shapes
- Explicit cross-track relationships
- Solid / dotted / dashed relationship styles
- Year, month or exact-day source dates; display can be year-only or month-year
- Events are spread vertically within each year in chronological order
- One chronological label list on the right
- Hover highlighting and tooltips
- Search and track/type filters
- Clickable detail panel with images, metadata and optional external URL
- SVG zoom and pan
- Mobile card view
- SVG and PNG export, plus print / Save as PDF
- Dataset selection via query string, e.g. `?data=data/making.json`

## Files

```text
making-timeline/
├── index.html
├── config.json
├── css/
│   └── styles.css
├── js/
│   └── app.js
├── data/
│   └── making.json
└── images/
```

## Run locally

Because the page loads JSON with `fetch()`, opening `index.html` directly with `file://` is usually blocked by browser security rules.

From the project directory, run any simple static server, for example:

```bash
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## GitHub Pages

Commit the folder contents to a repository, then enable GitHub Pages for the branch/folder containing `index.html`. No build step is required.

## Adding a track

Edit `data/making.json`:

```json
{
  "id": "leatherwork",
  "label": "Leatherwork",
  "color": "#8b5e3c",
  "order": 5
}
```

## Adding an event

Dates may be `YYYY`, `YYYY-MM` or `YYYY-MM-DD`:

```json
{
  "id": "knife-sheath",
  "date": "2026-05-10",
  "tracks": ["leatherwork", "blacksmithing"],
  "primaryTrack": "leatherwork",
  "type": "project",
  "title": "Leather knife sheath",
  "secondary": "Wet-formed vegetable-tanned leather",
  "description": "A fitted sheath made for an earlier forged knife.",
  "url": "https://example.com/project",
  "images": ["images/knife-sheath.jpg"],
  "meta": {
    "Material": "Vegetable-tanned leather",
    "Status": "Complete"
  }
}
```

## Adding a relationship

```json
{
  "from": "basic-leatherwork",
  "to": "knife-sheath",
  "type": "direct"
}
```

Relationships may connect events on any tracks, and a project may have several incoming relationships.

## Configuring event types

Edit `config.json`:

```json
"eventTypes": {
  "project": { "label": "Project", "shape": "circle", "fill": "solid" },
  "skill":   { "label": "Skill",   "shape": "circle", "fill": "outline" },
  "course":  { "label": "Course",  "shape": "square", "fill": "solid" },
  "award":   { "label": "Award",   "shape": "diamond", "fill": "solid" }
}
```

Supported shapes in the starter are `circle`, `square` and `diamond`. Fill can be `solid` or `outline`.

## Configuring relationship types

```json
"connectionTypes": {
  "direct": {
    "label": "Direct progression",
    "style": "solid",
    "width": 2.5
  },
  "supporting": {
    "label": "Supporting skill",
    "style": "dotted",
    "width": 2
  },
  "inspired": {
    "label": "Inspired by",
    "style": "dashed",
    "width": 2
  }
}
```

## Date display

In `config.json`:

```json
"dateDisplay": "month-year"
```

Use `"year"` for year-only labels. Full dates are still used internally for sorting even when only the year is displayed.

## Click behaviour

The starter opens the detail panel on click:

```json
"eventClick": "details"
```

To make a click navigate directly whenever an event has a URL, change it to:

```json
"eventClick": "url"
```

With `details` mode, Ctrl-click / Cmd-click opens the URL directly when one exists.
