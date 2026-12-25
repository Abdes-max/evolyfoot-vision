import { type FormEvent, useState } from "react";
import { api } from "./api";
import { Erreur, Page, texteErreur } from "./ui";

export function Connexion({ reussie }: { reussie: () => void }) {
  const [motDePasse, setMotDePasse] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await api.connexion(motDePasse);
      reussie();
    } catch (reason) {
      setError(texteErreur(reason));
      setBusy(false);
    }
  }
  return (
    <Page titre="Connexion" sous="L'accès est réservé aux éducateurs qui ont le mot de passe.">
      <form className="carte" onSubmit={submit}>
        <label>
          Mot de passe
          <input
            type="password"
            value={motDePasse}
            onChange={(e) => setMotDePasse(e.target.value)}
            maxLength={200}
            required
            autoFocus
            autoComplete="current-password"
          />
        </label>
        {error && <Erreur texte={error} />}
        <button className="principal" disabled={busy}>
          Se connecter
        </button>
      </form>
    </Page>
  );
}
