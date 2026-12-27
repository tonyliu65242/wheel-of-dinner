# Wheel of Dinner — website

Can't decide dinner? Spin for the kind of food, then spin again for a real place nearby.

This repo is only the website, served by GitHub Pages. The source of truth is the `web/` folder of the
(private) app repo `where-should-i-eat-ios`; changes are copied here.

- Plain HTML/CSS/JS, no build step.
- Restaurant data: © OpenStreetMap contributors (Overpass + Nominatim); map: Leaflet + OpenStreetMap tiles.
- Settings: `js/config.js` (App Store ID once the iPhone app is live).
- Share links (`?pick=…`) use the same format as the iPhone app; `.well-known/apple-app-site-association` opens them in the app.
