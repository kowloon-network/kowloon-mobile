// Config plugin: declare right-to-left support on Android.
//
// React Native only lays an Android app out right to left when the manifest
// says android:supportsRtl="true" (I18nUtil.applicationHasRtlSupport). The
// Expo prebuild template sets it today; this keeps it set if the template
// ever changes. Which direction the app actually uses is decided at runtime
// from the interface language (src/lib/direction.js). iOS needs no config.
const { withAndroidManifest } = require("expo/config-plugins");

module.exports = function withRtlSupport(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    if (app) {
      app.$ = app.$ || {};
      app.$["android:supportsRtl"] = "true";
    }
    return cfg;
  });
};
