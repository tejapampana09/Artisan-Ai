export const theme = {
  colors: {
    primary: "#9F3C16", // Terracotta Heritage
    primaryDark: "#7B2E10",
    primaryLight: "#FBF0EA",
    primaryMuted: "#E8C7B6",

    accent: "#E09F3E", // Heritage Warm Amber
    accentLight: "#FFF6E5",
    accentDark: "#835500",
    accentMuted: "#F3D9A4",

    bg: "#FCF9F8", // Warm Linen (DESIGN.md)
    cream: "#FAF7F2", // Soft Input Cream
    surface: "#FFFFFF",
    surfaceMuted: "#F6F0E8",
    card: "#FFFFFF",
    border: "#E8DDD2",
    borderLight: "#F2EAE1",
    borderDark: "#D6C8BC",

    ink: "#1C1917", // Warm Charcoal Text
    inkMuted: "#6B5B51", // Earthy Grey
    inkSubtle: "#8A726A",
    inkLight: "#A89A92",

    success: "#15803D", // Heritage Emerald
    successLight: "#ECFDF5",
    successBorder: "#A7F3D0",

    warning: "#835500", // Warm Amber
    warningLight: "#FFF8E1",
    warningBorder: "#F3D9A4",

    danger: "#C62828", // Warm Crimson
    dangerLight: "#FEF2F2",
    dangerBorder: "#FECACA",
    dangerMuted: "#FECACA",

    info: "#1D4ED8", // Crisp Indigo
    infoLight: "#EFF6FF",
    infoBorder: "#BFDBFE",

    white: "#FFFFFF",
    black: "#000000",

    // Aliases
    background: "#FCF9F8",
    surfaceVariant: "#F6F0E8",
    error: "#C62828"
  },

  typography: {
    sizes: {
      xs: 11,
      sm: 12,
      md: 14,
      base: 15,
      lg: 17,
      xl: 20,
      xxl: 24,
      display: 30
    },
    weights: {
      regular: "400" as const,
      medium: "500" as const,
      semibold: "600" as const,
      bold: "700" as const,
      extrabold: "800" as const,
      black: "900" as const
    },
    lineHeights: {
      tight: 1.15,
      normal: 1.35,
      relaxed: 1.5
    },
    h1: {
      fontSize: 24,
      fontWeight: "800" as const,
      color: "#1C1917",
      letterSpacing: -0.4
    },
    h2: {
      fontSize: 20,
      fontWeight: "700" as const,
      color: "#1C1917",
      letterSpacing: -0.2
    },
    h3: {
      fontSize: 17,
      fontWeight: "700" as const,
      color: "#1C1917"
    },
    subtitle: {
      fontSize: 15,
      fontWeight: "600" as const,
      color: "#1C1917"
    },
    body: {
      fontSize: 14,
      fontWeight: "400" as const,
      color: "#1C1917"
    },
    bodySmall: {
      fontSize: 12,
      fontWeight: "400" as const,
      color: "#6B5B51"
    },
    caption: {
      fontSize: 11,
      fontWeight: "500" as const,
      color: "#8A726A"
    }
  },

  spacing: {
    xxs: 2,
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    xxl: 24,
    xxxl: 32
  },

  radius: {
    xs: 6,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    xxl: 24,
    full: 9999
  },

  press: {
    opacity: 0.88,
    scale: 0.98
  },

  shadows: {
    xs: {
      shadowColor: "#2A1E17",
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.04,
      shadowRadius: 3,
      elevation: 1
    },
    sm: {
      shadowColor: "#2A1E17",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 6,
      elevation: 2
    },
    md: {
      shadowColor: "#2A1E17",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.09,
      shadowRadius: 12,
      elevation: 4
    },
    lg: {
      shadowColor: "#2A1E17",
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.14,
      shadowRadius: 20,
      elevation: 8
    }
  },

  // Backward compatibility convenience properties
  bg: "#FCF9F8",
  surface: "#FFFFFF",
  card: "#FFFFFF",
  ink: "#1C1917",
  muted: "#6B5B51",
  accent: "#9F3C16",
  accentHover: "#7B2E10",
  accentLight: "#FBF0EA",
  border: "#E8DDD2",
  success: "#15803D",
  successLight: "#ECFDF5",
  warning: "#835500",
  rose: "#C62828",
  roseLight: "#FEF2F2"
};

export type Theme = typeof theme;
