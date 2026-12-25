// Charte Vision : mêmes noms, polices et arrondis que `@evolyfoot/design-tokens`, couleurs violet et magenta du site
// (web/src/style.css). À l'intégration dans EvolyFoot, ces noms se branchent sur ceux de ce paquet.
export const colors = {
  ink: "#ffffff",
  muted: "#b7abcf",
  paper: "#0b0418",
  bar: "#120823",
  surface: "#160c2a",
  highlight: "#3a0a40",
  line: "#38295a",
  primary: "#ff70b8",
  primarySoft: "#2f1145",
  action: "#d9127a",
  actionInk: "#ffffff",
  violet: "#8b5cf6",
  warn: "#fbbf24",
  warnSoft: "#2b1d12",
  danger: "#ff8a8a",
  dangerSoft: "#34101f",
  success: "#4ade80",
  orange: "#ff9147",
} as const;
export const fonts = { display: "BarlowCondensed-ExtraBold" } as const;
export const radii = { sm: 10, md: 18, lg: 28, pill: 999 } as const;
export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
