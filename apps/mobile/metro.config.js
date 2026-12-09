// Expo's default Metro config (it handles the monorepo), plus Sentry debug IDs so crash
// reports map to source (D-50).
const { getSentryExpoConfig } = require("@sentry/react-native/metro");

module.exports = getSentryExpoConfig(__dirname);
