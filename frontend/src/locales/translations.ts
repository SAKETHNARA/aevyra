import type {LocaleCode} from '../types';

export interface TranslationDictionary {
  brandName: string;
  tagline: string;
  nav: {
    home: string;
    explore: string;
    planTrip: string;
    myTrips: string;
    memories: string;
    expenses: string;
    assistant: string;
    profile: string;
    settings: string;
    login: string;
    register: string;
    more: string;
  };
  hero: {
    kicker: string;
    headlinePrimary: string;
    headlineAccent: string;
    subheadline: string;
    searchPlaceholder: string;
    exploreBtn: string;
    planBtn: string;
  };
  sections: {
    extraordinaryEyebrow: string;
    extraordinaryTitle: string;
    extraordinarySubtitle: string;
    trendingTitle: string;
    trendingSubtitle: string;
    globeEyebrow: string;
    globeTitle: string;
    globeSubtitle: string;
    nearbyTitle: string;
    nearbySubtitle: string;
    weekendTitle: string;
    weekendSubtitle: string;
    demoBanner: string;
  };
}

export const TRANSLATIONS: Record<LocaleCode, TranslationDictionary> = {
  en: {
    brandName: 'Aevyra',
    tagline: 'The Art of Exploring.',
    nav: {
      home: 'Home',
      explore: 'Explore',
      planTrip: 'Plan Trip',
      myTrips: 'My Trips',
      memories: 'Memories',
      expenses: 'Expenses',
      assistant: 'AI Assistant',
      profile: 'Profile',
      settings: 'Settings',
      login: 'Sign In',
      register: 'Register',
      more: 'More',
    },
    hero: {
      kicker: 'THE ART OF EXPLORING.',
      headlinePrimary: 'INDIA',
      headlineAccent: 'Beyond the Ordinary.',
      subheadline: 'Every journey begins with curiosity.',
      searchPlaceholder: 'Manali, Ladakh, Jaipur, Munnar, Goa...',
      exploreBtn: 'Explore Destinations',
      planBtn: 'Plan My Journey',
    },
    sections: {
      extraordinaryEyebrow: 'Demonstration Showcase · Curated Landscapes',
      extraordinaryTitle: 'Extraordinary India',
      extraordinarySubtitle:
        'High-altitude passes, sandstone citadels, emerald tea valleys, and quiet southern coves.',
      trendingTitle: 'Trending Destinations',
      trendingSubtitle:
        'Demonstration routes across India’s mountains, heritage corridors, and coastlines.',
      globeEyebrow: 'Interactive Geography · Lazy-Loaded 3D Earth',
      globeTitle: 'Explore India in a New Dimension.',
      globeSubtitle:
        'Orbit the subcontinent, inspect illustrative overland & air corridors, and trace featured Indian destinations.',
      nearbyTitle: 'Nearby Escapes',
      nearbySubtitle:
        'Demonstration regional trailheads and curated surroundings (no live GPS tracking active).',
      weekendTitle: 'Weekend Getaways',
      weekendSubtitle:
        'Short 2 to 3 day demonstration circuits designed around unhurried travel pacing.',
      demoBanner:
        'Demonstration Content · Sample Indian routes & INR estimates shown for Phase 1 preview',
    },
  },
  hi: {
    brandName: 'Aevyra',
    tagline: 'खोजने की कला।',
    nav: {
      home: 'होम',
      explore: 'खोजें',
      planTrip: 'यात्रा योजना',
      myTrips: 'मेरी यात्राएं',
      memories: 'यादें',
      expenses: 'खर्च',
      assistant: 'एआई सहायक',
      profile: 'प्रोफ़ाइल',
      settings: 'सेटिंग्स',
      login: 'लॉगिन',
      register: 'रजिस्टर',
      more: 'अधिक',
    },
    hero: {
      kicker: 'खोजने की कला।',
      headlinePrimary: 'भारत',
      headlineAccent: 'असाधारण से परे।',
      subheadline: 'हर यात्रा जिज्ञासा से शुरू होती है।',
      searchPlaceholder: 'मनाली, लद्दाख, जयपुर, मुन्नार, गोवा...',
      exploreBtn: 'गंतव्य देखें',
      planBtn: 'मेरी यात्रा की योजना बनाएं',
    },
    sections: {
      extraordinaryEyebrow: 'नमूना संग्रह · चुनिंदा भूदृश्य',
      extraordinaryTitle: 'असाधारण भारत',
      extraordinarySubtitle:
        'ऊँचे हिमालयी दर्रे, ऐतिहासिक किले, चाय बागान और शांत दक्षिणी तट।',
      trendingTitle: 'लोकप्रिय गंतव्य',
      trendingSubtitle: 'भारत के विविध भूगोल को दर्शाने वाले नमूना यात्रा मार्ग।',
      globeEyebrow: 'इंटरैक्टिव भूगोल · 3D पृथ्वी दृश्य',
      globeTitle: 'नए आयाम में भारत को जानें।',
      globeSubtitle:
        'उपमहाद्वीप का 3D दृश्य देखें और प्रमुख भारतीय गंतव्यों के बीच मार्ग समझें।',
      nearbyTitle: 'आसपास के आकर्षण',
      nearbySubtitle: 'क्षेत्रीय आकर्षणों की नमूना सूची (लाइव GPS सक्रिय नहीं है)।',
      weekendTitle: 'सप्ताहांत की संक्षिप्त यात्राएं',
      weekendSubtitle: 'सुकून भरी यात्रा के लिए 2 से 3 दिन के नमूना मार्ग।',
      demoBanner: 'नमूना सामग्री · चरण 1 पूर्वावलोकन के लिए सांकेतिक यात्रा डेटा दिखाया गया है',
    },
  },
  te: {
    brandName: 'Aevyra',
    tagline: 'అన్వేషణ కళ.',
    nav: {
      home: 'హోమ్',
      explore: 'అన్వేషించండి',
      planTrip: 'ప్రయాణ ప్రణాళిక',
      myTrips: 'నా ప్రయాణాలు',
      memories: 'జ్ఞాపకాలు',
      expenses: 'ఖర్చులు',
      assistant: 'ఏఐ సహాయకుడు',
      profile: 'ప్రొఫైల్',
      settings: 'సెట్టింగ్స్',
      login: 'లాగిన్',
      register: 'నమోదు',
      more: 'మరిన్ని',
    },
    hero: {
      kicker: 'అన్వేషణ కళ.',
      headlinePrimary: 'భారతదేశం',
      headlineAccent: 'అసాధారణానికి మించి.',
      subheadline: 'ప్రతి ప్రయాణం ఆసక్తితో మొదలవుతుంది.',
      searchPlaceholder: 'మనాలి, లడఖ్, జైపూర్, మున్నార్, గోవా...',
      exploreBtn: 'ప్రదేశాలను చూడండి',
      planBtn: 'నా ప్రయాణాన్ని ప్లాన్ చేయండి',
    },
    sections: {
      extraordinaryEyebrow: 'నమూనా ప్రదర్శన · ప్రత్యేక ప్రాంతాలు',
      extraordinaryTitle: 'అసాధారణ భారతదేశం',
      extraordinarySubtitle:
        'హిమాలయ మార్గాలు, చారిత్రక కోటలు, తేయాకు లోయలు మరియు ప్రశాంత తీరాలు.',
      trendingTitle: 'ప్రసిద్ధ ప్రదేశాలు',
      trendingSubtitle: 'భారతదేశ వైవిధ్యాన్ని చూపే నమూనా ప్రయాణ మార్గాలు.',
      globeEyebrow: 'ఇంటరాక్టివ్ భూగోళం · 3D భూమి వీక్షణ',
      globeTitle: 'కొత్త కోణంలో భారతదేశాన్ని అన్వేషించండి.',
      globeSubtitle:
        'భారత ఉపఖండాన్ని 3Dలో తిప్పి చూడండి మరియు ప్రముఖ గమ్యస్థానాల మార్గాలను పరిశీలించండి.',
      nearbyTitle: 'సమీప విహార ప్రదేశాలు',
      nearbySubtitle: 'ప్రాంతీయ ఆకర్షణల నమూనా వివరాలు (లైవ్ GPS సక్రియంగా లేదు).',
      weekendTitle: 'వారాంతపు విహార యాత్రలు',
      weekendSubtitle: 'ప్రశాంతమైన ప్రయాణం కోసం 2 నుండి 3 రోజుల నమూనా ప్రణాళికలు.',
      demoBanner: 'నమూనా సమాచారం · దశ 1 ప్రివ్యూ కోసం సాంపిల్ డేటా చూపబడింది',
    },
  },
};
