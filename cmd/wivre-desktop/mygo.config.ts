import { readFileSync } from "node:fs";

// Desktop and server share a version. No external update feed is configured.
const version = readFileSync("../../internal/build/VERSION", "utf8").trim().replace(/^v/, "");

export default {
  name: "Wivre",
  slug: "wivre-desktop",
  identifier: "io.github.tinelese.wivre.desktop",
  version,
  main: ".",
  out: "../../build",
  icon: "resources/icon.png",
  macos: {
    infoPlist: {
      // Finder uses numeric versions. Keep the public prerelease label separately.
      CFBundleShortVersionString: version.split("-")[0],
      CFBundleVersion: "1013",
      WivreReleaseVersion: version,
    },
  },
  // Catalogs in locales/: en.json is the source, zh-Hans.json the translation.
  // `mygo generate` writes locales/catalog_gen.go, and the app's languages
  // are those files.
  i18n: {
    dir: "locales",
    source: "en",
  },
};
