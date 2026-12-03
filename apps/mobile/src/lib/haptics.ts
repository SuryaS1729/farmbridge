import { Presets } from "react-native-pulsar";

/** The "it worked" buzz, e.g. when a quote goes in. A worklet, so it can fire from an animation callback. */
export function playSuccessHaptic() {
  "worklet";
  Presets.chime();
}
