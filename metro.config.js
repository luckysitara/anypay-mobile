const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.resolver.unstable_enablePackageExports = true;
config.resolver.unstable_conditionNames = [
  'react-native',
  'require',
  'import',
];

// Never allow Metro to traverse or bundle the server-side backend directory
const existingBlockList = config.resolver.blockList;
const backendPattern = /[\/\\]backend[\/\\].*/;
config.resolver.blockList = Array.isArray(existingBlockList)
  ? [...existingBlockList, backendPattern]
  : existingBlockList
    ? [existingBlockList, backendPattern]
    : [backendPattern];

module.exports = config;
