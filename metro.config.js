const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);
const windConfig = withNativeWind(config, { input: './global.css' });
const defaultGetPolyfills = windConfig.serializer?.getPolyfills;

windConfig.serializer = {
  ...windConfig.serializer,
  getPolyfills: (options) => {
    const base = typeof defaultGetPolyfills === 'function' ? defaultGetPolyfills(options) : [];
    return [...base, path.resolve(__dirname, 'src/polyfills/expoGlobalPrelude.js')];
  },
};

module.exports = windConfig;

