export const theme = {
  colors: {
    forest: "#103F39",
    gold: "#FFD688",
    mint: "#A9E5CB",
    primary: "#006959",
    primaryDark: "#06463E",
    primaryLight: "#DFF3EC",
    primaryMuted: "#B9DDD2",

    accent: "#F8C367",
    accentLight: "#FFF4DD",
    accentDark: "#84520D",
    accentMuted: "#F3D9A4",

    bg: "#F8F8F2",
    cream: "#F2F5EF",
    surface: "#FFFFFF",
    surfaceMuted: "#EDF2EC",
    card: "#FFFFFF",
    border: "#D7E2DB",
    borderLight: "#E5EBE4",
    borderDark: "#BCCDC3",

    ink: "#132F2C",
    inkMuted: "#536B65",
    inkSubtle: "#627873",
    inkLight: "#859892",

    success: "#15803D",
    successLight: "#ECFDF5",
    successBorder: "#A7F3D0",

    warning: "#84520D",
    warningLight: "#FFF8E1",
    warningBorder: "#F3D9A4",

    danger: "#C62828",
    dangerLight: "#FEF2F2",
    dangerBorder: "#FECACA",
    dangerMuted: "#FECACA",

    info: "#1D4ED8",
    infoLight: "#EFF6FF",
    infoBorder: "#BFDBFE",

    white: "#FFFFFF",
    black: "#000000",


    background: "#F8F8F2",
    surfaceVariant: "#EDF2EC",
    error: "#C62828"
  },

  typography: {
    display: { fontFamily: "serif", fontWeight: "700" as const, letterSpacing: -0.5 },
    eyebrow: { fontSize: 11, letterSpacing: 1.6, fontWeight: "800" as const },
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
      color: "#132F2C",
      letterSpacing: -0.4
    },
    h2: {
      fontSize: 20,
      fontWeight: "700" as const,
      color: "#132F2C",
      letterSpacing: -0.2
    },
    h3: {
      fontSize: 17,
      fontWeight: "700" as const,
      color: "#132F2C"
    },
    subtitle: {
      fontSize: 15,
      fontWeight: "600" as const,
      color: "#132F2C"
    },
    body: {
      fontSize: 14,
      fontWeight: "400" as const,
      color: "#132F2C"
    },
    bodySmall: {
      fontSize: 12,
      fontWeight: "400" as const,
      color: "#536B65"
    },
    caption: {
      fontSize: 11,
      fontWeight: "500" as const,
      color: "#627873"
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
    lg: 18,
    xl: 22,
    xxl: 28,
    full: 9999
  },

  press: {
    opacity: 0.88,
    scale: 0.98
  },

  shadows: {
    xs: {
      shadowColor: "#102F2A",
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.04,
      shadowRadius: 3,
      elevation: 1
    },
    sm: {
      shadowColor: "#102F2A",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 6,
      elevation: 2
    },
    md: {
      shadowColor: "#102F2A",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.09,
      shadowRadius: 12,
      elevation: 4
    },
    lg: {
      shadowColor: "#102F2A",
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.11,
      shadowRadius: 20,
      elevation: 8
    }
  },


  bg: "#F8F8F2",
  surface: "#FFFFFF",
  card: "#FFFFFF",
  ink: "#132F2C",
  muted: "#536B65",
  accent: "#006959",
  accentHover: "#06463E",
  accentLight: "#DFF3EC",
  border: "#D7E2DB",
  success: "#15803D",
  successLight: "#ECFDF5",
  warning: "#84520D",
  rose: "#C62828",
  roseLight: "#FEF2F2"
};

export type Theme = typeof theme;
