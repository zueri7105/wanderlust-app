import React, { useState } from 'react';
import { Users, BookOpen, Plus } from 'lucide-react';
import { TravelActivity, SoloTraveler, ChatMessage } from '../types/travel';
import { getTranslation } from '../utils/i18n';
import { SharedActivitiesView } from './SharedActivitiesView';
import { TravelStoriesHubView } from './TravelStoriesHubView';

interface ExploreViewProps {
  activities: TravelActivity[];
  travelers: SoloTraveler[];
  currentUser: SoloTraveler;
  selectedDestination: string;
  onJoinActivity: (activityId: string) => void;
  onLeaveActivity: (activityId: string) => void;
  onOpenActivityChat: (activityId: string) => void;
  onCreateNewActivity: (newAct: Omit<TravelActivity, 'id' | 'participantIds' | 'status'>) => void;
  onDeleteActivity?: (activityId: string) => void;
  onGoToDestination?: (dest: string) => void;
  /** Pending join requests per activity (traveler ids awaiting host approval) */
  activityRequests?: Record<string, string[]>;
  onRequestJoin?: (activityId: string) => void;
  onCancelRequest?: (activityId: string) => void;
  onApproveJoiner?: (activityId: string, travelerId: string) => void;
  onDeclineRequest?: (activityId: string, travelerId: string) => void;
  /** Chat threads keyed by activity id — feeds the post detail discussion */
  activityMessages?: Record<string, ChatMessage[]>;
  onSendActivityMessage?: (threadId: string, text: string) => void;
}

export const ExploreView: React.FC<ExploreViewProps> = (props) => {
  const { currentUser, onGoToDestination } = props;
  const [tab, setTab] = useState<'activities' | 'tips'>('activities');
  const [createTrigger, setCreateTrigger] = useState(0);

  const pill = (key: 'activities' | 'tips', labelKey: string, Icon: React.FC<{ className?: string }>) => (
    <button
      type="button"
      onClick={() => setTab(key)}
      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
        tab === key
          ? 'bg-[#355E64] text-white shadow-sm'
          : 'text-slate-700 dark:text-slate-200 hover:text-[#355E64] bg-white/85 dark:bg-slate-800 border border-[#DEDCD2] dark:border-slate-700'
      }`}
    >
      <Icon className="w-3.5 h-3.5" />
      <span>{getTranslation(labelKey)}</span>
    </button>
  );

  return (
    <div className="wl-explore-page space-y-6">
      {/* One compact header: tabs and creation action share a row. */}
      <div className="wl-explore-heading space-y-3">
        <div className="text-[10px] font-bold uppercase tracking-[0.3em] text-[#A07854] dark:text-[#C9AA8A]">DISCOVER THE WORLD</div>
        <h1 className="wl-typo-page-title font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-[#25383A] dark:text-stone-50">{getTranslation('navExplore')}</h1>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {pill('activities', 'exploreActivitiesTab', Users)}
            {pill('tips', 'exploreTipsTab', BookOpen)}
          </div>
          <button type="button" onClick={() => setCreateTrigger(v => v + 1)} className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#355E64] hover:bg-[#294B50] rounded-lg transition-colors shadow-sm">
            <Plus className="w-4 h-4" />{tab === 'activities' ? 'Propose Activity' : getTranslation('writeStory')}
          </button>
        </div>
      </div>

      {tab === 'activities' ? (
        <SharedActivitiesView
          createTrigger={createTrigger}
          hideCreateButton
          activities={props.activities}
          travelers={props.travelers}
          currentUser={currentUser}
          selectedDestination={props.selectedDestination}
          onJoinActivity={props.onJoinActivity}
          onLeaveActivity={props.onLeaveActivity}
          onOpenActivityChat={props.onOpenActivityChat}
          onCreateNewActivity={props.onCreateNewActivity}
          onDeleteActivity={props.onDeleteActivity}
          requests={props.activityRequests}
          onRequestJoin={props.onRequestJoin}
          onCancelRequest={props.onCancelRequest}
          onApproveJoiner={props.onApproveJoiner}
          onDeclineRequest={props.onDeclineRequest}
          messagesByThread={props.activityMessages}
          onSendMessage={props.onSendActivityMessage}
        />
      ) : (
        <TravelStoriesHubView currentUser={currentUser} onGoToDestination={onGoToDestination} hideHero createTrigger={createTrigger} hideCreateButton />
      )}
    </div>
  );
};
