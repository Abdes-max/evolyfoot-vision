import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "../../lib/Avatar";
import { Icone, type NomIcone } from "../../vision/Icone";
import { colors } from "../../vision/theme";
import { t } from "../../vision/langue";

const ONGLETS: { name: string; title: string; icone: NomIcone }[] = [
  { name: "index", title: t("Accueil"), icone: "accueil" },
  { name: "filmer", title: t("Filmer"), icone: "filmer" },
  { name: "exercices", title: t("Exercices"), icone: "exercices" },
  { name: "joueurs", title: t("Joueurs"), icone: "joueurs" },
  { name: "compte", title: t("Compte"), icone: "compte" },
];

export default function Onglets() {
  const { top: haut, bottom: bas } = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.paper, paddingTop: haut },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: 12, fontWeight: "700" },
        tabBarStyle: { height: 60 + bas, paddingTop: 4, backgroundColor: colors.bar, borderTopColor: colors.line },
      }}
    >
      {ONGLETS.map(({ name, title, icone }) => (
        <Tabs.Screen key={name} name={name} options={{ title, tabBarIcon: ({ color }) => (icone === "compte" ? <Avatar taille={24} couleur={color as string} /> : <Icone nom={icone} couleur={color as string} />) }} />
      ))}
    </Tabs>
  );
}
