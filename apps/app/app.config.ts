import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'Book to Movie App',
  slug: 'book-to-movie-app',
  scheme: 'booktomovie',
  version: '0.1.0',
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  icon: './assets/icon.png',
  web: { output: 'single', favicon: './assets/favicon.png' },
  plugins: ['expo-router', 'expo-font', 'expo-image', ['expo-splash-screen', { backgroundColor: '#FFFFFF', image: './assets/icon.png', imageWidth: 96 }]],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
    // GitHub Pages serves the site from a folder, e.g. "/BooktoMovieApp".
    baseUrl: process.env.BASE_URL || undefined,
  },
};

export default config;
