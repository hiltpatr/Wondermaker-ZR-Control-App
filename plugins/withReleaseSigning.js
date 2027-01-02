const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Signs the release build with your own keystore when these environment variables are set
 * (the GitHub workflow sets them from repository secrets), and otherwise keeps Expo's debug signing:
 *   ZR_KEYSTORE_FILE, ZR_KEYSTORE_PASSWORD, ZR_KEY_ALIAS, ZR_KEY_PASSWORD
 * Keeps android/ generated, so nothing is edited by hand.
 */
module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') return mod;
    let c = mod.modResults.contents;
    if (c.includes('ZR_KEYSTORE_FILE')) return mod;

    const signing = `
        release {
            def ksFile = System.getenv('ZR_KEYSTORE_FILE')
            if (ksFile) {
                storeFile file(ksFile)
                storePassword System.getenv('ZR_KEYSTORE_PASSWORD')
                keyAlias System.getenv('ZR_KEY_ALIAS')
                keyPassword System.getenv('ZR_KEY_PASSWORD')
            }
        }`;
    // Add a release signing config after the debug one.
    const debugBlock = /(signingConfigs\s*\{\s*debug\s*\{[^}]*\})/;
    if (!debugBlock.test(c)) throw new Error('withReleaseSigning: could not find signingConfigs.debug in app/build.gradle');
    c = c.replace(debugBlock, `$1${signing}`);
    // Use it for the release build when a keystore was provided.
    const releaseUse = /(release\s*\{\s*(?:\/\/[^\n]*\n\s*)*)signingConfig signingConfigs\.debug/;
    if (!releaseUse.test(c)) throw new Error('withReleaseSigning: could not find the release signingConfig line');
    c = c.replace(releaseUse, `$1signingConfig System.getenv('ZR_KEYSTORE_FILE') ? signingConfigs.release : signingConfigs.debug`);
    mod.modResults.contents = c;
    return mod;
  });
};
