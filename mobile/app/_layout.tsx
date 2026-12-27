import { useFonts } from "expo-font";
import { router, Stack, usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View } from "react-native";
import { SessionProvider, useSession } from "../lib/session";
import { SuiviProvider } from "../vision";
import { Menu } from "../lib/Menu";
import { colors, fonts } from "../vision/theme";

function Navigation() {
  const { jeton, chargement } = useSession();
  const chemin = usePathname();
  if (chargement) return null;
  const camera = chemin.startsWith("/camera/");
  return (
    <SuiviProvider
      connecte={jeton !== null}
      testOuvert={chemin.startsWith("/test/") ? chemin.slice("/test/".length) : undefined}
      ouvrirTest={(id) => router.push(`/test/${id}`)}
      masque={camera}
      bas={72}
    >
      <View style={{ flex: 1, backgroundColor: colors.paper }}>
        <Stack screenOptions={{ headerShown: false, orientation: "portrait_up", contentStyle: { backgroundColor: colors.paper } }}>
          <Stack.Protected guard={jeton !== null}>
            <Stack.Screen name="(onglets)" />
            <Stack.Screen name="filmer/[exercice]" />
            <Stack.Screen name="exercices/[joueur]" />
            <Stack.Screen name="exercice/[id]" />
            <Stack.Screen name="joueur/[id]" />
            <Stack.Screen name="equipes/index" />
            <Stack.Screen name="equipes/[id]" />
            <Stack.Screen name="passage/[joueur]" />
            <Stack.Screen name="test/[id]" />
            <Stack.Screen name="endurance" options={{ gestureEnabled: false }} />
            <Stack.Screen name="camera/[joueur]" options={{ orientation: "landscape", gestureEnabled: false, statusBarHidden: true }} />
          </Stack.Protected>
          <Stack.Protected guard={jeton === null}>
            <Stack.Screen name="connexion" />
            <Stack.Screen name="inscription" />
            <Stack.Screen name="mot-de-passe-oublie" />
          </Stack.Protected>
        </Stack>
        {jeton === null || camera ? null : <Menu />}
      </View>
    </SuiviProvider>
  );
}

export default function Racine() {
  const [chargees, echec] = useFonts({
    [fonts.display]: require("../assets/fonts/BarlowCondensed-Bold.ttf"),
    [fonts.text]: require("../assets/fonts/Manrope-Regular.ttf"),
    [fonts.semi]: require("../assets/fonts/Manrope-SemiBold.ttf"),
    [fonts.bold]: require("../assets/fonts/Manrope-Bold.ttf"),
  });
  if (!chargees && !echec) return null;
  return (
    <SessionProvider>
      <StatusBar style="light" />
      <Navigation />
    </SessionProvider>
  );
}
