import { readFileSync } from "node:fs";

// Desktop and server share the version displayed by the GitHub release check.
const version = readFileSync("../../internal/build/VERSION", "utf8").trim().replace(/^v/, "");

const prerelease = /-beta(\d+)$/.exec(version);
const bundleBuild = prerelease ? 1000 + Number(prerelease[1]) : 2000;

export default {
  name: "Wivre",
  slug: "wivre-desktop",
  identifier: "io.github.tinelese.wivre.desktop",
  // Installed associations only. Opening a portable copy never registers it.
  urlSchemes: ["wivre"],
  version,
  main: ".",
  out: "../../build",
  icon: "resources/icon.png",
  macos: {
    infoPlist: {
      // Finder uses numeric versions. Keep the public prerelease label separately.
      CFBundleShortVersionString: version.split("-")[0],
      CFBundleVersion: String(bundleBuild),
      WivreReleaseVersion: version,
    },
  },
  // Catalogs in locales/: en.json is the source. All translated catalogs ship with the app.
  // `mygo generate` writes locales/catalog_gen.go, and the app's languages
  // are those files.
  i18n: {
    dir: "locales",
    source: "en",
  },
};
