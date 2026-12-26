import {APIProvider, useMapsLibrary} from '@vis.gl/react-google-maps';
import {PlaceInformationPanel} from './PlaceInformationPanel';
import type {
  ExtendedPlacesLib,
  RoutesLibLike,
} from '../../services/maps/placeDetailsService';
import type {PlaceInfoSubject} from '../../types';

function GlobalDrawerSdkContent({
  subject,
  isMobileViewport,
  onClose,
  onSelectSubject,
  onExploreNearby,
}: {
  subject: PlaceInfoSubject;
  isMobileViewport: boolean;
  onClose: () => void;
  onSelectSubject: (next: PlaceInfoSubject) => void;
  onExploreNearby: (target: PlaceInfoSubject) => void;
}) {
  const placesLib = useMapsLibrary('places') as unknown as ExtendedPlacesLib | null;
  const routesLib = useMapsLibrary('routes') as unknown as RoutesLibLike | null;

  return (
    <PlaceInformationPanel
      subject={subject}
      mode={isMobileViewport ? 'sheet' : 'side-panel'}
      placesLib={placesLib}
      routesLib={routesLib}
      onClose={onClose}
      onSelectSubject={onSelectSubject}
      onExploreNearbyPlace={onExploreNearby}
    />
  );
}

export interface PlaceInfoDrawerContentProps {
  apiKey: string;
  subject: PlaceInfoSubject;
  isMobileViewport: boolean;
  onClose: () => void;
  onSelectSubject: (next: PlaceInfoSubject) => void;
  onExploreNearby: (target: PlaceInfoSubject) => void;
}

export default function PlaceInfoDrawerContent({
  apiKey,
  subject,
  isMobileViewport,
  onClose,
  onSelectSubject,
  onExploreNearby,
}: PlaceInfoDrawerContentProps) {
  if (apiKey) {
    return (
      <APIProvider
        apiKey={apiKey}
        libraries={['marker', 'places', 'core', 'maps', 'routes']}
        language="en"
        region="IN"
      >
        <GlobalDrawerSdkContent
          subject={subject}
          isMobileViewport={isMobileViewport}
          onClose={onClose}
          onSelectSubject={onSelectSubject}
          onExploreNearby={onExploreNearby}
        />
      </APIProvider>
    );
  }

  return (
    <PlaceInformationPanel
      subject={subject}
      mode={isMobileViewport ? 'sheet' : 'side-panel'}
      onClose={onClose}
      onSelectSubject={onSelectSubject}
      onExploreNearbyPlace={onExploreNearby}
    />
  );
}
