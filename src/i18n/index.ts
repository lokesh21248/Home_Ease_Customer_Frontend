import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type AppLanguage = 'en' | 'te';

const LANGUAGE_STORAGE_KEY = '@homeease/language';

const TRANSLATIONS: Record<AppLanguage, Record<string, string>> = {
  en: {
    brandName: 'HomeEase',
    locating: 'Finding location…',
    chooseLocation: 'Select location',
    chooseAddress: 'Choose address',
    notifications: 'Notifications',
    exclusiveOffers: 'Exclusive Offers & Passes',
    couponHint: 'Use at checkout',
    copyOffer: 'Copy code',
    copyFailed: 'Copy this code manually',
    copied: 'Copied',
    exploreServices: 'Explore Services',
    priceDetails: 'Details',
    servicesError: 'Couldn’t load services. Please try again.',
    removeService: 'Remove from cart',
    viewCart: 'View cart',
    yourCart: 'Your cart',
    closeCart: 'Close cart',
    discount: 'Discount',
    heroTitle: 'Trusted Home Services at Your Doorstep',
    heroSubtitle: 'Pick a service, select date & time, and track your professional live.',
    searchPlaceholder: 'Search Fan Installation, Cleaning, Plumbing...',
    featuredServices: 'Featured Services',
    allServices: 'All Services',
    servicesSubtitle: 'Choose any service directly to book in simple steps',
    viewAll: 'View All',
    bookNow: 'Book Now',
    bookService: 'Book Service',
    bookInstant: 'Instant Service',
    bookInstantSub: 'Quick arrival',
    scheduleLater: 'Schedule Slot',
    scheduleLaterSub: 'Pick date & time',
    filterAll: 'All',
    filterInstant: 'Instant',
    filterScheduled: 'Scheduled',
    filterFeatured: 'Featured',
    startingFrom: 'From',
    perHour: '/ hr',
    mins: 'mins',
    stepService: 'Service',
    stepTime: 'Time',
    stepAddress: 'Address',
    stepConfirm: 'Confirm',
    serviceDetails: 'Service Details',
    whatsIncluded: "What's Included",
    whatsNotIncluded: "What's Not Included",
    serviceScopeNotSpecified: 'Not specified',
    excludedFromPriceHint: 'Not covered under the listed service price.',
    selectServiceDuration: 'Select Service Duration',
    howItWorks: 'How It Works',
    thingsToKnow: 'Important Notes',
    cancellationPolicy: 'Cancellation Policy',
    optionalAddons: 'Optional Add-ons',
    selectDuration: 'Select Duration',
    selectPackage: 'Select Package',
    quantity: 'Quantity',
    estimatedTotal: 'Estimated Total',
    proceedToDateTime: 'Continue to Date & Time',
    loadingServices: 'Loading available services...',
    noServicesFound: 'No services available right now',
    retry: 'Retry',
    languageLabel: 'Language',
    selectLanguageTitle: 'English / తెలుగు',
    currentlyUnavailable: 'Currently Unavailable',
    availableNow: 'Available today',
    verifiedProfessionals: 'Verified professionals • Transparent pricing',
    tabHome: 'Home',
    tabServices: 'Services',
    tabBookings: 'Bookings',
    tabWishlist: 'Wishlist',
    tabProfile: 'Profile',
    clearSearch: 'Clear search',
    emptySearchSub: 'Try another keyword or clear your filter to browse all services.',
    addToCart: 'Add to Cart',
    inCart: 'In Cart',
    viewCartCheckout: 'Continue',
    serviceInCart: 'service in cart',
    servicesInCart: 'services in cart',
  },
  te: {
    brandName: 'హోమ్‌ఈజ్',
    locating: 'ప్రాంతం వెతుకుతున్నాం…',
    chooseLocation: 'ప్రాంతం ఎంచుకోండి',
    chooseAddress: 'చిరునామా ఎంచుకోండి',
    notifications: 'నోటిఫికేషన్లు',
    exclusiveOffers: 'ప్రత్యేక ఆఫర్లు & పాస్‌లు',
    couponHint: 'చెల్లింపు సమయంలో వాడండి',
    copyOffer: 'కోడ్ కాపీ చేయండి',
    copyFailed: 'ఈ కోడ్‌ను నోట్ చేసుకోండి',
    copied: 'కాపీ అయింది',
    exploreServices: 'సేవలు చూడండి',
    priceDetails: 'వివరాలు',
    servicesError: 'సేవలు లోడ్ కాలేదు. మళ్లీ ప్రయత్నించండి.',
    removeService: 'కార్ట్‌ నుండి తీసివేయండి',
    viewCart: 'కార్ట్ చూడండి',
    yourCart: 'మీ కార్ట్',
    closeCart: 'కార్ట్ మూసివేయండి',
    discount: 'రాయితీ',
    heroTitle: 'మీ ఇంటి వద్దే నమ్మకమైన సేవలు',
    heroSubtitle: 'సేవను ఎంచుకోండి, సమయం ఎంచుకోండి, నిపుణుడిని లైవ్‌లో ట్రాక్ చేయండి.',
    searchPlaceholder: 'ఫ్యాన్ ఇన్‌స్టాలేషన్, క్లీనింగ్, ప్లంబింగ్ వెతకండి...',
    featuredServices: 'ప్రముఖ సేవలు',
    allServices: 'అన్ని సేవలు',
    servicesSubtitle: 'సులభమైన దశల్లో నేరుగా ఏదైనా సేవను బుక్ చేసుకోండి',
    viewAll: 'అన్నీ చూడండి',
    bookNow: 'ఇప్పుడే బుక్ చేయండి',
    bookService: 'సేవ బుక్ చేయండి',
    bookInstant: 'తక్షణ సేవ',
    bookInstantSub: 'త్వరగా వస్తారు',
    scheduleLater: 'సమయం ఎంచుకోండి',
    scheduleLaterSub: 'తేదీ & స్లాట్',
    filterAll: 'అన్నీ',
    filterInstant: 'తక్షణం',
    filterScheduled: 'షెడ్యూల్డ్',
    filterFeatured: 'ప్రముఖమైనవి',
    startingFrom: 'ప్రారంభం',
    perHour: '/ గంట',
    mins: 'నిమి.',
    stepService: 'సేవ',
    stepTime: 'సమయం',
    stepAddress: 'చిరునామా',
    stepConfirm: 'నిర్ధారణ',
    serviceDetails: 'సేవ వివరాలు',
    whatsIncluded: 'సేవలో ఏమి ఉంటాయి',
    whatsNotIncluded: 'సేవలో ఏమి ఉండవు',
    serviceScopeNotSpecified: 'పేర్కొనబడలేదు',
    excludedFromPriceHint: 'ఇచ్చిన సేవా ధరలో ఇవి భాగం కావు.',
    selectServiceDuration: 'సేవా వ్యవధిని ఎంచుకోండి',
    howItWorks: 'సేవ ఎలా జరుగుతుంది',
    thingsToKnow: 'ముఖ్య గమనికలు',
    cancellationPolicy: 'రద్దు విధానం',
    optionalAddons: 'అదనపు సేవలు',
    selectDuration: 'సమయ వ్యవధి ఎంచుకోండి',
    selectPackage: 'ప్యాకేజీ ఎంచుకోండి',
    quantity: 'సంఖ్య',
    estimatedTotal: 'అంచనా మొత్తం',
    proceedToDateTime: 'తేదీ & సమయానికి వెళ్ళండి',
    loadingServices: 'సేవలు లోడ్ అవుతున్నాయి...',
    noServicesFound: 'ప్రస్తుతం సేవలు అందుబాటులో లేవు',
    retry: 'మళ్ళీ ప్రయత్నించండి',
    languageLabel: 'భాష',
    selectLanguageTitle: 'English / తెలుగు',
    currentlyUnavailable: 'ప్రస్తుతం అందుబాటులో లేదు',
    availableNow: 'ఈరోజు అందుబాటులో ఉంది',
    verifiedProfessionals: 'ధృవీకరించబడిన నిపుణులు • స్పష్టమైన ధరలు',
    tabHome: 'హోమ్',
    tabServices: 'సేవలు',
    tabBookings: 'బుకింగ్స్',
    tabWishlist: 'విష్‌లిస్ట్',
    tabProfile: 'ప్రొఫైల్',
    clearSearch: 'శోధన క్లియర్ చేయండి',
    emptySearchSub: 'మరో పదంతో వెతకండి లేదా అన్ని సేవలను చూడండి.',
    addToCart: 'కార్ట్‌లో వేయండి',
    inCart: 'కార్ట్‌లో ఉంది',
    viewCartCheckout: 'కొనసాగండి',
    serviceInCart: 'సేవ కార్ట్‌లో ఉంది',
    servicesInCart: 'సేవలు కార్ట్‌లో ఉన్నాయి',
  },
};

interface LanguageContextValue {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => Promise<void>;
  toggleLanguage: () => Promise<void>;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  language: 'en',
  setLanguage: async () => {},
  toggleLanguage: async () => {},
  t: (key) => TRANSLATIONS.en[key] ?? key,
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>('en');

  useEffect(() => {
    AsyncStorage.getItem(LANGUAGE_STORAGE_KEY)
      .then((saved) => {
        if (saved === 'en' || saved === 'te') {
          setLanguageState(saved);
        }
      })
      .catch(() => {});
  }, []);

  const setLanguage = useCallback(async (lang: AppLanguage) => {
    setLanguageState(lang);
    try {
      await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    } catch {}
  }, []);

  const toggleLanguage = useCallback(async () => {
    const next: AppLanguage = language === 'en' ? 'te' : 'en';
    await setLanguage(next);
  }, [language, setLanguage]);

  const t = useCallback(
    (key: string) => TRANSLATIONS[language]?.[key] ?? TRANSLATIONS.en[key] ?? key,
    [language]
  );

  return React.createElement(
    LanguageContext.Provider,
    { value: { language, setLanguage, toggleLanguage, t } },
    children
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
