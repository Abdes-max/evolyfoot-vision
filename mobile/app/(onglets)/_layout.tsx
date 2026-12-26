import { Tabs } from "expo-router";
import { colors } from "../../vision/theme";

/** Le menu du bas est dessiné par l'écran racine : il reste visible sur toutes les pages. */
export default function Onglets() {
  return (
    <Tabs tabBar={() => null} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.paper } }}>
      {["index", "exercices", "joueurs", "compte"].map((name) => (
        <Tabs.Screen key={name} name={name} />
      ))}
    </Tabs>
  );
}
