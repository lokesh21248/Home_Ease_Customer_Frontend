export const HomeColors = {
  primaryBlue: '#075EE7',
  darkNavy: '#0C1734',
  secondaryGray: '#5B677D',
  lightGray: '#94A3B8',
  lightBackground: '#FAFBFD',
  cardBorder: '#E6ECF5',
  white: '#FFFFFF',
  activeBlue: '#075EE7',
  selectedGreen: '#16A34A',
  inactiveDot: '#CBD5E1',
  notificationRed: '#EF4444',
  translucentWhite: 'rgba(255, 255, 255, 0.16)',
  borderTranslucent: 'rgba(255, 255, 255, 0.28)',
};

export interface CategoryItem {
  key?: string;
  id: string;
  name: string;
  image: any;
}

export interface PopularServiceItem {
  key?: string;
  id: string; // Category ID for navigation
  subServiceId?: string;
  name: string;
  price?: number;
  image: any;
}

export const CATEGORIES_DATA: CategoryItem[] = [];

export const POPULAR_SERVICES_DATA: PopularServiceItem[] = [];


