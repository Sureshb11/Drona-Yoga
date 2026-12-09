import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * Expo app configuration. Brand and store identifiers come from environment variables so the
 * real brand can be applied without code changes. The defaults are neutral placeholders.
 *
 * Nothing here is secret: every value ends up inside the app binary.
 */

const CAMERA_USE =
  "Allow $(PRODUCT_NAME) to use your camera so your instructor can see you in live classes.";
const MICROPHONE_USE =
  "Allow $(PRODUCT_NAME) to use your microphone so you can speak in live classes.";

/** Web paths the app opens itself (universal links / app links). Keep in step with
 * apps/web/src/app/.well-known/* and src/app/+native-intent.tsx. */
const LINK_PATHS = ["/student", "/verify-email", "/reset-password"];

/**
 * Universal links need the https host of the web app (the same origin that serves /api/v1).
 * A local http address (development) gets no associated domain.
 */
function linkHost(): string | null {
  const raw = process.env.EXPO_PUBLIC_API_URL;
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? url.host : null;
  } catch {
    return null;
  }
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const host = linkHost();
  const projectId = process.env.EAS_PROJECT_ID;

  return {
    ...config,
    name: process.env.EXPO_PUBLIC_BRAND_NAME || "Your Brand",
    slug: process.env.EXPO_SLUG || "yoga-classroom",
    scheme: process.env.EXPO_SCHEME || "yogaclassroom",
    version: "0.1.0",
    orientation: "default",
    icon: "./assets/icon.png",
    userInterfaceStyle: "automatic",
    platforms: ["ios", "android"],
    ...(process.env.EXPO_OWNER ? { owner: process.env.EXPO_OWNER } : {}),
    ios: {
      supportsTablet: true,
      bundleIdentifier: process.env.EXPO_IOS_BUNDLE_ID || "com.example.yogaclassroom",
      buildNumber: process.env.EXPO_IOS_BUILD_NUMBER || "1",
      ...(host ? { associatedDomains: [`applinks:${host}`] } : {}),
      infoPlist: {
        // Keep class audio going when the screen locks or the app is briefly backgrounded.
        UIBackgroundModes: ["audio"],
        // Razorpay's UPI intent flow checks these apps are installed (react-native-razorpay docs).
        LSApplicationQueriesSchemes: ["tez", "phonepe", "paytmmp"],
        ITSAppUsesNonExemptEncryption: false,
      },
    },
    android: {
      package: process.env.EXPO_ANDROID_PACKAGE || "com.example.yogaclassroom",
      versionCode: Number(process.env.EXPO_ANDROID_VERSION_CODE || 1),
      adaptiveIcon: {
        backgroundColor: process.env.EXPO_PUBLIC_BRAND_ACCENT_COLOR || "#ffffff",
        foregroundImage: "./assets/android-icon-foreground.png",
        backgroundImage: "./assets/android-icon-background.png",
        monochromeImage: "./assets/android-icon-monochrome.png",
      },
      predictiveBackGestureEnabled: false,
      permissions: [
        "android.permission.CAMERA",
        "android.permission.RECORD_AUDIO",
        "android.permission.MODIFY_AUDIO_SETTINGS",
        "android.permission.BLUETOOTH_CONNECT",
        "android.permission.ACCESS_NETWORK_STATE",
        "android.permission.POST_NOTIFICATIONS",
      ],
      ...(host
        ? {
            intentFilters: [
              {
                action: "VIEW",
                autoVerify: true,
                data: LINK_PATHS.map((pathPrefix) => ({ scheme: "https", host, pathPrefix })),
                category: ["BROWSABLE", "DEFAULT"],
              },
            ],
          }
        : {}),
    },
    plugins: [
      "expo-router",
      // Native splash: the welcome meditation art in white on the brand colour, shown until the
      // first screen is ready (src/app/_layout.tsx hides it), so the app never opens on a blank
      // white window. The art comes from scripts/recolor-illustrations.mjs (D-60).
      [
        "expo-splash-screen",
        {
          backgroundColor: process.env.EXPO_PUBLIC_BRAND_PRIMARY_COLOR || "#ffffff",
          image: "./assets/illustrations/splash-meditation.png",
          imageWidth: 220,
          resizeMode: "contain",
          dark: { backgroundColor: process.env.EXPO_PUBLIC_BRAND_PRIMARY_COLOR || "#000000" },
        },
      ],
      "expo-secure-store",
      [
        "expo-image-picker",
        {
          photosPermission:
            "Allow $(PRODUCT_NAME) to use your photos so you can share them in your batch group.",
          // Not `false`: that blocks CAMERA / RECORD_AUDIO for the whole app, live classes included.
          cameraPermission: CAMERA_USE,
          microphonePermission: MICROPHONE_USE,
        },
      ],
      [
        "@livekit/react-native-expo-plugin",
        { android: { audioType: "communication" }, ios: { enableMultitaskingCameraAccess: false } },
      ],
      [
        "@config-plugins/react-native-webrtc",
        {
          cameraPermission: CAMERA_USE,
          microphonePermission: MICROPHONE_USE,
        },
      ],
      [
        "expo-notifications",
        {
          color: process.env.EXPO_PUBLIC_BRAND_PRIMARY_COLOR || "#ffffff",
        },
      ],
      // Uploads debug symbols and source maps during release builds when SENTRY_AUTH_TOKEN is set
      // (an EAS secret, never in this file); builds without it skip the upload.
      [
        "@sentry/react-native",
        {
          organization: process.env.SENTRY_ORG,
          project: process.env.SENTRY_MOBILE_PROJECT,
          disableAutoUpload: !process.env.SENTRY_AUTH_TOKEN,
        },
      ],
    ],
    extra: {
      // Expo push tokens are issued per EAS project.
      ...(projectId ? { eas: { projectId } } : {}),
    },
    experiments: {
      typedRoutes: true,
    },
  };
};
