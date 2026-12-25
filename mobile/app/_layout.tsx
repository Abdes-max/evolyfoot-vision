import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SessionProvider, useSession } from "../lib/session";
import { colors, fonts } from "../vision/theme";

function Navigation() {
  const { jeton, chargement } = useSession();
  if (chargement) return null;
  return (
    <Stack
      screenOptions={{
        title: "",
        orientation: "portrait_up",
        headerBackTitle: "Retour",
        headerTintColor: colors.primary,
        headerStyle: { backgroundColor: colors.paper },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.paper },
      }}
    >
      <Stack.Protected guard={jeton !== null}>
        <Stack.Screen name="(onglets)" options={{ headerShown: false }} />
        <Stack.Screen name="filmer/[exercice]" />
        <Stack.Screen name="exercices/[joueur]" />
        <Stack.Screen name="joueur/[id]" />
        <Stack.Screen name="passage/[joueur]" />
        <Stack.Screen name="test/[id]" />
        <Stack.Screen name="camera/[joueur]" options={{ headerShown: false, orientation: "landscape", gestureEnabled: false, statusBarHidden: true }} />
      </Stack.Protected>
      <Stack.Protected guard={jeton === null}>
        <Stack.Screen name="connexion" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function Racine() {
  // Les titres s'affichent dans la police du système le temps du chargement.
  useFonts({ [fonts.display]: require("../assets/fonts/BarlowCondensed-ExtraBold.ttf") });
  return (
    <SessionProvider>
      <StatusBar style="light" />
      <Navigation />
    </SessionProvider>
  );
}
