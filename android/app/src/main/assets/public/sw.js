/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "4655d080250af076abe2de9bce7e3f7d"
  }, {
    "url": "pwa-512x512.png",
    "revision": "43730c7b813d2fed471a1de34b753059"
  }, {
    "url": "pwa-192x192.png",
    "revision": "8e173e473bf7c2afff349f39f93aba70"
  }, {
    "url": "index.html",
    "revision": "b64d26d8f799671f8b8836ced29ee67f"
  }, {
    "url": "icon.svg",
    "revision": "5b6041bc949865d673ef226d61e2b53f"
  }, {
    "url": "favicon.ico",
    "revision": "a19d46f74f17fad67684031ab8afb09b"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "ba9d1096f19643df47894e586f7aae72"
  }, {
    "url": "src/assets/images/openkey_studio_logo_1797001246293.jpg",
    "revision": "aa58965eeb76747708f2e938b2f1d0e8"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/openkey_studio_logo_1797001246293-COUcNATQ.jpg",
    "revision": null
  }, {
    "url": "assets/index-BTM7XNT2.css",
    "revision": null
  }, {
    "url": "assets/index-B63NuXfk.js",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261215_124319_OpenKey_Studio_74b40ce3.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261215_102913_Chrome_a38f89ee.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261215_102726_Chrome_a09d39b4.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261215_101442_Chrome_37f7c141.jpg",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261215_100226_Chrome_06c660ae.jpg",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "ba9d1096f19643df47894e586f7aae72"
  }, {
    "url": "favicon.ico",
    "revision": "a19d46f74f17fad67684031ab8afb09b"
  }, {
    "url": "icon.svg",
    "revision": "5b6041bc949865d673ef226d61e2b53f"
  }, {
    "url": "pwa-192x192.png",
    "revision": "8e173e473bf7c2afff349f39f93aba70"
  }, {
    "url": "pwa-512x512.png",
    "revision": "43730c7b813d2fed471a1de34b753059"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "4655d080250af076abe2de9bce7e3f7d"
  }, {
    "url": "manifest.webmanifest",
    "revision": "02ed5de7447ff21088ce9baaf16c02cf"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//]
  }));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
