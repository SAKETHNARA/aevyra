import {Link} from 'react-router-dom';

export default function PoliciesPage() {
  return <article className="mx-auto max-w-3xl p-5 pb-32 my-8 aevyra-glass-strong rounded-3xl space-y-5 text-[var(--text-primary)] leading-relaxed">
    <p className="font-semibold">Draft for owner review · unpublished beta</p>
    <h1 className="text-3xl font-display">Privacy and terms of use</h1>
    <h2 className="text-xl font-display">Your travel data</h2>
    <p>Guest plans, expenses and saved places stay in browser storage. Others using the same browser profile may access local data. Signing out leaves local copies. Signing in can sync trip details and memory metadata to Supabase. Only import guest data that belongs to you.</p>
    <p>Enabled map and location features can send searches and coordinates to Google. AI requests can send prompts and trip details to Groq. Avoid including identity documents, payment details or private contact information. Connecting Drive lets Aevyra store selected media in your Google account.</p>
    <h2 className="text-xl font-display">Removing data</h2>
    <p>Use My Trips to delete owned trips and Memories to manage uploads. Disconnecting Drive leaves existing files in Drive. Review those files separately. Clearing site data removes local copies and may permanently erase unsynced work.</p>
    <p>Account deletion and retention procedures are pending owner review. A verified request channel and a process for removing account, cloud and backup data must be available before public registration.</p>
    <h2 className="text-xl font-display">Planning responsibly</h2>
    <p>Use content you have permission to share. Check fares, opening hours, transport, entry rules and conditions directly with providers. Curated suggestions, AI responses and budget estimates do not confirm bookings or availability.</p>
    <Link className="inline-flex items-center min-h-11 underline" to="/settings">Return to settings</Link>
  </article>;
}
