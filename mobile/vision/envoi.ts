import { File, UploadType } from "expo-file-system";
import { type Api, cheminEnvoi, HORS_LIGNE, messageErreur, type Passage, type Test } from "./api";

/** Envoie le fichier vidéo tel quel, sans le charger en mémoire. */
export function envoyerVideo(api: Api, passage: Passage, uri: string, avancement: (part: number) => void) {
  const tache = new File(uri).createUploadTask(api.url + cheminEnvoi(passage), {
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

/** Envoie la photo de profil et donne sa nouvelle version. */
export async function envoyerPhoto(api: Api, uri: string): Promise<string> {
  const tache = new File(uri).createUploadTask(`${api.url}/api/compte/photo`, {
    uploadType: UploadType.BINARY_CONTENT,
    headers: { ...api.entetes, "Content-Type": "application/octet-stream" },
  });
  const reponse = await tache.uploadAsync().catch(() => {
    throw new Error(HORS_LIGNE);
  });
  if (reponse.status === 401) api.surDeconnexion();
  if (reponse.status >= 300) throw new Error(messageErreur(reponse.body));
  return JSON.parse(reponse.body).photo;
}

/** Copie locale d'une vidéo de joueur : elle ne doit pas rester sur le téléphone. */
export function supprimerFichier(uri: string) {
  try {
    new File(uri).delete();
  } catch {
    // Déjà supprimé.
  }
}
