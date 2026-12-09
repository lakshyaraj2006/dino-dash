# Dino Dash

Dino Dash is a small Chrome Dino–inspired endless runner built with browser-native HTML, CSS, JavaScript modules, and a custom `<dino-game>` web component. Pick Easy, Medium, or Hard, then jump over cacti and duck beneath birds. The game supports system light and dark themes, sound, high scores, and a pause prompt when its tab is hidden.

## Screenshots

| Difficulty selection | Game screen |
| --- | --- |
| ![Dino Dash difficulty selection screen](screenshots/landing-page.png) | ![Dino Dash game screen, ready to run](screenshots/game-screen.png) |

## Run locally

The game uses JavaScript modules and an iframe, so serve the project over HTTP instead of opening the HTML files with `file://`.

```sh
python -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000).

## Controls

- **Space** or **Up Arrow**: start, jump, or resume a paused run.
- **Down Arrow**: duck; release to stand back up.
- **R**: restart the run.
- **Touch**: tap the game stage to jump.
- Select **Easy**, **Medium**, or **Hard** on the launch screen before starting.

When a browser tab becomes hidden, the run pauses. Return to the page and choose **Resume run** or press Space/Up Arrow to continue.

## Features

- Three difficulty settings with independently varied obstacle gaps and gradually increasing speed.
- Per-difficulty high score persistence, a rounded average, and a two-click reset.
- Background music and recorded celebration effects, with synthesized movement cues.
- System color scheme support and reduced-motion behavior for decorative effects.
- An iframe readiness handshake with a loading indicator and a canvas-support error message.

## Technologies

- HTML5, CSS, and modern JavaScript modules.
- Custom Elements and Shadow DOM for the game component.
- Canvas 2D for the game world.
- Web Audio and HTML audio for sound.
- Node's built-in test runner for game-engine checks; no external runtime dependencies.

## Project structure

```text
index.html                 Difficulty selection, credits, and dynamic game iframe
game.html                  Embedded game entry point and direct-entry error screen
src/
  launch.js                Launch flow, iframe handshake, and difficulty messages
  styles.css               Launch screen and loading UI styles
  main.js                  Registers the custom game component
  components/
    dino-game.js           Game UI, input, accessibility, and lifecycle
    dino-game.css          Shadow DOM component styles
  game/
    dino-runner.js          Canvas game loop, physics, scoring, and collisions
    audio-manager.js        Music and sound playback with graceful fallbacks
    storage.js              Guarded browser storage helpers
assets/
  audios/                  Music and sound-effect MP3 files
tests/
  dino-runner.test.js      Physics, collision, score, persistence, and fallback tests
```

## Tests

Requires Node.js with the built-in `node:test` runner.

```sh
npm test
```

## Credits

Music and sound-effect attributions and source links are listed in [assets/README.md](assets/README.md) and in the in-game credits easter egg. The game was developed and designed by Lakshyaraj Dash.
