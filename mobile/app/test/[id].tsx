import { router, useLocalSearchParams } from "expo-router";
import { EcranTest } from "../../vision";

export default function Test() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <EcranTest id={id} supprime={() => router.back()} />;
}
