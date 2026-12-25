import { type Api, HORS_LIGNE, messageErreur, type Test } from "./api";

/** Version navigateur, pour les essais : `uri` est une adresse blob. */
export function envoyerVideo(api: Api, joueurId: string, uri: string, avancement: (part: number) => void) {
  const requete = new XMLHttpRequest();
  async function envoyer(): Promise<Test> {
    const video = await (await fetch(uri)).blob();
    return new Promise((resolve, reject) => {
      requete.upload.onprogress = (e) => e.lengthComputable && avancement(e.loaded / e.total);
      requete.onload = () => {
        if (requete.status === 401) api.surDeconnexion();
        if (requete.status < 300) resolve(JSON.parse(requete.responseText));
        else reject(new Error(messageErreur(requete.responseText)));
      };
      requete.onerror = () => reject(new Error(HORS_LIGNE));
      requete.open("POST", `${api.url}/api/joueurs/${joueurId}/tests`);
      for (const [nom, valeur] of Object.entries(api.entetes)) requete.setRequestHeader(nom, valeur);
      requete.send(video);
    });
  }
  return { fini: envoyer(), annuler: () => requete.abort() };
}

export function supprimerFichier(uri: string) {
  URL.revokeObjectURL(uri);
}
