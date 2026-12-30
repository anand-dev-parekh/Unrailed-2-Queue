# Unrailed-2-Queue
Using Little's Law to help make decisions in Unrailed 2!!

A train planner: build a train, set its speed, and see the bottleneck, how often Storage needs refilling, and how long you last if gathering stops.

- `npm start`, then open http://localhost:8080 (needs Python 3)
- `npm test` checks the maths (needs Node 22)

`js/data.js` holds the game values, `js/model.js` the maths, `js/scene.js` the drawing and `js/app.js` the page. No libraries or build step.

When updating the hosted copy, put `style.css` and `js/` in a new folder each time (for example `v10/`) and point `index.html` at it. Browsers can otherwise keep an old stylesheet and mix it with new code.
