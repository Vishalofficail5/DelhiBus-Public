<img src="public/mark.svg" width="52" alt="">

# DelhiBus

Built by [@Vishalofficail5](https://github.com/Vishalofficail5) with Node.js, Fastify, TypeScript, JavaScript, MapLibre and OpenStreetMap.

An independent, ad-free Delhi bus tracker. Search for a stop or route number without signing in.
[Open the live tracker](https://delhi-bus.vercel.app/) or [follow route 425](https://delhi-bus.vercel.app/#1919) between Sangam Vihar and Kashmere Gate.

**Bus data provided by Delhi Transport Stack, Government of NCT of Delhi.**

| Feature | What you can see |
| --- | --- |
| Map | Buses in both directions, the next stop and the age of each GPS reading |
| Stops | Estimated arrivals, nearby stops with your permission and scheduled departures |
| Depots | Recent bus positions inside mapped depot boundaries |
| Traffic | Road sections coloured by observed bus speed |
| Preferences | Saved routes, themes and map settings stored in your browser |

[![DelhiBus showing route 425 with stop arrival estimates and road speeds](screenshots/route-425.jpg)](https://delhi-bus.vercel.app/#1919)

<details>
<summary>View the map of 41 Delhi bus depots</summary>

![DelhiBus depot map with counts from recent GPS readings](screenshots/depots.jpg)

</details>

These screenshots show a moment in time. Visit the [live map](https://delhi-bus.vercel.app/) for current positions. Map © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

## Run on your computer

This repository contains the application source. The Delhi timetable, live GPS feed and credentials are supplied separately. Use Node.js 24 or newer and run `npm ci` first. See [production setup](PRODUCTION.md) for Fastify, Vite, MapLibre and optional shared services.

1. Get the [Delhi bus timetable](https://delhi.transportstack.in/data-services/datadetails/1) from Delhi Transport Stack under your own access terms. Extract it to `Downloads/delhi_buses_static_gtfs_v1` in your home folder, or set `GTFS_DIR` in the terminal to the extracted folder.
2. Run `npm run pack-schedule` to create `timetable.json.gz` locally. Git ignores this file.
3. Run `npm start` and open [DelhiBus on your computer](http://127.0.0.1:4175/). The timetable and route search work without a live key.
4. For GPS updates, request the [Delhi bus real-time feed](https://delhi.transportstack.in/data-services/datadetails/7). Configure `DTC_REALTIME_API_KEY` in a local `.env.local` file and restart. Only the server contacts the feed. Keep credentials out of Git, screenshots and issue reports.

To test the website and access controls without any Delhi timetable or key, run `node --test tests/site.test.js`. The full test suite and production build need the packaged timetable.

## Check the project

| Command | Purpose |
| --- | --- |
| `npm test` | Check routes, GPS decoding, arrivals, traffic, depots, feedback and access rules |
| `npm run capacity` | Measure local API response times with 4,000 simulated vehicles and traffic enabled |
| `npm run capacity -- --sample` | Compare response sizes for route 425 with citywide traffic, a phone map and traffic off |
| `npm run build` | Check the packaged routes and create the public site in `dist/` |
| `npm run check-feed` | Request one real snapshot with the local key and check both directions of route 425 |

### Reading the capacity test

Run it on an idle computer. It starts a separate local tracker with the packaged timetable and synthetic GPS data.
It uses up to 32 local connections and sends no requests to Vercel, Delhi Transport Stack or map servers.
Each route uses its initial map area on a 390 × 405 pixel map. The five-minute estimate adds one catalogue,
one route timetable and ten copies of a sample live update. Moving the map or opening Depots can use more data.

- **Simultaneous opens** start together. Each requests the catalogue, route 425 and live positions in sequence.
- **30s mixed** spreads visits across one refresh interval. One in ten opens the tracker and the others refresh an existing route. Each simulated visitor has a separate address.
- **p95Ms** is the time in milliseconds by which 95% of visits finished, including time waiting in the test queue. Each series stops at its first failed level. A pass requires every visit to succeed and p95Ms to stay at or below 1,000.
- **MB** counts compressed API response bodies. It excludes headers, map tiles and static files.

This measures an already running server on your computer. Browser rendering, internet latency, the real GPS provider, shared mobile network addresses and Vercel startup times can all change the result.

## Update the timetable

1. Extract the Delhi Transport Stack static GTFS download to `Downloads/delhi_buses_static_gtfs_v1` in your home folder. For a different folder, set `GTFS_DIR` in your terminal.
2. Check that the folder contains `routes.txt`, `trips.txt`, `stop_times.txt`, `stops.txt` and `shapes.txt`. This reader expects the v32 column order and daily service calendar.
3. Run `npm run pack-schedule`, then `npm test` and `npm run build`. The tests compare the new package against the extracted files when they are present.
4. Restart the local server. It prefers the extracted files when available. Hosted functions always use the packaged timetable, so an online update needs a new deployment.

## Hosting

Use a private deployment that can access your own licensed timetable at build time.
Keep the processed timetable outside public source control and the public web folder.
The build puts the website in `dist/`. The Node.js functions in `api/` use the timetable on the server.

For Vercel, use the **Other** preset with the included `vercel.json`. Provide the timetable in your private build environment and add `DTC_REALTIME_API_KEY` as a [sensitive production variable](https://vercel.com/docs/environment-variables/sensitive-environment-variables).
Check your [data usage terms](https://delhi.transportstack.in/termsofuse) before sharing any results.

The hosted functions use the visitor address supplied by [Vercel](https://vercel.com/docs/headers/request-headers).
Browsers check saved schedules against a content fingerprint before reusing them. When the data is
unchanged the server responds with HTTP 304 and sends no timetable body. It reuses identical live
replies within the same second and discards them when the GPS snapshot changes.
Without Redis, the request counters, GPS cache and traffic history are held in memory per running function instance.
Instances can restart or run in parallel. Limits and the 30-second feed cache are therefore per instance.
Check provider quotas and hosting usage before opening the site to a large audience.

## Data and estimates

DelhiBus estimates remaining times using GPS and scheduled travel between stops.
It hides positions older than three minutes. Live trip identifiers can differ from schedule IDs.
An unambiguous scheduled departure can identify a short trip. Otherwise estimates assume the main pattern.
Traffic, diversions, loops and unscheduled short journeys can affect predictions.

The Depots tab counts recent GPS readings inside 41 mapped depot boundaries across routes.
These estimates do not establish whether a vehicle is parked or out of service. Missing GPS does not
mean the depot is empty. Buses inside a mapped yard are excluded from predicted arrivals.

Traffic shows bus speeds estimated from consecutive readings 15–120 seconds apart on the same trip.
It only colours road sections with samples. A stop or signal may affect the speed. The overlay needs
at least two readings after startup. It does not measure private vehicles.
With traffic enabled, the browser requests the visible area rounded out to a grid about one kilometre wide.
At wider zoom levels the server simplifies nearly straight traffic lines. Zooming in restores road detail.
The tracker requests the full citywide list of parked buses only in Depots. Route updates always include
the depot status of each bus on that route.

Street maps and depot areas © OpenStreetMap contributors, https://www.openstreetmap.org/copyright.
The boundary extract in `depots.json` is available under ODbL 1.0. Each ID is an OpenStreetMap way ID.
Review the data licence and the [tile policy](https://operations.osmfoundation.org/policies/tiles/) before public deployment.
