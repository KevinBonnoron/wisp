<script setup lang="ts">
import { withBase } from 'vitepress';
import { onUnmounted, ref } from 'vue';

const installer = withBase('/install.sh');
const command = `curl -fsSL https://kevinbonnoron.github.io${installer} | bash`;
const snippet = ref<HTMLElement>();
const copyLabel = ref('Copy');
let reset: ReturnType<typeof setTimeout>;

async function copyCommand() {
  try {
    await navigator.clipboard.writeText(command);
    copyLabel.value = 'Copied';
  } catch {
    if (snippet.value) {
      window.getSelection()?.selectAllChildren(snippet.value);
    }
    copyLabel.value = 'Copy manually';
  }
  clearTimeout(reset);
  reset = setTimeout(() => {
    copyLabel.value = 'Copy';
  }, 2500);
}
onUnmounted(() => clearTimeout(reset));

const screens = [
  { id: 'library', label: 'Library', alt: 'Battle for Wesnoth selected in the banner above six game covers' },
  { id: 'catalog', label: 'Catalog', alt: 'Apps available to install, with search and category filters' },
  { id: 'apps', label: 'Apps', alt: 'Nine installed apps, with Firefox running in the sidebar' },
  { id: 'session', label: 'In a session', alt: 'Firefox running on the server and streamed to the browser, with the Wisp button at the top' },
  { id: 'guests', label: 'Guests', alt: 'The session menu, with one guest playing, one guest watching and live statistics' },
];
const active = ref(screens[0]);

const flame = 'M256 48 C258 130 340 198 356 290 C372 380 322 448 256 464 C190 448 140 380 156 290 C172 198 254 130 256 48 Z';
const wisps = [
  { x: 0, y: 78, size: 92 },
  { x: 74, y: 10, size: 58 },
  { x: 128, y: 92, size: 70 },
  { x: 186, y: 40, size: 40 },
];
</script>

<template>
  <main class="home">
    <header>
      <svg v-for="side in ['left', 'right']" :key="side" :class="side" aria-hidden="true" viewBox="0 0 240 180" fill="none" stroke="currentColor" stroke-width="14">
        <svg v-for="wisp in wisps" :key="wisp.x" :x="wisp.x" :y="wisp.y" :width="wisp.size" :height="wisp.size" viewBox="0 0 512 512">
          <path :d="flame" />
        </svg>
      </svg>
      <p class="eyebrow">Self-hosted app and game streaming</p>
      <h1>Your apps, <em>in any browser.</em></h1>
      <p class="intro">Run Steam, RetroArch, Firefox and more on your own server. Open them from your computer, your phone or your TV, with nothing to install there.</p>
      <div class="terminal" role="group" aria-label="Install Wisp">
        <span aria-hidden="true">$</span>
        <code ref="snippet">{{ command }}</code>
        <button type="button" aria-live="polite" @click="copyCommand">
          <svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" aria-hidden="true">
            <path v-if="copyLabel === 'Copied'" d="m4 12 5 5L20 6" />
            <g v-else><rect x="8" y="8" width="13" height="13" rx="2" /><path d="M15 5V3H4a1 1 0 0 0-1 1v11h2" /></g>
          </svg>
          {{ copyLabel }}
        </button>
      </div>
      <div class="links">
        <a :href="withBase('/guide/getting-started.html')">Installation guide <span aria-hidden="true">→</span></a>
        <a :href="installer" target="_blank" rel="noopener">View install.sh <span aria-hidden="true">↗</span></a>
      </div>
    </header>

    <section class="preview" aria-label="Explore Wisp">
      <div class="screens" role="group" aria-label="Screenshots">
        <button v-for="screen in screens" :key="screen.id" :aria-pressed="active.id === screen.id" @click="active = screen">
          {{ screen.label }}
        </button>
      </div>
      <a :href="withBase(`/screenshots/${active.id}.jpg`)" target="_blank" rel="noopener">
        <img :src="withBase(`/screenshots/${active.id}.jpg`)" :alt="active.alt" width="1376" height="832" />
      </a>
    </section>

    <section class="features" aria-label="Features">
      <article>
        <h2>Everyone gets their own</h2>
        <p>Each person has an account, their own settings and their own saves. An app runs in a container started just for them, and removed afterwards.</p>
        <a :href="withBase('/guide/apps.html')">See the apps →</a>
      </article>
      <article>
        <h2>Play together</h2>
        <p>Send a link to let someone watch your session, then hand them a controller. They need no account, and you can remove them at any time.</p>
        <a :href="withBase('/guide/sessions.html')">Invite someone →</a>
      </article>
      <article>
        <h2>From the desk to the couch</h2>
        <p>Use a mouse, a touch screen or a gamepad. Wisp encodes the video on your graphics card when it can, so games stay smooth.</p>
        <a :href="withBase('/guide/configuration.html#graphics-card')">Set up your graphics card →</a>
      </article>
    </section>
  </main>
</template>

<style scoped>
.home {
  --accent: #0b6f93;
  padding: clamp(42px, 6vw, 88px) 20px;
  background: radial-gradient(ellipse 75% 480px at center 610px, #22d3ee24, transparent);
}
.dark .home { --accent: #67e0f5; }
header { position: relative; text-align: center; }
.left, .right {
  position: absolute;
  top: 24px;
  width: min(19vw, 300px);
  color: var(--accent);
  opacity: .3;
  mask-image: linear-gradient(90deg, black, transparent);
}
.left { left: -10px; }
.right { right: -10px; transform: scaleX(-1); }
.eyebrow {
  color: var(--accent);
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: .16em;
}
h1 {
  margin: 14px 0 18px;
  font-size: clamp(48px, 6.4vw, 96px);
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -.065em;
  text-wrap: balance;
}
em { font-family: Georgia, serif; font-weight: 400; color: var(--accent); letter-spacing: -.045em; margin-inline-start: .07em; }
.intro {
  max-width: 650px;
  margin: auto;
  font-size: clamp(16px, 1.5vw, 19px);
  line-height: 1.6;
  color: var(--vp-c-text-2);
  text-wrap: pretty;
}
.terminal {
  display: flex;
  align-items: center;
  gap: 12px;
  width: fit-content;
  max-width: 100%;
  margin: 30px auto 16px;
  padding: 8px 8px 8px 20px;
  background: #0b1420;
  border: 1px solid #ffffff26;
  border-radius: 14px;
  box-shadow: 0 8px 24px #0b2a3a1a;
  color: #e9f8fd;
  text-align: left;
  font-size: 14px;
}
.terminal span { color: #67e0f5; user-select: none; }
code { overflow-wrap: anywhere; user-select: all; line-height: 1.55; }
.terminal button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-width: 100px;
  padding: 9px 14px;
  border-radius: 8px;
  background: #0b7598;
  color: white;
  font-weight: 600;
}
.terminal button:hover { background: #0a6480; }
.links { display: flex; justify-content: center; gap: 24px; flex-wrap: wrap; }
.links a, article a { color: var(--accent); font-size: 14px; font-weight: 600; }
.links a + a { color: var(--vp-c-text-2); }
a:hover { text-decoration: underline; }
.preview, .features { max-width: 1080px; margin: 48px auto 0; }
.preview {
  background: #0b1420;
  border: 1px solid #3f8ba659;
  border-radius: 20px;
  padding: 0 8px 8px;
  box-shadow: 0 18px 48px -16px #0f4a613d;
}
.screens { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px; padding: 10px 0; }
.screens button {
  padding: 5px 16px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 500;
  color: #a9bfca;
}
.screens button:hover { color: white; }
.screens [aria-pressed="true"] { background: #14384a; color: #e0f7fd; }
.preview img { width: 100%; height: auto; border-radius: 12px; }
.features { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr)); gap: 32px; }
h2 { font-size: 19px; font-weight: 650; letter-spacing: -.03em; }
article p { margin: 10px 0; color: var(--vp-c-text-2); line-height: 1.65; }
@media (max-width: 840px) {
  .left, .right { display: none; }
  .terminal { display: grid; grid-template-columns: auto 1fr; padding: 14px; font-size: 13px; }
  .terminal span { align-self: start; }
  .terminal button { grid-column: 1 / -1; }
  .screens { gap: 0; justify-content: space-evenly; }
  .screens button { font-size: 12px; padding: 6px 1.5vw; line-height: 1.2; }
  .preview { margin-top: 32px; padding: 0 4px 4px; border-radius: 14px; }
}
</style>
