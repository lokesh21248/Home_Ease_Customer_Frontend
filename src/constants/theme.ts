/**
 * HomeEase Design System — Pronto-style premium blue & white theme.
 */

export const Colors = {
  // Brand — HomeEase Services-Only Blue (#155EEF) & White (#FFFFFF)
  primary: '#155EEF',
  primaryDark: '#0F46C4',
  primaryLight: '#3B7BFF',
  primaryFade: 'rgba(21, 94, 239, 0.10)',
  primaryFade2: 'rgba(21, 94, 239, 0.05)',

  // Accent
  accent: '#FF6B35',
  accentLight: 'rgba(255,107,53,0.12)',
  accentYellow: '#F59E0B',
  accentGreen: '#10B981',

  // Semantic
  success: '#15803D',
  successLight: '#DCFCE7',
  warning: '#B45309',
  warningLight: '#FEF3C7',
  error: '#B91C1C',
  errorLight: '#FEE2E2',
  info: '#155EEF',

  // Neutrals — Clean white & high-contrast slate
  background: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceLight: '#F8FAFC',
  surfaceDark: '#F1F5F9',
  card: '#FFFFFF',
  border: '#E2E8F0',
  borderLight: '#F1F5F9',
  borderActive: '#155EEF',
  divider: '#F1F5F9',

  // Text
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  textDisabled: '#CBD5E1',
  textOnPrimary: '#FFFFFF',
  textOnAccent: '#FFFFFF',
  textBlue: '#155EEF',

  // Overlay
  overlay: 'rgba(15, 23, 42, 0.45)',
  overlayLight: 'rgba(15, 23, 42, 0.12)',
  glassBg: 'rgba(255,255,255,0.95)',
  glassBorder: 'rgba(15,23,42,0.06)',

  // Status
  searching: '#D97706',
  accepted: '#155EEF',
  inProgress: '#155EEF',
  completed: '#15803D',
  cancelled: '#B91C1C',

  // Gradients
  gradientPrimary: ['#155EEF', '#0F46C4'] as const,
  gradientAccent: ['#FF6B35', '#FF8C00'] as const,
  gradientSuccess: ['#15803D', '#166534'] as const,
  gradientCard: ['#FFFFFF', '#F8FAFC'] as const,
  gradientBg: ['#FFFFFF', '#F8FAFC'] as const,
  gradientHero: ['#0F46C4', '#155EEF'] as const,
};

export const Typography = {
  fontFamily: {
    regular: 'Outfit_400Regular',
    medium: 'Outfit_500Medium',
    semiBold: 'Outfit_600SemiBold',
    bold: 'Outfit_700Bold',
    extraBold: 'Outfit_800ExtraBold',
  },
  fontSize: {
    xs: 10,
    sm: 12,
    base: 14,
    md: 16,
    lg: 18,
    xl: 20,
    '2xl': 24,
    '3xl': 28,
    '4xl': 32,
    '5xl': 38,
  },
  lineHeight: {
    tight: 1.2,
    normal: 1.5,
    relaxed: 1.75,
  },
  letterSpacing: {
    tight: -0.5,
    normal: 0,
    wide: 0.5,
    wider: 1,
    widest: 2,
  },
};

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 20,
  xl: 24,
  '2xl': 32,
  '3xl': 40,
  '4xl': 48,
  '5xl': 64,
};

export const BorderRadius = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  '2xl': 24,
  '3xl': 32,
  full: 9999,
};

export const Shadows = {
  xs: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 1,
  },
  sm: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  md: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
  lg: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.10,
    shadowRadius: 16,
    elevation: 6,
  },
  card: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 8,
    elevation: 3,
  },
  blue: {
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
};

export const Animation = {
  fast: 150,
  normal: 250,
  slow: 400,
  verySlow: 600,
};

export const Layout = {
  screenPadding: Spacing.base,
  cardPadding: Spacing.base,
  headerHeight: 60,
  tabBarHeight: 68,
  inputHeight: 52,
  buttonHeight: 54,
};
