import {useState} from 'react';
import {createPortal} from 'react-dom';
import {itineraryText} from '../../services/itinerary/exportSummary';
import type {TripItinerary} from '../../types';

export function ItineraryExport({trip}: {trip: TripItinerary}) {
  const [notice, setNotice] = useState('');
  const text = itineraryText(trip);
  return <details className="aevyra-glass-inner px-4 rounded-xl text-sm">
    <summary className="cursor-pointer py-3 min-h-11 font-semibold">Print or share a schedule</summary>
    <p>Review dates and stop names for private details. Copy to paste into WhatsApp, or choose WhatsApp from your device’s share menu. No public link is created.</p>
    <pre className="whitespace-pre-wrap break-words max-h-60 overflow-auto my-3 font-mono-tabular" tabIndex={0}>{text}</pre>
    <div className="flex flex-wrap gap-3 pb-3">
      <button className="min-h-11 px-4 rounded-full aevyra-gold-btn" onClick={() => window.print()}>Print / Save as PDF</button>
      <button className="min-h-11 underline" onClick={async () => {
        try { await navigator.clipboard.writeText(text); setNotice('Schedule copied.'); }
        catch { setNotice('Select the schedule above to copy manually.'); }
      }}>Copy schedule</button>
      {typeof navigator.share === 'function' && <button className="min-h-11 underline" onClick={async () => {
        try { await navigator.share({text}); }
        catch { setNotice('Sharing cancelled or unavailable.'); }
      }}>Share via device</button>}
    </div>
    <p role="status">{notice}</p>
    {createPortal(<div className="aevyra-print">{text}</div>, document.body)}
  </details>;
}
