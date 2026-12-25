import { File, UploadType } from "expo-file-system";
import { type Api, HORS_LIGNE, messageErreur, type Test } from "./api";

/** Envoie le fichier vidéo tel quel, sans le charger en mémoire. */
export function envoyerVideo(api: Api, joueurId: string, uri: string, avancement: (part: number) => void) {
  const tache = new File(uri).createUploadTask(`${api.url}/api/joueurs/${joueurId}/tests`, {
    uploadType: UploadType.BINARY_CONTENT,
    headers: { ...api.entetes, "Content-Type": "application/octet-stream" },
    onProgress: ({ bytesSent, totalBytes }) => totalBytes > 0 && avancement(bytesSent / totalBytes),
  });
  async function envoyer(): Promise<Test> {
    const reponse = await tache.uploadAsync().catch(() => {
      throw new Error(HORS_LIGNE);
    });
    if (reponse.status === 401) api.surDeconnexion();
    if (reponse.status >= 300) throw new Error(messageErreur(reponse.body));
    return JSON.parse(reponse.body);
  }
  return { fini: envoyer(), annuler: () => tache.cancel() };
}

/** Copie locale d'une vidéo de joueur : elle ne doit pas rester sur le téléphone. */
export function supprimerFichier(uri: string) {
  try {
    new File(uri).delete();
  } catch {
    // Déjà supprimé.
  }
}
