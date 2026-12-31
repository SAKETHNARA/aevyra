export type ThemeMode = 'light' | 'dark' | 'system';

export type PaletteId = 'imperial' | 'himalayan' | 'sandstone' | 'monsoon' | 'ladakh';

export type LocaleCode = 'en' | 'hi' | 'te';

export type MotionQuality = 'auto' | 'full' | 'lightweight' | 'reduced';

export interface ThemePreferences {
  mode: ThemeMode;
  palette: PaletteId;
  reducedMotion: boolean;
  motionQuality?: MotionQuality;
  highContrast: boolean;
  enable3D: boolean;
  syncAccountId?: string | null;
}

export type DestinationCategory =
  | 'Mountains'
  | 'Heritage'
  | 'Coastal'
  | 'Tea & Hills'
  | 'High-Altitude'
  | 'Urban Culture';

export interface Destination {
  id: string;
  name: string;
  state: string;
  region: 'North' | 'South' | 'West' | 'North-East' | 'Deccan';
  category: DestinationCategory;
  tagline: string;
  description: string;
  bestSeason: string;
  sampleDailyEstimateInr: string;
  elevationLabel: string;
  coordinates: {
    lat: number;
    lng: number;
  };
  imageUrl?: string;
  illustrationVariant?: 'hyderabad' | 'coorg' | 'udaipur' | 'rishikesh';
  highlights: string[];
  nearbyAttractions: string[];
  isTrending?: boolean;
  isWeekendGetaway?: boolean;
}

export type TransportMode = 'Train' | 'Flight' | 'Car' | 'Bike' | 'Bus';

export type PlanningMode = 'auto' | 'manual';

export interface PlanningPreferences {
  preserveStopOrder?: boolean;
  maxStopsPerDay?: number;
}
export interface TripPlanFormValues extends PlanningPreferences {
  hotelPerNightInr?: number;
  startingLocation: string;
  destinations: string[];
  startDate: string;
  endDate: string;
  travellers: number;
  totalBudgetInr: number;
  transport: TransportMode;
  interests: string[];
  foodPreference: string;
  dailyStartTime: string;
  dailyEndTime: string;
  planningMode: PlanningMode;
}

export type TripEntrySource =
  | 'home'
  | 'explore'
  | 'search'
  | 'map-marker'
  | 'nearby'
  | 'place-panel'
  | 'saved'
  | 'itinerary'
  | 'assistant'
  | 'trips';

export type ActivityPriority = 'must_visit' | 'high' | 'normal' | 'optional';

export type ActivityKind = 'attraction' | 'meal' | 'rest' | 'custom' | 'transit';

export interface ItineraryActivity {
  id: string;
  placeId?: string;
  title: string;
  location: string;
  arrivalTime: string;
  departureTime: string;
  durationMinutes: number;
  estimatedExpenseInr: number;
  category: string;
  notes: string;
  mandatory?: boolean;
  priority?: ActivityPriority;
  completed?: boolean;
  locked?: boolean;
  fixedTime?: boolean;
  transportMode?: TransportMode;
  activityKind?: ActivityKind;
  travelFromPrevKm?: number;
  travelFromPrevMinutes?: number;
  travelDataSource?: 'verified_route' | 'unavailable';
  googleMapsUrl?: string;
  openingHours?: string[];
  openNow?: boolean;
  addedFrom?: TripEntrySource;
  addedAt?: string;
  coordinates: {
    lat: number;
    lng: number;
  };
}

export interface ItineraryDay {
  id?: string;
  dayNumber: number;
  title: string;
  destinationName: string;
  dateIso?: string;
  locked?: boolean;
  activities: ItineraryActivity[];
}

export type TripStatus = 'upcoming' | 'active' | 'completed' | 'shared';

export interface TripMemberRecord {
  id: string;
  name: string;
  role: 'organizer' | 'companion';
}

export interface GuestSyncMetadata {
  guestId: string;
  ownerAccountId: string | null;
  mergeStatus: 'local_only' | 'ready_for_merge';
  schemaVersion: number;
  lastModifiedAt: string;
}

export interface TripItinerary extends PlanningPreferences {
  id: string;
  /** Set only when this trip was created during an authenticated session. */
  cloudOwnerId?: string;
  title: string;
  startingLocation: string;
  destinations: string[];
  routeLabel: string;
  startDate: string;
  endDate: string;
  status: TripStatus;
  travellers: number;
  budgetInr: number;
  transportMode?: TransportMode;
  planningMode: PlanningMode;
  dailyStartTime: string;
  dailyEndTime: string;
  interests: string[];
  foodPreference: string;
  isCurrentDraft?: boolean;
  isArchived?: boolean;
  isSampleDemo?: boolean;
  imageUrl?: string;
  illustrationVariant?: 'hyderabad' | 'coorg';
  members: TripMemberRecord[];
  days: ItineraryDay[];
  createdAt: string;
  updatedAt: string;
  revision: number;
}

export interface ItineraryPlaceCandidate {
  placeId: string;
  name: string;
  location: string;
  lat: number;
  lng: number;
  category: string;
  notes?: string;
  googleMapsUrl?: string;
  openingHours?: string[];
  openNow?: boolean;
  recommendedDurationMinutes?: number;
  estimatedExpenseInr?: number;
  sourceSurface?: TripEntrySource;
}

export type SchedulingWarningSeverity = 'info' | 'warning';

export type SchedulingWarningCode =
  | 'overlap'
  | 'opening_hours'
  | 'insufficient_time'
  | 'exceeds_trip_duration';

export interface SchedulingWarning {
  code: SchedulingWarningCode;
  severity: SchedulingWarningSeverity;
  title: string;
  message: string;
  suggestedArrivalTime?: string;
  suggestedDepartureTime?: string;
}

export type ScheduleIssueSeverity = 'error' | 'warning' | 'info';

export type ScheduleIssueBasis = 'verified' | 'estimate';

export type ScheduleIssueCode =
  | 'overlap'
  | 'invalid_time_date'
  | 'opening_hours'
  | 'missing_travel_info'
  | 'busy_day'
  | 'insufficient_break'
  | 'outside_daily_hours'
  | 'budget_overrun';

export interface ItineraryIssue {
  id: string;
  code: ScheduleIssueCode;
  severity: ScheduleIssueSeverity;
  basis: ScheduleIssueBasis;
  dayNumber?: number;
  activityId?: string;
  title: string;
  message: string;
}

export interface DayScheduleStats {
  dayNumber: number;
  activityCount: number;
  completedCount: number;
  lockedCount: number;
  mandatoryCount: number;
  plannedVisitMinutes: number;
  remainingFreeMinutes: number;
  estimatedExpenseInr: number;
  verifiedTravelKm: number | null;
  verifiedTravelMinutes: number | null;
  verifiedLegs: number;
  totalLegs: number;
  issues: ItineraryIssue[];
}

export interface TripSummaryMetrics {
  dayCount: number;
  totalActivities: number;
  completedCount: number;
  lockedCount: number;
  mandatoryCount: number;
  totalEstimatedInr: number;
  budgetInr: number;
  budgetDeltaInr: number;
  budgetOverrun: boolean;
  plannedVisitMinutes: number;
  remainingFreeMinutes: number;
  verifiedTravelKm: number | null;
  verifiedTravelMinutes: number | null;
  verifiedLegs: number;
  totalLegs: number;
  issues: ItineraryIssue[];
  dayStats: Record<number, DayScheduleStats>;
}

export interface DuplicateItineraryMatch {
  tripId: string;
  tripTitle: string;
  dayNumber: number;
  dayTitle: string;
  activityId: string;
  arrivalTime: string;
  departureTime: string;
  mandatory?: boolean;
}

export interface TripSummary {
  id: string;
  title: string;
  routeLabel: string;
  dateRange: string;
  status: TripStatus;
  travellers: number;
  budgetInr: number;
  imageUrl?: string;
  illustrationVariant?: 'hyderabad' | 'coorg';
  collaborators: string[];
  isSampleDemo: boolean;
}

export interface MemoryItem {
  id: string;
  tripId?: string;
  tripTitle: string;
  dayNumber: number;
  location: string;
  caption: string;
  mediaType: 'photo' | 'video';
  imageUrl?: string;
  illustrationVariant?: Destination['illustrationVariant'];
  capturedLabel: string;
  capturedAtIso?: string;
  isSampleDemo?: boolean;
  storageState?: 'local' | 'uploading' | 'cloud' | 'failed';
  cloudDriveFileId?: string;
  cloudFileName?: string;
  cloudByteSize?: number;
}

export interface ExpenseEntry {
  id: string;
  tripId?: string;
  title: string;
  category: 'Stay' | 'Transit' | 'Food' | 'Activities' | 'Gear';
  budgetCategory?: BudgetCategoryId;
  amountInr: number;
  paidBy: string;
  paidByMemberId?: string;
  dayNumber: number;
  createdAtIso?: string;
  isSampleDemo?: boolean;
  splitMethod?: GroupSplitMethod;
  participantNames?: string[];
  customSharesPaise?: Record<string, number>;
  customPercentages?: Record<string, number>;
}

export type NearbyCategoryId =
  | 'all'
  | 'historical'
  | 'temples_spiritual'
  | 'mountains_hills'
  | 'beaches'
  | 'waterfalls'
  | 'forests_wildlife'
  | 'museums'
  | 'adventure'
  | 'theme_parks'
  | 'gardens_parks'
  | 'shopping'
  | 'local_food'
  | 'cultural'
  | 'scenic_viewpoints'
  | 'camping'
  | 'festivals_events'
  | 'hidden_gems';

export type NearbySortOption = 'recommended' | 'distance' | 'rating' | 'popularity';

export type NearbyEntryCostFilter = 'any' | 'free' | 'budget' | 'moderate' | 'premium';

export type NearbyDurationFilter = 'any' | 'quick' | 'half_day' | 'full_day';

export interface NearbyAnchor {
  id: string;
  name: string;
  subtitle?: string;
  lat: number;
  lng: number;
  source: 'curated' | 'searched' | 'gps' | 'map_area';
}

export interface NearbyAttractionPhoto {
  uri: string;
  attribution?: string;
}

export interface NearbyAttractionReview {
  authorName: string;
  rating?: number;
  relativeTime?: string;
  text: string;
}

export interface NearbyAttractionBriefSource {
  title: string;
  uri: string;
}

export interface NearbyAttraction {
  id: string;
  name: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  distanceKm: number;
  categoryLabel: string;
  matchedCategories: NearbyCategoryId[];
  types: string[];
  rating?: number;
  userRatingCount?: number;
  openNow?: boolean;
  openingHours?: string[];
  businessStatus?: string;
  priceTier?: 'free' | 'budget' | 'moderate' | 'premium';
  entryFeeLabel?: string;
  estimatedVisitDurationLabel?: string;
  durationBucket?: Exclude<NearbyDurationFilter, 'any'>;
  shortDescription?: string;
  photos?: NearbyAttractionPhoto[];
  reviews?: NearbyAttractionReview[];
  goodForChildren?: boolean;
  wheelchairAccessible?: boolean;
  googleMapsUrl: string;
  externalMapUrl?: string;
  externalMapLabel?: string;
  websiteUrl?: string;
  nationalPhoneNumber?: string;
  source: 'google_places' | 'osm' | 'curated_demo';
  sourceAttribution?: string;
  osmType?: 'node' | 'way' | 'relation';
  osmId?: string;
  alternativeName?: string;
  subcategory?: string;
  detailsLoaded?: boolean;
  liveOverview?: string;
  liveTimings?: string;
  liveEventsNow?: string;
  liveSources?: NearbyAttractionBriefSource[];
  liveBriefLoading?: boolean;
}

export interface NearbyFilterState {
  category: NearbyCategoryId;
  radiusKm: number;
  sortBy: NearbySortOption;
  maxDistanceKm: number | null;
  minRating: number | null;
  openNowOnly: boolean;
  freeEntryOnly: boolean;
  entryCost: NearbyEntryCostFilter;
  familyFriendlyOnly: boolean;
  adventureOnly: boolean;
  accessibleOnly: boolean;
  duration: NearbyDurationFilter;
  mustVisitOnly: boolean;
  hiddenGemsOnly: boolean;
}

export type PlaceDataOrigin =
  | 'google_places'
  | 'osm'
  | 'curated_demo'
  | 'itinerary_stop'
  | 'saved_reference';

export interface PlacePhotoItem {
  uri: string;
  attribution?: string;
  sourceLabel?: string;
}

export interface PlaceReviewItem {
  authorName: string;
  rating?: number;
  relativeTime?: string;
  text: string;
}

export interface PlaceNearbyBucketItem {
  id: string;
  name: string;
  categoryLabel: string;
  address?: string;
  distanceKm: number;
  rating?: number;
  userRatingCount?: number;
  openNow?: boolean;
  lat: number;
  lng: number;
  googleMapsUrl: string;
  source: 'google_places' | 'curated_demo';
}

export interface PlaceNearbyBucketsState {
  status: 'idle' | 'loading' | 'loaded' | 'unavailable' | 'quota_exceeded' | 'offline';
  error?: string;
  attractions: PlaceNearbyBucketItem[];
  restaurants: PlaceNearbyBucketItem[];
  hotels: PlaceNearbyBucketItem[];
  transit: PlaceNearbyBucketItem[];
  fetchedAt?: string;
}

export interface PlaceTravelRouteResult {
  distanceKm: number;
  durationText: string;
  travelMode: 'DRIVING' | 'TRANSIT';
  fetchedAt: string;
}

export interface PlaceTravelSummaryState {
  startingLocationName: string;
  startingCoords?: {lat: number; lng: number};
  straightLineDistanceKm?: number;
  verifiedRoute?: PlaceTravelRouteResult | null;
  routeStatus: 'idle' | 'loading' | 'verified' | 'unavailable' | 'quota_exceeded' | 'offline';
  routeStatusMessage?: string;
  supportedTransportOptions: string[];
  estimatedTravelExpensesInr?: string;
  transportExpenseSource: 'unavailable' | 'curated_demo' | 'editorial_guidance';
}

export interface PlaceAiEditorialContent {
  historicalSignificance?: string;
  whySpecial?: string;
  thingsToDo?: string[];
  photographyOpportunities?: string;
  localCulture?: string;
  travelTips?: string[];
  safetyConsiderations?: string;
  recommendedVisitDuration?: string;
  bestSeason?: string;
  bestTimeOfDay?: string;
  advanceBookingGuidance?: string;
  permitGuidance?: string;
  visitorRestrictions?: string;
  entryFeeGuidance?: string;
  suitableTravellers?: string[];
  supportedTransportOptions?: string[];
}

export interface PlaceIntelligenceState {
  loading: boolean;
  aiStatus: 'idle' | 'available' | 'quota_exceeded' | 'unavailable' | 'error';
  aiError?: string;
  fetchedAt?: string;
  wikipedia?: {
    summary: string;
    title?: string;
    uri?: string;
  } | null;
  aiEditorial?: PlaceAiEditorialContent | null;
}

export type PlaceIncorrectIssueCategory =
  | 'hours'
  | 'closed'
  | 'pricing'
  | 'address'
  | 'other';

export interface PlaceIncorrectReport {
  id: string;
  placeId: string;
  placeName: string;
  category: PlaceIncorrectIssueCategory;
  details: string;
  createdAt: string;
}

export interface PlaceInfoSubject {
  id: string;
  googlePlaceId?: string;
  origin: PlaceDataOrigin;
  originLabel: string;
  name: string;
  category: string;
  formattedAddress: string;
  city?: string;
  state?: string;
  region?: string;
  lat?: number;
  lng?: number;
  rating?: number;
  userRatingCount?: number;
  websiteUrl?: string;
  nationalPhoneNumber?: string;
  googleMapsUrl: string;
  externalMapUrl?: string;
  externalMapLabel?: string;
  shortDescription?: string;
  historicalSignificance?: string;
  editorialSummary?: string;
  photos: PlacePhotoItem[];
  openNow?: boolean;
  businessStatus?: string;
  openingHours?: string[];
  specialHoursNotice?: string[];
  entryFeeLabel?: string;
  recommendedVisitDuration?: string;
  bestSeason?: string;
  bestTimeOfDay?: string;
  advanceBooking?: string;
  permitRequirements?: string;
  visitorRestrictions?: string;
  highlights?: string[];
  curatedNearbySpots?: string[];
  sampleDailyEstimateInr?: string;
  accessibilityDetails?: string[];
  facilitiesDetails?: string[];
  goodForChildren?: boolean;
  reviews?: PlaceReviewItem[];
  liveOverview?: string;
  liveTimings?: string;
  liveEventsNow?: string;
  liveSources?: NearbyAttractionBriefSource[];
  freshnessTimestamp: string;
  detailsHydrated?: boolean;
}

export type JourneyState = 'upcoming' | 'active' | 'paused' | 'completed' | 'cancelled';

export type JourneyActivityStatus = 'pending' | 'arrived' | 'completed' | 'skipped';

export interface JourneyActivityRuntime {
  activityId: string;
  status: JourneyActivityStatus;
  arrivedAt?: string;
  completedAt?: string;
  skippedAt?: string;
  delayMinutes?: number;
}

export type JourneyLocationMode = 'off' | 'gps' | 'manual';

export interface JourneyLocationReading {
  lat: number;
  lng: number;
  accuracyMeters?: number;
  label: string;
  source: 'gps' | 'manual';
  updatedAt: string;
}

export interface JourneyReminderSettings {
  enabled: boolean;
  upcomingActivity: boolean;
  upcomingLeadMinutes: number;
  departureTime: boolean;
  plannedClosingTime: boolean;
  mealBreaks: boolean;
  scheduleDelays: boolean;
}

export interface JourneySession {
  id: string;
  tripId: string;
  state: JourneyState;
  currentDayNumber: number;
  startedAt: string;
  pausedAt?: string;
  endedAt?: string;
  accumulatedPausedMs: number;
  activityStates: Record<string, JourneyActivityRuntime>;
  locationMode: JourneyLocationMode;
  manualLocation?: JourneyLocationReading | null;
  reminders: JourneyReminderSettings;
  dismissedReminderKeys: string[];
  updatedAt: string;
}

export interface JourneyReplanChange {
  activityId: string;
  title: string;
  oldArrival: string;
  oldDeparture: string;
  newArrival: string;
  newDeparture: string;
}

export interface JourneyReplanProposal {
  id: string;
  triggerType: 'delay' | 'skip';
  triggerActivityId: string;
  triggerActivityTitle: string;
  dayNumber: number;
  delayMinutes?: number;
  summary: string;
  overflowWarning?: string;
  preservedCount: number;
  changes: JourneyReplanChange[];
  proposedActivities: ItineraryActivity[];
}

export interface JourneyActiveReminder {
  key: string;
  kind: 'upcoming' | 'departure' | 'closing' | 'meal' | 'delay';
  title: string;
  message: string;
  basis: 'planned' | 'verified';
  activityId?: string;
}

export interface JourneyProximityAssessment {
  status: 'within_range' | 'nearby' | 'away' | 'low_accuracy' | 'unavailable';
  straightLineMeters?: number;
  accuracyMeters?: number;
  message: string;
}

/**
 * Future Capacitor / Android foreground-service integration contract.
 * Browsers cannot run persistent background GPS or background geofence notifications;
 * this interface prepares the native bridge cleanly without faking browser support.
 */
export interface AndroidForegroundJourneyBridge {
  readonly isNativeSupported: boolean;
  readonly platformLabel: string;
  startForegroundLocationService: (tripId: string) => Promise<{started: boolean; reason: string}>;
  stopForegroundLocationService: () => Promise<void>;
  scheduleNativeBackgroundReminder: (payload: {
    id: string;
    title: string;
    body: string;
    triggerAtIso: string;
  }) => Promise<{scheduled: boolean; reason: string}>;
}

/* ============================================================================
   MODULE 6: SURPRISE ME INTELLIGENT TRIP GENERATOR TYPES
   ============================================================================ */

export type SurpriseTravellerType = 'Solo' | 'Couple' | 'Friends' | 'Family' | 'Group';

export type SurpriseTravelMood =
  | 'Peaceful'
  | 'Adventurous'
  | 'Romantic'
  | 'Spiritual'
  | 'Nature'
  | 'Cultural'
  | 'Luxury'
  | 'Budget-friendly'
  | 'Photography'
  | 'Road trip';

export type SurpriseTravelPace = 'Relaxed' | 'Balanced' | 'Fast-paced';

export interface SurprisePreferences {
  returnTravelInr?: number;
  startingLocation: string;
  dateMode: 'dates' | 'days';
  startDate: string;
  endDate: string;
  numDays: number;
  totalBudgetInr: number;
  travellers: number;
  travellerType: SurpriseTravellerType;
  transport: TransportMode;
  maxDistanceKm: number | null;
  pace: SurpriseTravelPace;
  moods: SurpriseTravelMood[];
  interests: string[];
  foodPreference: string;
  excludeVisited: boolean;
  excludedDestinationIds: string[];
}

export interface SurpriseRecommendationItem {
  destination: Destination;
  score: number;
  whyMatches: string[];
  recommendedDaysRange: string;
  estimatedBudgetRangeInr: {
    min: number;
    max: number;
    basisNote: string;
  };
  topAttractions: string[];
  suggestedExperience: string;
  limitations: string[];
  straightLineDistanceKm: number | null;
  seasonAlignment: 'ideal' | 'shoulder' | 'off_season' | 'flexible';
  source: 'deterministic_catalog' | 'gemini_server_api';
  sourceLabel: string;
  matchTier?: 'exact' | 'budget_fit_adapted';
  adjustedDays?: number;
  requestedDays?: number;
  adjustmentLabel?: string;
  isEstimate?: boolean;
}

export interface SurpriseConstraintFailure {
  constraint: 'budget' | 'duration' | 'distance' | 'excluded' | 'preferences';
  title: string;
  detail: string;
  suggestion: string;
}

export interface SurpriseRecommendationResult {
  status: 'matched' | 'no_match';
  matchTier?: 'exact' | 'budget_fit_adapted' | 'none';
  primary: SurpriseRecommendationItem | null;
  alternatives: SurpriseRecommendationItem[];
  budgetFitSuggestions?: SurpriseRecommendationItem[];
  totalEligibleCount: number;
  failures: SurpriseConstraintFailure[];
  providerId: string;
  providerLabel: string;
  isLiveAi: boolean;
  generatedAtIso: string;
  exhaustedPool?: boolean;
}

export interface ISurpriseRecommendationProvider {
  readonly id: string;
  readonly label: string;
  readonly isLiveAi: boolean;
  generateRecommendation: (
    preferences: SurprisePreferences,
    options?: {
      avoidDestinationIds?: string[];
      visitedIds?: string[];
    },
  ) => Promise<SurpriseRecommendationResult>;
}

// ============================================================
// MODULE 7: GROUP VOTING & COLLABORATIVE TRIP PLANNING TYPES
// ============================================================

export type CollaborationRole = 'owner' | 'editor' | 'viewer';

export type InvitationStatus = 'accepted' | 'pending' | 'declined' | 'cancelled';

export type ParticipationStatus = 'active_contributor' | 'invited' | 'observing';

export interface MemberPermissionMatrix {
  canManageSettings: boolean;
  canInviteRemoveMembers: boolean;
  canManagePermissions: boolean;
  canEditItinerary: boolean;
  canManageSharing: boolean;
  canSuggestChanges: boolean;
  canVoteInPolls: boolean;
  canContributeExpensesMemories: boolean;
  canDeleteOwnMedia: boolean;
  canDeleteAnyMedia: boolean;
}

export interface MemberTravelPreferences {
  memberId: string;
  interests: string[];
  budgetComfortInr: number;
  foodPreference: string;
  travelPace: SurpriseTravelPace;
  mustVisitAttractions: string[];
  accessibilityNeeds: string;
  shareBudgetWithGroup: boolean;
  shareAccessibilityWithGroup: boolean;
}

export interface TripCollaborator {
  id: string;
  tripId: string;
  name: string;
  /** Masked or optional label; never exposed in public sharing previews */
  contactLabel?: string;
  avatarInitials: string;
  avatarToneIndex: number;
  role: CollaborationRole;
  invitationStatus: InvitationStatus;
  participationStatus: ParticipationStatus;
  joinedAtIso?: string;
  preferences: MemberTravelPreferences;
}

export interface TripInvitation {
  id: string;
  tripId: string;
  email: string;
  role: CollaborationRole;
  status: 'pending' | 'accepted' | 'cancelled';
  createdAtIso: string;
  lastSentAtIso: string;
  resentCount: number;
  /** Strictly non-authenticated prototype preview code */
  prototypeCode: string;
}

export type SuggestionCategory =
  | 'destination'
  | 'attraction'
  | 'restaurant'
  | 'hotel'
  | 'activity'
  | 'schedule_change';

export type SuggestionStatus = 'pending' | 'approved' | 'rejected' | 'sent_to_poll';

export interface TripSuggestion {
  id: string;
  tripId: string;
  category: SuggestionCategory;
  placeName: string;
  locationLabel: string;
  suggestedByMemberId: string;
  reason: string;
  estimatedExpenseInr: number;
  preferredDayNumber: number;
  targetActivityId?: string;
  status: SuggestionStatus;
  createdAtIso: string;
  reviewedByMemberId?: string;
  reviewedAtIso?: string;
  linkedPollId?: string;
}

export type PollTopic =
  | 'destination'
  | 'hotel'
  | 'dining'
  | 'attraction'
  | 'transport'
  | 'dates';

export interface PollOption {
  id: string;
  label: string;
  subtitle?: string;
  estimatedExpenseInr?: number;
  voterMemberIds: string[];
  linkedSuggestionId?: string;
}

export interface TripPoll {
  id: string;
  tripId: string;
  topic: PollTopic;
  question: string;
  mode: 'single' | 'multiple';
  status: 'open' | 'closed';
  deadlineIso?: string;
  createdByMemberId: string;
  createdAtIso: string;
  options: PollOption[];
  tieResolutionOptionId?: string;
  tieResolutionNote?: string;
}

export interface ActivityComment {
  id: string;
  tripId: string;
  activityId: string;
  authorMemberId: string;
  body: string;
  createdAtIso: string;
}

export type PendingChangeKind =
  | 'add_activity'
  | 'update_time'
  | 'remove_activity'
  | 'move_day';

export interface PendingItineraryChange {
  id: string;
  tripId: string;
  kind: PendingChangeKind;
  title: string;
  summary: string;
  proposedByMemberId: string;
  targetDayNumber: number;
  targetActivityId?: string;
  proposedArrivalTime?: string;
  proposedDurationMinutes?: number;
  estimatedExpenseInr?: number;
  status: 'pending' | 'approved' | 'rejected' | 'conflict';
  conflictDetail?: string;
  createdAtIso: string;
  resolvedByMemberId?: string;
  resolvedAtIso?: string;
}

export type HistorySection =
  | 'members'
  | 'itinerary'
  | 'poll'
  | 'suggestion'
  | 'privacy'
  | 'memories'
  | 'preferences';

export interface TripChangeHistoryItem {
  id: string;
  tripId: string;
  actorMemberId: string;
  actorName: string;
  section: HistorySection;
  summary: string;
  createdAtIso: string;
  revisionRef?: number;
}

export interface SharedTripPrivacySettings {
  visibility: 'private' | 'invite_only' | 'public_preview';
  editPolicy: 'owner_only' | 'editors_only' | 'invite_only_editors';
  shareLinkActive: boolean;
  shareTokenVersion: number;
  lastRevokedAtIso?: string;
  viewerCanVote: boolean;
  viewerCanSuggest: boolean;
  publicPreviewFields: {
    includeItineraryStops: boolean;
    includeHighlights: boolean;
    includeSelectedPublicMedia: boolean;
  };
}

export interface SharedMemoryPermissionConfig {
  galleryAccess: 'invited_members_only' | 'owner_only';
  allowMemberContributions: boolean;
  uploaderCanDeleteOwn: boolean;
  ownerCanDeleteAny: boolean;
  /** IDs of memories explicitly approved by owner for public preview */
  publicMemoryIds: string[];
  /** Maps memoryId -> uploader memberId for prototype deletion rights checks */
  uploaderByMemoryId: Record<string, string>;
}

export interface TripCollaborationWorkspace {
  tripId: string;
  activeSimulatedMemberId: string;
  members: TripCollaborator[];
  invitations: TripInvitation[];
  suggestions: TripSuggestion[];
  polls: TripPoll[];
  comments: ActivityComment[];
  pendingChanges: PendingItineraryChange[];
  history: TripChangeHistoryItem[];
  privacy: SharedTripPrivacySettings;
  memoryPermissions: SharedMemoryPermissionConfig;
  lastEditedByMemberId: string;
  lastEditedAtIso: string;
  guestMeta: GuestSyncMetadata;
  cloudWarnings?: string[];
}

// ============================================================
// MODULE 8: INTELLIGENT TRAVEL BUDGET SIMULATOR TYPES
// ============================================================

export type BudgetTravelStyle = 'budget' | 'standard' | 'premium' | 'custom';

export type BudgetCategoryId =
  | 'transportation'
  | 'fuel'
  | 'tolls'
  | 'accommodation'
  | 'food_drinks'
  | 'entry_tickets'
  | 'activities'
  | 'local_transport'
  | 'shopping'
  | 'emergency_reserve'
  | 'miscellaneous';

export type VehicleFuelType = 'petrol' | 'diesel' | 'cng' | 'electric';

export interface RoadTripCalculatorConfig {
  enabled: boolean;
  fuelType: VehicleFuelType;
  distanceKm: number;
  /** km/L for petrol/diesel, km/kg for CNG, km/kWh for electric */
  mileage: number;
  /** ₹/L for petrol/diesel, ₹/kg for CNG, ₹/kWh for electric */
  fuelPriceInr: number;
  vehicleCount: number;
  estimatedTollsInr: number;
}

export interface BudgetSimulatorConfig {
  tripId: string;
  style: BudgetTravelStyle;
  totalBudgetInr: number;
  travellers: number;
  days: number;
  nights: number;
  hotelPerNightInr: number;
  rooms: number;
  mealsPerDay: number;
  foodPerPersonPerDayInr: number;
  transportMode: TransportMode;
  transportFarePerPersonInr: number;
  entryTicketsPerPersonInr: number;
  activitiesPerPersonInr: number;
  localTransportPerDayInr: number;
  shoppingAllowanceInr: number;
  emergencyReservePercent: number;
  useFixedEmergencyReserve: boolean;
  emergencyReserveFixedInr: number;
  miscellaneousInr: number;
  roadTrip: RoadTripCalculatorConfig;
  /** Optional direct user override per category in INR */
  categoryOverridesInr: Partial<Record<BudgetCategoryId, number>>;
}

export interface BudgetScenario {
  id: string;
  name: string;
  style: BudgetTravelStyle;
  config: BudgetSimulatorConfig;
  savedAtIso: string;
}

export interface RoadTripCostBreakdown {
  enabled: boolean;
  fuelType: VehicleFuelType;
  energyUnitLabel: 'L' | 'kg' | 'kWh';
  mileageUnitLabel: 'km/L' | 'km/kg' | 'km/kWh';
  priceUnitLabel: '₹/L' | '₹/kg' | '₹/kWh';
  unitsRequiredPerVehicle: number;
  totalUnitsRequired: number;
  fuelCostPaise: number;
  tollsCostPaise: number;
  totalRoadTripPaise: number;
  costPerKmPaise: number;
  missingInputs: string[];
  formulaDisplay: string;
}

export interface BudgetCategoryBreakdownItem {
  id: BudgetCategoryId;
  label: string;
  plannedPaise: number;
  plannedInr: number;
  sharePercent: number;
  isOverridden: boolean;
  basisNote: string;
}

export interface BudgetRecommendation {
  id: string;
  category: 'accommodation' | 'transport' | 'activities' | 'shopping' | 'duration';
  title: string;
  detail: string;
  estimatedSavingsPaise: number;
  actionLabel: string;
  patch: Partial<BudgetSimulatorConfig>;
}

export interface DailyBudgetBreakdownItem {
  dayNumber: number;
  plannedPaise: number;
  actualPaise: number;
}

export interface BudgetSimulationResult {
  totalBudgetPaise: number;
  totalEstimatedPaise: number;
  subtotalBeforeReservePaise: number;
  emergencyReservePaise: number;
  costPerTravellerPaise: number;
  costPerDayPaise: number;
  remainingPaise: number;
  shortfallPaise: number;
  isOverBudget: boolean;
  budgetUtilizationPercent: number;
  categories: BudgetCategoryBreakdownItem[];
  categoryMap: Record<BudgetCategoryId, BudgetCategoryBreakdownItem>;
  roadTrip: RoadTripCostBreakdown;
  recommendations: BudgetRecommendation[];
  missingInputWarnings: string[];
}

export type GroupSplitMethod =
  | 'equal'
  | 'custom_amount'
  | 'percentage'
  | 'selected_participants';

export interface GroupMemberSettlementBalance {
  name: string;
  isHistoricalRemoved: boolean;
  paidPaise: number;
  owedPaise: number;
  /** Positive = receives money; Negative = owes money */
  netBalancePaise: number;
}

export interface GroupSettlementTransfer {
  fromName: string;
  toName: string;
  amountPaise: number;
}

export interface GroupSettlementResult {
  totalExpensePaise: number;
  balances: GroupMemberSettlementBalance[];
  transfers: GroupSettlementTransfer[];
  /** Guaranteed 0 in exact integer paise reconciliation */
  reconciliationDeltaPaise: number;
  expenseCount: number;
}
