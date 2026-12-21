import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type AppLanguage = 'en' | 'te';

const LANGUAGE_STORAGE_KEY = '@homeease/language';

const TRANSLATIONS: Record<AppLanguage, Record<string, string>> = {
  en: {
    brandName: 'HomeEase',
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
    unableToLoadServices: 'Unable to load services right now',
    apiErrorSubtitle: 'We could not reach HomeEase servers. Check your connection and try again.',
    pincodeUnavailableTitle: 'Services unavailable in your area',
    pincodeUnavailableSub: 'No active services found for this PIN code yet. Try another address.',
    changeLocation: 'Change Location',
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
    viewCart: 'View cart',
    serviceInCart: 'service selected',
    servicesInCart: 'services selected',
    selectLocation: 'Select Location',
    detectingLocation: 'Detecting...',
    detectingLocationSub: 'Detecting your service location...',
    tapToSelectLocation: 'Tap to select service location',
    exclusiveOffersTitle: 'Exclusive Offers & Passes',
    checkingOffers: 'Checking active offers...',
    exploreServicesTitle: 'Explore Services',
    recentlyBookedTitle: 'Recently Booked',
    copiedCode: 'COPIED',
    validOnBooking: 'Valid on your booking',
  },
  te: {
    brandName: 'హోమ్‌ఈజ్',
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
    unableToLoadServices: 'సేవలను లోడ్ చేయడం సాధ్యం కాలేదు',
    apiErrorSubtitle: 'సర్వర్‌కు కనెక్ట్ కాలేదు. దయచేసి ఇంటర్నెట్ తనిఖీ చేసి మళ్ళీ ప్రయత్నించండి.',
    pincodeUnavailableTitle: 'మీ ప్రాంతంలో సేవలు అందుబాటులో లేవు',
    pincodeUnavailableSub: 'ఈ పిన్‌కోడ్‌కు ప్రస్తుతం సేవలు లేవు. మరో చిరునామాను ఎంచుకోండి.',
    changeLocation: 'చిరునామా మార్చండి',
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
    viewCart: 'కార్ట్ చూడండి',
    serviceInCart: 'సేవ ఎంచుకోబడింది',
    servicesInCart: 'సేవలు ఎంచుకోబడ్డాయి',
    selectLocation: 'లొకేషన్ ఎంచుకోండి',
    detectingLocation: 'గుర్తిస్తోంది...',
    detectingLocationSub: 'మీ సర్వీస్ లొకేషన్ గుర్తిస్తోంది...',
    tapToSelectLocation: 'సర్వీస్ లొకేషన్ ఎంచుకోవడానికి నొక్కండి',
    exclusiveOffersTitle: 'ప్రత్యేక ఆఫర్లు & పాస్‌లు',
    checkingOffers: 'ఆఫర్లను తనిఖీ చేస్తోంది...',
    exploreServicesTitle: 'సేవలను అన్వేషించండి',
    recentlyBookedTitle: 'ఇటీవలి బుకింగ్స్',
    copiedCode: 'కాపీ అయింది',
    validOnBooking: 'మీ బుకింగ్‌పై వర్తిస్తుంది',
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
