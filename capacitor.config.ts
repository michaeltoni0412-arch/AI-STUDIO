import type { CapacitorConfig } from '@capacitor/cli';

const serverUrl = process.env.CAPACITOR_SERVER_URL;

const config: CapacitorConfig = {
  appId: 'com.openkey.studio',
  appName: 'OpenKey Studio',
  webDir: 'dist',
  server: {
    ...(serverUrl && serverUrl.trim() ? { url: serverUrl.trim() } : {}),
    cleartext: true,
    androidScheme: 'https',
    errorPath: 'index.html',
    allowNavigation: [
      'ais-pre-*.run.app',
      'ais-dev-*.run.app',
      '*.firebaseapp.com',
      'accounts.google.com',
      'github.com',
      '*.github.com',
    ],
  },
  overrideUserAgent:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  android: {
    allowMixedContent: true,
  },
};

export default config;
