import type { ConfigContext, ExpoConfig } from "expo/config";

const bundleId = "app.clubuptree.mobile";

export type AppEnv = "local" | "staging" | "production";

function resolveAppEnv(): AppEnv {
  const raw = process.env.APP_ENV ?? process.env.EAS_BUILD_PROFILE ?? "local";
  if (raw === "preview" || raw === "staging") return "staging";
  if (raw === "production") return "production";
  if (raw === "development") return "local";
  return raw === "local" || raw === "staging" || raw === "production" ? raw : "local";
}

/** GitHub Actions passes unset `vars.X` as "", so `??` would pick the empty value. */
export function firstNonEmpty(...values: (string | undefined)[]): string {
  for (const v of values) {
    const trimmed = v?.trim();
    if (trimmed) return trimmed;
  }
  return "";
}

export function envFor(appEnv: AppEnv, e: Record<string, string | undefined> = process.env) {
  const siteUrl = firstNonEmpty(e.EXPO_PUBLIC_SITE_URL);
  /** 공유 OG 착지(apps/web). 비우면 일정 공유는 웹앱 `/event/` (T-026). 미소유 도메인 기본값 없음 */
  const webUrl = firstNonEmpty(e.EXPO_PUBLIC_WEB_URL);
  if (appEnv === "local") {
    return {
      supabaseUrl: firstNonEmpty(e.EXPO_PUBLIC_SUPABASE_URL, "http://127.0.0.1:54321"),
      supabaseAnonKey: firstNonEmpty(e.EXPO_PUBLIC_SUPABASE_ANON_KEY, "local-anon-key"),
      sentryDsn: firstNonEmpty(e.EXPO_PUBLIC_SENTRY_DSN),
      siteUrl: firstNonEmpty(siteUrl, e.EXPO_PUBLIC_APP_ORIGIN, "http://localhost:8081"),
      webUrl,
    };
  }
  const suffix = appEnv === "staging" ? "_STG" : "_PRD";
  return {
    supabaseUrl: firstNonEmpty(
      e[`EXPO_PUBLIC_SUPABASE_URL${suffix}`],
      e.EXPO_PUBLIC_SUPABASE_URL,
    ),
    supabaseAnonKey: firstNonEmpty(
      e[`EXPO_PUBLIC_SUPABASE_ANON_KEY${suffix}`],
      e.EXPO_PUBLIC_SUPABASE_ANON_KEY,
    ),
    sentryDsn: firstNonEmpty(e[`EXPO_PUBLIC_SENTRY_DSN${suffix}`], e.EXPO_PUBLIC_SENTRY_DSN),
    siteUrl,
    webUrl,
  };
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const appEnv = resolveAppEnv();
  const env = envFor(appEnv);
  if (appEnv !== "local" && process.env.REQUIRE_SUPABASE_ENV === "1") {
    if (!env.supabaseUrl || !env.supabaseAnonKey) {
      throw new Error(
        `Supabase URL/anon key is empty for APP_ENV=${appEnv}. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.`,
      );
    }
  }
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
    // 파일럿 라이트 고정 (06_DESIGN_SYSTEM §5). 다크 재개 시 automatic + PILOT_LOCK_LIGHT_THEME=false
    userInterfaceStyle: "light",
    ios: {
      supportsTablet: true,
      bundleIdentifier: bundleId,
    },
    android: {
      package: bundleId,
      adaptiveIcon: {
        backgroundColor: "#f7f5f0",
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
      description:
        "단톡방 대신 기록이 쌓이는 동호회. 골프·족구 일정, 조편성, 경기 기록, 랭킹, 회비를 한곳에서.",
      themeColor: "#f7f5f0",
      backgroundColor: "#f7f5f0",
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
          backgroundColor: "#f7f5f0",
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
      webUrl: env.webUrl,
    },
  };
};
