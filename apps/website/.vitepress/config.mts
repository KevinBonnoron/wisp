import { defineConfig } from 'vitepress';

export default defineConfig({
  title: 'Wisp',
  description: 'Run Steam, RetroArch, Firefox and more on your own server, and stream them to any browser.',

  base: '/wisp/',
  head: [['link', { rel: 'icon', href: '/wisp/icon.svg' }]],

  ignoreDeadLinks: 'localhostLinks',

  vite: {
    server: { port: 5000 },
  },

  themeConfig: {
    logo: '/icon.svg',
    nav: [
      { text: 'Guide', link: '/guide/getting-started' },
      { text: 'API', link: '/guide/api' },
    ],

    sidebar: [
      {
        text: 'Guide',
        items: [
          { text: 'Getting Started', link: '/guide/getting-started' },
          { text: 'Apps and Games', link: '/guide/apps' },
          { text: 'Sessions', link: '/guide/sessions' },
          { text: 'Configuration', link: '/guide/configuration' },
          { text: 'Docker', link: '/guide/docker' },
          { text: 'Troubleshooting', link: '/guide/troubleshooting' },
          { text: 'API Reference', link: '/guide/api' },
        ],
      },
    ],

    socialLinks: [{ icon: 'github', link: 'https://github.com/KevinBonnoron/wisp' }],

    footer: {
      message: 'Released under the MIT License.',
    },

    search: {
      provider: 'local',
    },
  },
});
