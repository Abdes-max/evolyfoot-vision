import { useFonts } from "expo-font";
import { router, Stack, usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SessionProvider, useSession } from "../lib/session";
import { SuiviProvider } from "../vision";
import { colors, fonts } from "../vision/theme";
import { t } from "../vision/langue";

const ONGLETS = ["/", "/filmer", "/exercices", "/joueurs", "/compte"];

function Navigation() {
  const { jeton, chargement } = useSession();
  const chemin = usePathname();
  if (chargement) return null;
  return (
    <SuiviProvider
      connecte={jeton !== null}
      testOuvert={chemin.startsWith("/test/") ? chemin.slice("/test/".length) : undefined}
      ouvrirTest={(id) => router.push(`/test/${id}`)}
      masque={chemin.startsWith("/camera/")}
      bas={ONGLETS.includes(chemin) ? 60 : 0}
    >
      <Stack
        screenOptions={{
          title: "",
          orientation: "portrait_up",
          headerBackTitle: t("Retour"),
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
          <Stack.Screen name="exercice/[id]" />
          <Stack.Screen name="joueur/[id]" />
          <Stack.Screen name="passage/[joueur]" />
          <Stack.Screen name="test/[id]" />
          <Stack.Screen name="camera/[joueur]" options={{ headerShown: false, orientation: "landscape", gestureEnabled: false, statusBarHidden: true }} />
        </Stack.Protected>
        <Stack.Protected guard={jeton === null}>
          <Stack.Screen name="connexion" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </SuiviProvider>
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
