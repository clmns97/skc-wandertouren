# SKC Wandertouren

A web app that shows the tours of the 1. Ski- und Kanuclub Kaiserslautern, in German: an overview of all
tours on a map, and a page for each tour with walking time, ascent and descent,
an elevation profile, steepness colours, 3D terrain and a GPX download.

## Usage

```sh
npm install
npm run dev      # development server
npm test         # unit tests
npm run build    # type check and production build in dist/
```

## Adding a tour

1. Import the GPX file from wherever you saved it. Do not copy it into `data/`
   yourself, because recordings contain exact dates and times:

   ```sh
   npm run import -- ~/Downloads/tour.gpx
   npm run import -- ~/Downloads/planned-tour.gpx --geplant
   ```

   This writes a copy with nothing but the track to `data/` and adds the tour to
   `data/touren.json`, with its walking time. Use `--geplant` for tours exported
   from the Komoot planner, whose times are only estimates.
   Without any times in the file, the site estimates the walking time itself.

   A file with several tracks, as exported from Garmin Explore, becomes one tour for
   each track: `file-1`, `file-2` and so on. To update them, export the same tracks
   in the same order.

2. Fill in `titel`, `beschreibung` and `schwierigkeit` (`leicht`, `mittel` or
   `schwer`) in `data/touren.json`. The list there also sets the order of the
   tours on the site.

3. Look up its types of ways and trail marks in OpenStreetMap and make its small map for the
   overview, which needs Google Chrome:

   ```sh
   npm run enrich
   ```

Importing a file again updates the track and keeps the texts. The build fails if a
GPX file in `data/` contains times or is missing from the list.

Tours are sorted into categories by themselves: a start within 300 m of the club's
hut makes it "Ab der Hütte", anything else "Mit Anfahrt". Each category has its own
address to link to, such as `/#/ab-der-huette`.

## Variants

Similar tours can share one card in the overview. Give them the same `gruppe`, which
becomes the title of the card, and a `variante` each:

```json
"gruppe": "Wormsa",
"variante": "über Schiessroth"
```

The tour page then has buttons to switch between them, and the map shows the others
dashed. The first one in the list comes first.

## Places

`data/orte.json` lists the hut, summits, passes, places to eat, huts, viewpoints and
car parks. `typ` is `skc-huette`, `gipfel`, `pass`, `einkehr`, `huette`, `aussicht`,
`see`, `wasserfall` or `parkplatz`; `hoehe`, `beschreibung` and `link` are optional. A tour lists every
place within 75 m of its track by itself (lakes: 250 m), and the nearest car park within 500 m of
its start or end. The first entries were taken from OpenStreetMap (ODbL).

## Publishing

```sh
npm run deploy
```

This tests and builds the site and puts it on the `gh-pages` branch, which GitHub
Pages serves. Pushing to `main` alone does not change the site.

## Structure

| File | Role |
|---|---|
| `src/main.ts` | Holds the state and switches between overview and tour pages |
| `scripts/import-tour.ts` | Adds a GPX file without personal data |
| `scripts/way-types.ts` | Matches the tours to the ways and marked trails in OpenStreetMap (ODbL) for `data/wegtypen.json`, `data/wegzeichen.json` and `data/wanderwege.json` |
| `scripts/trail-marks.ts` | Finds out which marks to follow on a tour |
| `scripts/previews.ts` | Makes the small maps in `data/previews/` with Chrome |
| `src/routes.ts` | Loads the tours in `data/` |
| `src/gpx.ts` | Turns GPX into a route with stats |
| `src/geo.ts` | Distances |
| `src/colors.ts` | Gives tours that run close together different colours |
| `src/places.ts` | Places, and which of them a tour passes |
| `src/ways.ts` | Bar with the types of ways, and splits a route by them |
| `src/marks.ts` | Names and draws the marks of the Club Vosgien |
| `src/trails.ts` | Marks along a tour |
| `src/variants.ts` | Puts variants of a tour together |
| `src/preview.ts` | Which section of the map a preview shows |
| `src/slope.ts` | Splits a route by steepness |
| `src/filters.ts`, `src/range.ts` | Filter logic and the double-ended slider |
| `src/overview.ts`, `src/detail.ts` | Contents of the side panel |
| `src/map.ts` | MapLibre map: paths, contours, hillshade, 3D and routes |
| `src/profile.ts` | Elevation profile (D3) |

The base map comes from [OpenFreeMap](https://openfreemap.org) and the elevation
tiles from [Mapterhorn](https://mapterhorn.com). Neither needs an API key.
