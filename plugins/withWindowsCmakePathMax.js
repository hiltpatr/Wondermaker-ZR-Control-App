const { withAppBuildGradle } = require('expo/config-plugins');

const CMAKE_OBJECT_PATH_MAX_ARG = '-DCMAKE_OBJECT_PATH_MAX=120';

/**
 * Forces CMake on Windows to hash long object directory paths so React Native
 * New Architecture codegen targets do not exceed Ninja's 260-char MAX_PATH limit.
 */
module.exports = function withWindowsCmakePathMax(config) {
  return withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      return mod;
    }

    const contents = mod.modResults.contents;
    if (contents.includes('CMAKE_OBJECT_PATH_MAX')) {
      return mod;
    }

    const snippet = [
      '',
      '        externalNativeBuild {',
      '            cmake {',
      `                arguments "${CMAKE_OBJECT_PATH_MAX_ARG}"`,
      '            }',
      '        }',
    ].join('\n');

    const anchor = /(buildConfigField\s+"String",\s+"REACT_NATIVE_RELEASE_LEVEL"[^\r\n]*)/;
    if (anchor.test(contents)) {
      mod.modResults.contents = contents.replace(anchor, `$1${snippet}`);
    } else {
      const defaultConfigOpen = /(defaultConfig\s*\{)/;
      if (defaultConfigOpen.test(contents)) {
        mod.modResults.contents = contents.replace(defaultConfigOpen, `$1${snippet}`);
      }
    }

    return mod;
  });
};
