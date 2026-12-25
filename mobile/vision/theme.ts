// Mêmes noms et mêmes valeurs que le thème sombre de `@evolyfoot/design-tokens` : à l'intégration dans EvolyFoot,
// ce fichier se remplace par une simple réexportation de ce paquet.
export const colors = {
  ink: "#f4f6f9",
  muted: "#8b96a8",
  paper: "#0a0e15",
  surface: "#121924",
  line: "#232c3c",
  primary: "#3ec6f5",
  primarySoft: "#0f2233",
  primaryInk: "#062330",
  warn: "#ffb073",
  warnSoft: "#3a2416",
  danger: "#ff8080",
  dangerSoft: "#3a1a20",
  success: "#34d399",
  lime: "#c6ff3d",
  orange: "#ffb073",
} as const;
export const fonts = { display: "BarlowCondensed-ExtraBold" } as const;
export const radii = { sm: 10, md: 18, lg: 28, pill: 999 } as const;
export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
