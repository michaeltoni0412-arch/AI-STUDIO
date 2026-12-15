import type { CapacitorConfig } from '@capacitor/cli';

const liveWebsiteUrl =
  process.env.CAPACITOR_SERVER_URL ||
  'https://ais-pre-xxtkn3ngv3ps3fc5s4dqdl-77488152032.europe-west2.run.app';

const config: CapacitorConfig = {
  appId: 'com.openkey.studio',
  appName: 'OpenKey Studio',
  webDir: 'dist',
  server: {
    url: liveWebsiteUrl,
    cleartext: true,
    androidScheme: 'https',
    allowNavigation: [
      'ais-pre-*.run.app',
      'ais-dev-*.run.app',
      '*.firebaseapp.com',
      'accounts.google.com',
      'github.com',
    ],
  },
  overrideUserAgent:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  android: {
    allowMixedContent: true,
  },
};

export default config;
