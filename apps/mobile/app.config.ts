import type { ConfigContext, ExpoConfig } from "expo/config";

const bundleId = "app.clubuptree.mobile";

type AppEnv = "local" | "staging" | "production";

function resolveAppEnv(): AppEnv {
  const raw = process.env.APP_ENV ?? process.env.EAS_BUILD_PROFILE ?? "local";
  if (raw === "preview" || raw === "staging") return "staging";
  if (raw === "production") return "production";
  if (raw === "development") return "local";
  return raw === "local" || raw === "staging" || raw === "production" ? raw : "local";
}

function envFor(appEnv: AppEnv) {
  const siteUrl = process.env.EXPO_PUBLIC_SITE_URL ?? "";
  if (appEnv === "staging") {
    return {
      supabaseUrl:
        process.env.EXPO_PUBLIC_SUPABASE_URL_STG ?? process.env.EXPO_PUBLIC_SUPABASE_URL ?? "",
      supabaseAnonKey:
        process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY_STG ??
        process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ??
        "",
      sentryDsn: process.env.EXPO_PUBLIC_SENTRY_DSN_STG ?? process.env.EXPO_PUBLIC_SENTRY_DSN ?? "",
      siteUrl,
    };
  }
  if (appEnv === "production") {
    return {
      supabaseUrl:
        process.env.EXPO_PUBLIC_SUPABASE_URL_PRD ?? process.env.EXPO_PUBLIC_SUPABASE_URL ?? "",
      supabaseAnonKey:
        process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY_PRD ??
        process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ??
        "",
      sentryDsn: process.env.EXPO_PUBLIC_SENTRY_DSN_PRD ?? process.env.EXPO_PUBLIC_SENTRY_DSN ?? "",
      siteUrl,
    };
  }
  return {
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321",
    supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "local-anon-key",
    sentryDsn: process.env.EXPO_PUBLIC_SENTRY_DSN ?? "",
    siteUrl: siteUrl || process.env.EXPO_PUBLIC_APP_ORIGIN || "http://localhost:8081",
  };
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const appEnv = resolveAppEnv();
  const env = envFor(appEnv);
  const version = "0.1.0";
  const release = `clubuptree@${version}+${appEnv}`;

  return {
    ...config,
    name: "ClubUpTree",
    slug: "clubuptree",
    version,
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
      [
        "@sentry/react-native/expo",
        {
          organization: process.env.SENTRY_ORG ?? "clubuptree",
          project: process.env.SENTRY_PROJECT ?? "mobile",
        },
      ],
    ],
    experiments: {
      typedRoutes: true,
    },
    extra: {
      appEnv,
      release,
      supabaseUrl: env.supabaseUrl,
      supabaseAnonKey: env.supabaseAnonKey,
      sentryDsn: env.sentryDsn,
      siteUrl: env.siteUrl,
    },
  };
};
