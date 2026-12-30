// Même rendu que le site, qui sert de modèle : valeurs de web/src/style.css. Un changement d'apparence se fait des deux côtés.
// Mêmes noms que `@evolyfoot/design-tokens` : à l'intégration dans EvolyFoot, ils se branchent sur ceux de ce paquet.
export const colors = {
  ink: "#ffffff",
  muted: "#b7abcf",
  /** Texte discret posé sur la photo de connexion. */
  mutedOnPhoto: "#e6dff3",
  paper: "#0b0418",
  bar: "#120823",
  surface: "#160c2a",
  line: "#38295a",
  primary: "#ff70b8",
  action: "#d9127a",
  actionInk: "#ffffff",
  /** Fond des boutons secondaires, posé sur la nuit violette. */
  veil: "#ffffff0a",
  violet: "#8b5cf6",
  grass: "#1f1140",
  warn: "#fbbf24",
  warnSoft: "#2b1d12",
  danger: "#ff8a8a",
  dangerSoft: "#34101f",
  dangerInk: "#2a0a0d",
  success: "#4ade80",
  orange: "#ff9147",
} as const;
/** Une police par graisse : `fontWeight` ne s'applique pas à une police embarquée. */
export const fonts = { display: "BarlowCondensed-Bold", text: "Manrope-Regular", semi: "Manrope-SemiBold", bold: "Manrope-Bold" } as const;
export const radii = { sm: 12, md: 14, lg: 18, pill: 999 } as const;
export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
