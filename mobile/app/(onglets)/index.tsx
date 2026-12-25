import { router, Stack } from "expo-router";
import { Pressable, Text } from "react-native";
import { EcranJoueurs } from "../vision";
import { colors } from "../vision/theme";

export default function Accueil() {
  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable accessibilityRole="button" hitSlop={12} onPress={() => router.push("/compte")} style={{ paddingHorizontal: 12 }}>
              <Text style={{ color: colors.primary, fontSize: 16, fontWeight: "800" }}>Mon compte</Text>
            </Pressable>
          ),
        }}
      />
      <EcranJoueurs ouvrirJoueur={(id) => router.push(`/joueur/${id}`)} />
    </>
  );
}
