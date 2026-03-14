import "react-native-get-random-values";
import { Buffer } from "buffer";
global.Buffer = Buffer;
import "react-native-reanimated";
import { LogBox } from "react-native";
import "./global.css";
import "expo-router/entry";
LogBox.ignoreLogs(["Expo AV has been deprecated", "Disconnected from Metro"]);
