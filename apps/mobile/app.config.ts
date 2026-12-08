import type { ConfigContext, ExpoConfig } from "expo/config";

const bundleId = "app.clubuptree.mobile";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "ClubUpTree",
  slug: "clubuptree",
  version: "0.1.0",
  orientation: "portrait",
  icon: "./assets/images/icon.png",
  scheme: "clubuptree",
  userInterfaceStyle: "automatic",
  ios: {
    supportsTablet: true,
    bundleIdentifier: bundleId,
  },
  android: {
    package: bundleId,
    adaptiveIcon: {
      backgroundColor: "#f6f8f6",
      foregroundImage: "./assets/images/android-icon-foreground.png",
      backgroundImage: "./assets/images/android-icon-background.png",
      monochromeImage: "./assets/images/android-icon-monochrome.png",
    },
  },
  web: {
    bundler: "metro",
    // SPA for PWA static hosting on app.<domain> (ADR-07 / T-002)
    output: "single",
    favicon: "./assets/images/favicon.png",
    name: "ClubUpTree",
    shortName: "클럽업트리",
    description: "동호회의 기록이 자라는 나무",
    themeColor: "#1e7a4c",
    backgroundColor: "#f6f8f6",
  },
  plugins: [
    "expo-router",
    "expo-font",
    "expo-localization",
    [
      "expo-splash-screen",
      {
        image: "./assets/images/splash-icon.png",
        resizeMode: "contain",
        backgroundColor: "#f6f8f6",
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
});
