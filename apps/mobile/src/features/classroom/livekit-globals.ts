import { registerGlobals } from "@livekit/react-native";

// WebRTC globals for livekit-client, registered once for every module that needs them (the live
// room and the lobby camera preview). Importing this file loads the native WebRTC module, so only
// lazily required modules import it.
registerGlobals();
