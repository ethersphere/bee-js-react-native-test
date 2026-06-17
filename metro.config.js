const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// cafe-utility (transitive dep of @ethersphere/bee-js) publishes a broken
// `module.mjs` that does `import utility from './index.js'`. The CJS index.js
// sets __esModule:true without a `default` export, so under Metro the default
// import resolves to undefined and `utility.Arrays` throws on bundle load.
// Force resolution to the working CJS entry.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'cafe-utility') {
    return {
      filePath: require.resolve('cafe-utility/index.js'),
      type: 'sourceFile',
    };
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
